import { useContext, useEffect, useRef, useState } from 'react';
import { api, Row, key, go } from '../../api';
import { useData, useAction, Ctx } from '../../ui';
import { HomeFeedbackContext } from '../mascot/home-feedback';
import { captureTarget, type CaptureTarget } from '../mascot/capture-motion';
import { HomeWorkspaceMemoryContext } from './HomeWorkspaceMemory';

export function useHomeWorkspace() {
  const memory = useContext(HomeWorkspaceMemoryContext);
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
  const upload = async (files: FileList | null, target?: CaptureTarget) => {
    if (!files?.length || writeBusy.current) return;
    writeBusy.current = true;
    memory?.setSaving(true);
    const operation = key();
    operationId.current = operation;
    feedback({
      kind: 'save',
      id: operation,
      state: 'saving',
      target: target ?? targetFor('file', dropTarget.current, files.length),
      startedAt: Date.now(),
    });
    try {
      await a.run(async () => {
        let stored = 0;
        const failed: string[] = [];
        for (const f of Array.from(files)) {
          if (!saveActive()) break;
          const fd = new FormData();
          fd.set('file', f);
          fd.set('idempotency_key', key());
          fd.set('ai_allowed', String(allowed));
          try {
            await api('/uploads', 'POST', fd);
            stored++;
          } catch (e) {
            failed.push(f.name + ': ' + (e as Error).message);
          }
        }
        const success = stored ? stored + '개 원본 저장 완료' : '';
        const errors = failed.length
          ? failed.length +
            '개 저장 실패 (' +
            failed.slice(0, 3).join(', ') +
            (failed.length > 3 ? ' 외' : '') +
            ')'
          : '';
        if (saveActive()) {
          notify([success, errors].filter(Boolean).join(' · '));
          feedback({
            kind: 'save',
            id: operation,
            state: failed.length ? 'error' : 'saved',
          });
        }
      });
    } finally {
      operationId.current = null;
      writeBusy.current = false;
      memory?.setSaving(false);
      if (input.current) input.current.value = '';
    }
  };
  const saveContent = async (
    content: string,
    clearDraft = false,
    target?: CaptureTarget,
  ) => {
    const value = content.trim();
    if (!value || writeBusy.current) return;
    writeBusy.current = true;
    memory?.setSaving(true);
    const operation = key();
    operationId.current = operation;
    feedback({
      kind: 'save',
      id: operation,
      state: 'saving',
      target: target ?? targetFor('text', entry.current),
      startedAt: Date.now(),
    });
    try {
      return await a.run(async () => {
        try {
          const d = await api('/captures', 'POST', {
            kind: /^https?:\/\/\S+$/.test(value) ? 'url' : 'text',
            content: /^https?:\/\/\S+$/.test(value) ? value : content,
            ai_allowed: allowed,
            idempotency_key: key(),
          });
          if (saveActive()) {
            notify(d.title + ' · 원본 저장 완료');
            feedback({ kind: 'save', id: operation, state: 'saved' });
          }
          if (clearDraft)
            setText((current) => (current === content ? '' : current));
          return d;
        } catch (e) {
          if (saveActive()) {
            notify('저장 실패 · ' + (e as Error).message);
            feedback({ kind: 'save', id: operation, state: 'error' });
          }
          throw e;
        }
      });
    } finally {
      operationId.current = null;
      writeBusy.current = false;
      memory?.setSaving(false);
    }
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
    draftStorageUnavailable: !!memory?.storageUnavailable && !!text,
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
