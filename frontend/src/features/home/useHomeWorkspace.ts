import { useContext, useEffect, useRef, useState } from 'react';
import { api, Row, key, go } from '../../api';
import { useData, useAction, Ctx } from '../../ui';
import { HomeFeedbackContext } from '../mascot/home-feedback';
import { captureTarget, type CaptureTarget } from '../mascot/capture-motion';
import { HomeWorkspaceMemoryContext } from './HomeWorkspaceMemory';
import {
  useSaveRequests,
  fileFingerprint,
  type TextSave,
  type UploadPlan,
} from './save-requests';

export function useHomeWorkspace() {
  const memory = useContext(HomeWorkspaceMemoryContext);
  const localRecovery = useSaveRequests();
  const recovery = memory?.recovery ?? localRecovery;
  const fileRetry = useRef<string | null>(null);
  const [localText, setLocalText] = useState(''),
    [localAllowed, setLocalAllowed] = useState(true),
    [drag, setDrag] = useState(false),
    [localQuery, setLocalQuery] = useState(''),
    [result, setResult] = useState<Row | null>(null),
    [searching, setSearching] = useState(false),
    [searchError, setSearchError] = useState('');
  const text = memory?.text ?? localText,
    setText = memory?.setText ?? setLocalText,
    allowed = memory?.allowed ?? localAllowed,
    setAllowed = memory?.setAllowed ?? setLocalAllowed,
    query = memory?.query ?? localQuery,
    setQuery = memory?.setQuery ?? setLocalQuery;
  const localSubmittedQuery = useRef(''),
    localScroll = useRef(0);
  const submittedQuery = memory?.submittedQuery ?? localSubmittedQuery;
  const scroll = memory?.scroll ?? localScroll;
  const returnQuery = useRef(submittedQuery.current);
  const input = useRef<HTMLInputElement>(null);
  const dropTarget = useRef<HTMLButtonElement>(null);
  const entry = useRef<HTMLElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const request = useRef<AbortController | null>(null);
  const a = useAction(),
    question = useAction();
  const { changed, notify } = useContext(Ctx);
  const feedback = useContext(HomeFeedbackContext);
  const localWriteBusy = useRef(false);
  const writeBusy = memory?.writeBusy ?? localWriteBusy;
  const localOperationId = useRef<string | null>(null);
  const operationId = memory?.operationId ?? localOperationId;
  const { data: ai, error: aiError } = useData('/ai/status');
  const aiReady = ai?.state === 'READY';
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      request.current?.abort();
      if (!memory && operationId.current)
        feedback({ kind: 'save', id: operationId.current, state: 'canceled' });
    };
  }, []);
  // Saves belong to the authenticated session, while search/reading effects
  // belong to this screen. Leaving home must not cancel a real pending save.
  const saveActive = () => (memory ? memory.active.current : alive.current);

  const searchValue = async (value: string) => {
    if (!value || value.length > 2000 || searching) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    submittedQuery.current = value;
    setSearching(true);
    setSearchError('');
    setResult(null);
    try {
      const found = await api(
        '/search',
        'POST',
        { query: value, filters: {}, cursor: 0, limit: 6 },
        controller.signal,
      );
      if (!controller.signal.aborted)
        setResult({ ...found, submitted_query: value });
    } catch (error) {
      if (!controller.signal.aborted) setSearchError((error as Error).message);
    } finally {
      if (!controller.signal.aborted) setSearching(false);
    }
  };
  const search = () => {
    scroll.current = 0;
    return searchValue(query.trim());
  };
  useEffect(() => {
    // Re-query the last submitted term; do not reuse stale document/policy data
    // or submit a different term the user merely typed before leaving.
    if (returnQuery.current) void searchValue(returnQuery.current);
  }, []);
  const ask = () => {
    if (!aiReady || !result?.total || !result.search_token || question.busy)
      return;
    question.run(
      async () => {
        const scope = await api('/scope-snapshots', 'POST', {
          search_token: result.search_token,
        });
        if (!alive.current) return;
        if (!scope.eligible_count)
          throw new Error(
            '이 결과에는 외부 AI 사용이 허용된 본문이 없습니다. 원문은 계속 열람할 수 있습니다.',
          );
        sessionStorage.setItem('dropmyinfo:scope', JSON.stringify(scope));
        go('/ask?question=' + encodeURIComponent(result.submitted_query));
      },
      undefined,
      false,
    );
  };
  const targetFor = (
    kind: CaptureTarget['kind'],
    element: HTMLElement | null,
    count = 1,
  ) => {
    const rect = element?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;
    const target = captureTarget(
      kind,
      rect.left + rect.width / 2,
      kind === 'text' ? rect.bottom - 6 : rect.top + rect.height / 2,
      innerWidth,
      innerHeight,
      count,
    );
    return target && kind === 'text'
      ? { ...target, anchor: 'entry' as const }
      : target;
  };
  const performWrite = async (
    target: CaptureTarget | undefined,
    work: () => Promise<{ message: string; ok: boolean; value?: Row }>,
  ) => {
    if (writeBusy.current || !saveActive()) return;
    writeBusy.current = true;
    memory?.setSaving(true);
    const operation = key();
    operationId.current = operation;
    feedback({
      kind: 'save',
      id: operation,
      state: 'saving',
      target,
      startedAt: Date.now(),
    });
    try {
      return await a.run(async () => {
        try {
          const result = await work();
          if (saveActive()) {
            if (result.message) notify(result.message);
            feedback({
              kind: 'save',
              id: operation,
              state: result.ok ? 'saved' : 'error',
            });
          }
          return result.value;
        } catch (error) {
          if (saveActive()) {
            notify((error as Error).message);
            feedback({ kind: 'save', id: operation, state: 'error' });
          }
          throw error;
        }
      });
    } finally {
      operationId.current = null;
      writeBusy.current = false;
      memory?.setSaving(false);
      if (input.current) input.current.value = '';
    }
  };
  const sendText = async (
    request: TextSave,
    clearDraft = request.clearDraft,
  ) => {
    try {
      const d = await api('/captures', 'POST', {
        kind: request.kind,
        content: request.content,
        ai_allowed: request.allowed,
        idempotency_key: request.id,
      });
      if (saveActive()) {
        recovery.ledger.confirmed(request.id);
        if (clearDraft)
          setText((current) =>
            (
              request.kind === 'url'
                ? current.trim() === request.content
                : current === request.content
            )
              ? ''
              : current,
          );
      }
      return { message: d.title + ' · 원본 저장 완료', ok: true, value: d };
    } catch (error) {
      const uncertain = recovery.ledger.failed(request.id, error);
      throw Error(
        (uncertain
          ? '저장 결과 미확인 · 같은 요청으로 다시 확인해 주세요. '
          : '저장 실패 · ') + (error as Error).message,
      );
    }
  };
  const sendFiles = async (plans: UploadPlan[]) => {
    let stored = 0,
      unknown = 0;
    const failed: string[] = [];
    for (const { file, request } of plans) {
      if (!saveActive()) break;
      if (request.status === 'confirmed') {
        stored++;
        continue;
      }
      const fd = new FormData();
      fd.set('file', file, request.name);
      fd.set('idempotency_key', request.id);
      fd.set('ai_allowed', String(request.allowed));
      try {
        await api('/uploads', 'POST', fd);
        recovery.ledger.confirmed(request.id);
        stored++;
      } catch (error) {
        if (recovery.ledger.failed(request.id, error)) unknown++;
        else failed.push(request.name + ': ' + (error as Error).message);
      }
    }
    return {
      ok: !unknown && !failed.length,
      message: [
        stored ? stored + '개 원본 저장 완료' : '',
        unknown
          ? unknown + '개 저장 결과 미확인 · 같은 요청으로 다시 확인해 주세요.'
          : '',
        failed.length
          ? failed.length +
            '개 저장 실패 (' +
            failed.slice(0, 3).join(', ') +
            (failed.length > 3 ? ' 외' : '') +
            ')'
          : '',
      ]
        .filter(Boolean)
        .join(' · '),
    };
  };
  const upload = (files: FileList | File[] | null, target?: CaptureTarget) => {
    fileRetry.current = null;
    if (!files?.length) return;
    return performWrite(
      target ?? targetFor('file', dropTarget.current, files.length),
      async () =>
        sendFiles(await recovery.ledger.prepare(Array.from(files), allowed)),
    );
  };
  const openFiles = () => {
    fileRetry.current = null;
    input.current?.click();
  };
  const selectFiles = (files: FileList | null) => {
    const id = fileRetry.current;
    fileRetry.current = null;
    if (!id) return upload(files);
    const record = recovery.entries.find((r) => r.id === id);
    if (!files?.length || record?.kind !== 'file') return;
    return performWrite(targetFor('file', dropTarget.current), async () => {
      const file = files[0];
      if (
        files.length !== 1 ||
        file.name !== record.name ||
        file.type !== record.mime ||
        file.size !== record.size ||
        (await fileFingerprint(file)) !== record.fingerprint
      )
        throw Error(
          '이전 요청과 같은 파일 한 개를 선택해 주세요. 파일 내용이 달라 전송하지 않았습니다.',
        );
      recovery.ledger.files.set(id, file);
      return sendFiles([{ file, request: record }]);
    });
  };
  const retrySave = (id: string) => {
    if (writeBusy.current) return;
    const record = recovery.entries.find((r) => r.id === id);
    if (!record) return;
    if (record.kind !== 'file')
      return performWrite(targetFor('text', entry.current), () =>
        sendText(record),
      );
    const file = recovery.ledger.files.get(id);
    if (file)
      return performWrite(targetFor('file', dropTarget.current), () =>
        sendFiles([{ file, request: record }]),
      );
    fileRetry.current = id;
    input.current?.click();
  };
  const saveContent = async (
    content: string,
    clearDraft = false,
    target?: CaptureTarget,
  ) => {
    if (!content.trim()) return;
    return performWrite(target ?? targetFor('text', entry.current), async () =>
      sendText(recovery.ledger.text(content, allowed, clearDraft), clearDraft),
    );
  };
  const save = () => saveContent(text, true);
  return {
    text,
    setText,
    allowed,
    setAllowed,
    drag,
    setDrag,
    query,
    setQuery,
    result,
    searching,
    searchError,
    input,
    dropTarget,
    entry,
    searchInput,
    scroll,
    draftStorageUnavailable:
      (!!memory?.storageUnavailable && !!text) || recovery.storageUnavailable,
    pendingSaves: recovery.entries.filter((r) => r.status !== 'confirmed'),
    retrySave,
    openFiles,
    selectFiles,
    a: { ...a, busy: a.busy || !!memory?.saving },
    question,
    aiReady,
    aiError,
    changed,
    search,
    ask,
    upload,
    save,
    saveContent,
  };
}
export type HomeWorkspace = ReturnType<typeof useHomeWorkspace>;
