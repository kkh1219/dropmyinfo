import { useEffect, useState, useSyncExternalStore } from 'react';
import { ApiError, key } from '../../api';

const PREFIX = 'dropmyinfo:home-save:v1:';
type Base = {
  id: string;
  allowed: boolean;
  status: 'pending' | 'unknown' | 'confirmed';
};
export type TextSave = Base & {
  kind: 'text' | 'url';
  content: string;
  clearDraft: boolean;
};
export type FileSave = Base & {
  kind: 'file';
  name: string;
  mime: string;
  size: number;
  fingerprint: string;
  batch: string;
};
export type SaveRequest = TextSave | FileSave;
export type UploadPlan = { file: File; request: FileSave };
const valid = (r: SaveRequest) =>
  r &&
  typeof r.id === 'string' &&
  r.id.length <= 200 &&
  typeof r.allowed === 'boolean' &&
  ['pending', 'unknown', 'confirmed'].includes(r.status) &&
  (r.kind === 'file'
    ? typeof r.name === 'string' &&
      typeof r.mime === 'string' &&
      typeof r.fingerprint === 'string' &&
      typeof r.batch === 'string' &&
      Number.isSafeInteger(r.size) &&
      r.size >= 0
    : ['text', 'url'].includes(r.kind) &&
      typeof r.content === 'string' &&
      r.content.length <= 250000 &&
      typeof r.clearDraft === 'boolean');

export function retainSaveRequests(session?: string) {
  try {
    for (const k of Object.keys(sessionStorage))
      if (k.startsWith(PREFIX) && k !== (session ? PREFIX + session : ''))
        sessionStorage.removeItem(k);
  } catch {
    /* Existing drafts remain in memory if storage is denied. */
  }
}
function read(session?: string): {
  entries: SaveRequest[];
  storageUnavailable: boolean;
} {
  try {
    const raw = session ? sessionStorage.getItem(PREFIX + session) : null;
    if (!raw) return { entries: [], storageUnavailable: false };
    const data = JSON.parse(raw);
    if (
      data.version !== 1 ||
      !Array.isArray(data.entries) ||
      data.entries.length > 50 ||
      !data.entries.every(valid)
    )
      throw Error('Invalid recovery record');
    return {
      entries: data.entries.map((r: SaveRequest) => ({
        ...r,
        status: r.status === 'confirmed' ? 'confirmed' : 'unknown',
      })),
      storageUnavailable: false,
    };
  } catch {
    return { entries: [], storageUnavailable: true };
  }
}
const hex = (bytes: ArrayBuffer) =>
  [...new Uint8Array(bytes)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
/** Bounded-memory identity: SHA-256 of the size and fixed 1 MiB chunk digests.
 * This is a versioned retry fingerprint, not the server's original-file SHA. */
export async function fileFingerprint(file: File) {
  if (file.size > 200 * 1024 * 1024)
    throw Error('파일은 200 MiB 이내로 선택해 주세요.');
  if (!crypto.subtle)
    throw Error(
      '이 브라우저에서는 파일 내용을 확인할 수 없습니다. 안전한 주소로 다시 접속해 주세요.',
    );
  const chunks: string[] = [];
  for (let start = 0; start < file.size; start += 1024 * 1024) {
    const bytes = await new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.onerror = () =>
        reject(
          Error('파일을 읽지 못했습니다. 같은 파일을 다시 선택해 주세요.'),
        );
      reader.readAsArrayBuffer(file.slice(start, start + 1024 * 1024));
    });
    chunks.push(hex(await crypto.subtle.digest('SHA-256', bytes)));
  }
  return (
    'chunks-v1:' +
    hex(
      await crypto.subtle.digest(
        'SHA-256',
        new TextEncoder().encode(JSON.stringify([file.size, chunks])),
      ),
    )
  );
}

export class SaveRequests {
  private snapshot;
  private listeners = new Set<() => void>();
  private active = true;
  readonly files = new Map<string, File>();
  constructor(private session?: string) {
    this.snapshot = read(session);
  }
  getSnapshot = () => this.snapshot;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  activate = () => {
    this.active = true;
  };
  deactivate = () => {
    this.active = false;
    this.files.clear();
  };
  private update(entries: SaveRequest[]) {
    if (!this.active) return;
    if (entries.length > 50)
      throw Error(
        '미확인 저장이 많습니다. 이전 저장 결과를 먼저 확인해 주세요.',
      );
    let storageUnavailable = false;
    try {
      if (this.session) {
        if (entries.length)
          sessionStorage.setItem(
            PREFIX + this.session,
            JSON.stringify({ version: 1, entries }),
          );
        else sessionStorage.removeItem(PREFIX + this.session);
      }
    } catch {
      storageUnavailable = true;
    }
    this.snapshot = { entries, storageUnavailable };
    this.listeners.forEach((f) => f());
  }
  text(content: string, allowed: boolean, clearDraft: boolean): TextSave {
    const kind = /^https?:\/\/\S+$/.test(content.trim()) ? 'url' : 'text';
    const value = kind === 'url' ? content.trim() : content;
    const prior = this.snapshot.entries.find(
      (r): r is TextSave => r.kind === kind && r.content === value,
    );
    if (prior) {
      if (prior.allowed !== allowed)
        throw Error(
          '이 내용의 이전 저장 결과를 먼저 확인해 주세요. 확인 안내에 원래 AI 선택이 표시됩니다.',
        );
      return prior;
    }
    const request: TextSave = {
      id: key(),
      kind,
      content: value,
      allowed,
      clearDraft,
      status: 'pending',
    };
    this.update([...this.snapshot.entries, request]);
    return request;
  }
  async prepare(files: File[], allowed: boolean): Promise<UploadPlan[]> {
    const batch = key(),
      fresh: FileSave[] = [],
      plans: UploadPlan[] = [],
      used = new Set<string>();
    for (const file of files) {
      const fingerprint = await fileFingerprint(file);
      if (!this.active) return [];
      const prior = this.snapshot.entries.find(
        (r): r is FileSave =>
          r.kind === 'file' &&
          !used.has(r.id) &&
          r.name === file.name &&
          r.mime === file.type &&
          r.size === file.size &&
          r.fingerprint === fingerprint,
      );
      if (prior && prior.status !== 'confirmed' && prior.allowed !== allowed)
        throw Error(
          '이 파일의 이전 저장 결과를 먼저 확인해 주세요. 확인 안내에 원래 AI 선택이 표시됩니다.',
        );
      const request: FileSave = prior ?? {
        id: key(),
        kind: 'file',
        name: file.name,
        mime: file.type,
        size: file.size,
        fingerprint,
        allowed,
        batch,
        status: 'pending',
      };
      if (!prior) fresh.push(request);
      used.add(request.id);
      plans.push({ file, request });
    }
    this.update([...this.snapshot.entries, ...fresh]);
    for (const p of plans)
      if (p.request.status !== 'confirmed')
        this.files.set(p.request.id, p.file);
    return plans;
  }
  private prune(entries: SaveRequest[]) {
    return entries.filter(
      (r) =>
        r.kind !== 'file' ||
        entries.some(
          (other) =>
            other.kind === 'file' &&
            other.batch === r.batch &&
            other.status !== 'confirmed',
        ),
    );
  }
  confirmed(id: string) {
    this.files.delete(id);
    this.update(
      this.prune(
        this.snapshot.entries.flatMap((r) =>
          r.id !== id
            ? [r]
            : r.kind === 'file'
              ? [{ ...r, status: 'confirmed' as const }]
              : [],
        ),
      ),
    );
  }
  failed(id: string, error: unknown) {
    const rejected =
      error instanceof ApiError &&
      error.status < 500 &&
      error.code !== 'UNKNOWN';
    const entry = this.snapshot.entries.find((r) => r.id === id);
    if (!entry) return false;
    const uncertain = entry.status === 'unknown' || !rejected;
    this.update(
      this.prune(
        this.snapshot.entries.flatMap((r) =>
          r.id !== id
            ? [r]
            : uncertain
              ? [{ ...r, status: 'unknown' as const }]
              : [],
        ),
      ),
    );
    if (!uncertain) this.files.delete(id);
    return uncertain;
  }
}
export function useSaveRequests(session?: string) {
  const [ledger] = useState(() => new SaveRequests(session));
  const snapshot = useSyncExternalStore(ledger.subscribe, ledger.getSnapshot);
  useEffect(() => {
    ledger.activate();
    return ledger.deactivate;
  }, [ledger]);
  return { ledger, ...snapshot };
}
