import React, { useEffect, useRef, useState } from 'react';
import { api, Row, key, go, draftKey, validProposal } from '../api';
import { Notice, Heading, Button, useAction } from '../ui';
export default function Editor({
  id,
  documentId,
}: {
  id: string | undefined;
  documentId: string | null;
}) {
  const [note, setNote] = useState<Row | null>(null),
    [title, setTitle] = useState(''),
    [content, setContent] = useState(''),
    [saved, setSaved] = useState(''),
    [savedTitle, setSavedTitle] = useState(''),
    [blocked, setBlocked] = useState(false),
    [source, setSource] = useState<Row | null>(null),
    [history, setHistory] = useState<Row[]>([]),
    [instruction, setInstruction] = useState(''),
    [proposal, setProposal] = useState<Row | null>(null),
    [selection, setSelection] = useState({ start: 0, end: 0 }),
    [readyKey, setReadyKey] = useState(''),
    [draftVersion, setDraftVersion] = useState(0),
    [loadError, setLoadError] = useState(''),
    [hasOtherDraft, setHasOtherDraft] = useState(false);
  const storageKey = draftKey(id, documentId);
  const textarea = useRef<HTMLTextAreaElement>(null),
    a = useAction();
  useEffect(() => {
    let active = true;
    setReadyKey('');
    setLoadError('');
    setNote(null);
    setSource(null);
    setBlocked(false);
    setHistory([]);
    setProposal(null);
    setHasOtherDraft(false);
    const load = async () => {
      try {
        const [n, d] = await Promise.all([
          id ? api('/annotations/' + id) : Promise.resolve(null),
          documentId ? api('/documents/' + documentId) : Promise.resolve(null),
        ]);
        if (!active) return;
        if (d?.default_note_id) {
          go('/editor/' + d.default_note_id);
          return;
        }
        // Keep the old unscoped draft intact. It is opened only as a free
        // memo, never guessed to belong to the currently selected source.
        const raw = localStorage.getItem(storageKey);
        const draft = raw ? JSON.parse(raw) : null;
        if (
          draft &&
          (typeof draft.title !== 'string' || typeof draft.content !== 'string')
        )
          throw new Error(
            '임시 메모를 읽지 못했습니다. 기존 내용은 보존되어 있습니다.',
          );
        setHasOtherDraft(
          Boolean(documentId && !id && localStorage.getItem(draftKey())),
        );
        setNote(n);
        setSource(d);
        setTitle(draft?.title ?? n?.title ?? '');
        setContent(draft?.content ?? n?.content ?? '');
        setSaved(n?.content || '');
        setSavedTitle(n?.title || '');
        setBlocked(Boolean(draft && n && draft.base_version !== n.version));
        setDraftVersion(draft?.base_version ?? n?.version ?? 0);
        setReadyKey(storageKey);
      } catch (error) {
        if (active) setLoadError((error as Error).message);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [id, documentId, storageKey]);
  useEffect(() => {
    // A route change must not write the previous screen's state to the new key.
    if (readyKey === storageKey && (content !== saved || title !== savedTitle))
      localStorage.setItem(
        storageKey,
        JSON.stringify({ title, content, base_version: draftVersion }),
      );
  }, [title, content, saved, savedTitle, storageKey, readyKey, draftVersion]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (content !== saved || title !== savedTitle) {
        e.preventDefault();
      }
    };
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, [content, saved, title, savedTitle]);
  const save = () =>
    a.run(async () => {
      const body = {
        title,
        content,
        expected_version: note?.version,
        source_refs:
          note?.source_refs ||
          (source
            ? [{ document_id: source.id, revision_id: source.revision_id }]
            : []),
        document_id: source?.id,
        idempotency_key: key(),
      };
      const n = await api(
        '/annotations' + (id ? '/' + id : ''),
        id ? 'PATCH' : 'POST',
        body,
      );
      setNote(n);
      setDraftVersion(n.version);
      setSaved(content);
      setSavedTitle(title);
      localStorage.removeItem(storageKey);
      if (!id) go('/editor/' + n.id);
      return n;
    }, '메모를 저장했습니다.');
  const propose = () =>
    a.run(async () => {
      const r = await api('/edit-proposals', 'POST', {
        content,
        selection_start: selection.start,
        selection_end: selection.end,
        instruction,
        source_refs:
          note?.source_refs ||
          (source
            ? [{ document_id: source.id, revision_id: source.revision_id }]
            : []),
        client_request_id: key(),
      });
      setProposal({
        ...r,
        base_content: content,
        start: selection.start,
        end: selection.end,
      });
    });
  useEffect(() => {
    if (!proposal || !['PENDING', 'RUNNING'].includes(proposal.state)) return;
    const timer = setInterval(
      () =>
        api('/edit-proposals/' + proposal.id).then((r) =>
          setProposal((old) => ({ ...old, ...r })),
        ),
      1000,
    );
    return () => clearInterval(timer);
  }, [proposal?.id, proposal?.state]);
  return (
    <>
      <Heading
        title={id ? '메모 편집' : '새 메모'}
        description="원본을 보존하며 나의 생각을 별도 메모로 저장합니다."
        action={
          <Button
            primary
            disabled={
              a.busy || !content.trim() || blocked || readyKey !== storageKey
            }
            onClick={save}
          >
            저장{' '}
            {content !== saved || title !== savedTitle ? '· 변경 있음' : ''}
          </Button>
        }
      />
      <div className="editor-grid">
        <div className="panel stack editor-main">
          {loadError && <Notice error>{loadError}</Notice>}
          {hasOtherDraft && (
            <Notice>
              <p>
                저장하지 않은 다른 메모가 있습니다. 기존 내용은 그대로 보관되어
                있습니다.
              </p>
              <Button onClick={() => go('/editor')}>다른 임시 메모 확인</Button>
            </Notice>
          )}
          {blocked && (
            <Notice error>
              <div>
                이 기기의 임시 본문과 서버 버전이 다릅니다.
                <div className="row">
                  <Button
                    onClick={() => {
                      localStorage.setItem(
                        draftKey(),
                        JSON.stringify({ title, content, base_version: 0 }),
                      );
                      go('/editor');
                    }}
                  >
                    임시 본문을 새 메모로 옮기기
                  </Button>
                  <Button
                    onClick={() => {
                      if (
                        note &&
                        confirm('임시 본문 대신 최신 저장 내용을 가져올까요?')
                      ) {
                        setTitle(note.title);
                        setContent(note.content);
                        setDraftVersion(note.version);
                        setBlocked(false);
                        localStorage.removeItem(storageKey);
                      }
                    }}
                  >
                    최신 저장 내용 불러오기
                  </Button>
                </div>
              </div>
            </Notice>
          )}
          <input
            className="field editor-title"
            aria-label="메모 제목"
            value={title}
            placeholder="제목"
            maxLength={200}
            onChange={(e) => setTitle(e.target.value)}
          />
          <textarea
            className="field editor-body"
            aria-label="메모 본문"
            ref={textarea}
            value={content}
            placeholder="생각을 적어보세요…"
            onChange={(e) => setContent(e.target.value)}
            onSelect={() => {
              const el = textarea.current;
              if (el)
                setSelection({
                  start: el.selectionStart,
                  end: el.selectionEnd,
                });
            }}
          />
          <small className="muted">
            {content.length.toLocaleString()}자 ·{' '}
            {note ? '저장 버전 ' + note.version : '아직 저장하지 않음'} · 변경
            중 본문은 이 기기에 임시 보관
          </small>
          <div className="snapshot stack">
            <h3>선택 부분 AI 편집</h3>
            <p className="micro muted">
              본문에서 부분을 선택하고 요청하세요. 제안은 직접 적용한 뒤
              저장합니다.
            </p>
            <input
              className="field"
              aria-label="AI 편집 요청"
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              placeholder="더 간결한 문장으로 다듬어줘"
            />
            <Button
              disabled={
                a.busy ||
                selection.start === selection.end ||
                !instruction.trim()
              }
              onClick={propose}
            >
              편집 제안 받기
            </Button>
            {proposal && (
              <>
                <div className="read-only">
                  {proposal.text || proposal.state}
                </div>
                <Button
                  disabled={
                    proposal.state !== 'READY' ||
                    !validProposal(
                      proposal,
                      content,
                      selection.start,
                      selection.end,
                    )
                  }
                  onClick={() => {
                    if (
                      validProposal(
                        proposal,
                        content,
                        selection.start,
                        selection.end,
                      )
                    ) {
                      setContent(
                        content.slice(0, proposal.start) +
                          proposal.text +
                          content.slice(proposal.end),
                      );
                      setProposal(null);
                    }
                  }}
                >
                  제안 적용
                </Button>
              </>
            )}
          </div>
          {a.error && <Notice error>{a.error}</Notice>}
        </div>
        <aside
          className="panel stack editor-sources"
          aria-label="참고 자료와 메모 이력"
        >
          <h3>참고 자료</h3>
          {source && (
            <Button onClick={() => go('/reader/' + source.id)}>
              {source.title} ↗
            </Button>
          )}
          {note?.source_refs.map((r: Row) => (
            <Button
              key={r.document_id}
              onClick={() =>
                go('/reader/' + r.document_id + '?revision=' + r.revision_id)
              }
            >
              참고 원문 ↗
            </Button>
          ))}
          {!source && !note?.source_refs.length && (
            <p className="muted">자유롭게 작성하는 메모입니다.</p>
          )}
          <h3>저장 이력</h3>
          <Button
            disabled={!id}
            onClick={() =>
              api('/annotations/' + id + '/versions').then((r) =>
                setHistory(r.items),
              )
            }
          >
            버전 확인
          </Button>
          {history.map((v) => (
            <button
              className="snapshot"
              key={v.version}
              onClick={() => {
                if (
                  confirm(
                    '이 버전 내용을 편집기에 가져올까요? 저장 전에는 현재 메모에 반영되지 않습니다.',
                  )
                ) {
                  setTitle(v.title);
                  setContent(v.content);
                }
              }}
            >
              버전 {v.version} · {v.created_at.slice(0, 16)}
              <p>{v.content.slice(0, 70)}</p>
            </button>
          ))}
        </aside>
      </div>
    </>
  );
}
