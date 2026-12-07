import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUp } from 'lucide-react';
import { HomeSearchResults } from '../features/home/HomeLibrary';
import { useHomeWorkspace } from '../features/home/useHomeWorkspace';
import CanvasEntry from '../features/home/CanvasEntry';
import SaveRecovery from '../features/home/SaveRecovery';
import { captureTarget } from '../features/mascot/capture-motion';
export default function Capture() {
  const w = useHomeWorkspace();
  const [host, setHost] = useState<HTMLElement | null>(null);
  const area = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    setHost(document.getElementById('canvas-entry-host'));
  }, []);
  useLayoutEffect(() => {
    if (w.result && !w.searching && area.current)
      area.current.scrollTop = w.scroll.current;
  }, [w.result, w.searching]);
  const entry = <CanvasEntry workspace={w} />;
  return (
    <div className="capture-home home-hub capture-canvas">
      {host ? createPortal(entry, host) : entry}
      <input
        ref={w.input}
        type="file"
        aria-label="보관할 파일 선택"
        multiple
        hidden
        onChange={(e) => w.selectFiles(e.target.files)}
      />
      <section
        ref={area}
        className={'canvas-drop-surface' + (w.drag ? ' is-dragging' : '')}
        aria-label="자료 넣기"
        onScroll={(e) => {
          if (!w.searching) w.scroll.current = e.currentTarget.scrollTop;
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget && !w.a.busy) w.openFiles();
        }}
        onDragOver={(e) => {
          e.preventDefault();
          w.setDrag(true);
        }}
        onDragLeave={(e) => {
          if (
            !(e.relatedTarget instanceof Node) ||
            !e.currentTarget.contains(e.relatedTarget)
          )
            w.setDrag(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          w.setDrag(false);
          if (e.dataTransfer.files?.length) {
            w.upload(
              e.dataTransfer.files,
              captureTarget(
                'file',
                e.clientX,
                e.clientY,
                innerWidth,
                innerHeight,
                e.dataTransfer.files.length,
              ),
            );
            return;
          }
          const text =
            e.dataTransfer
              .getData?.('text/uri-list')
              ?.split('\n')
              .find((x) => x && !x.startsWith('#')) ||
            e.dataTransfer.getData?.('text/plain') ||
            '';
          if (text.trim())
            w.saveContent(
              text,
              false,
              captureTarget(
                'text',
                e.clientX,
                e.clientY,
                innerWidth,
                innerHeight,
              ),
            );
        }}
      >
        {w.draftStorageUnavailable && (
          <div className="notice error home-draft-warning" role="status">
            이 탭의 임시 보관을 사용할 수 없습니다. 서버에 저장하기 전에는
            내용을 복사해 두세요. 저장 결과를 확인할 때까지 새로고침하거나 탭을
            닫지 마세요.
          </div>
        )}
        <SaveRecovery workspace={w} />
        {w.searchError && (
          <div className="home-error" role="alert">
            <p>{w.searchError}</p>
            <button className="btn" onClick={w.search}>
              다시 검색
            </button>
          </div>
        )}
        {w.result || w.searching ? (
          <HomeSearchResults workspace={w} />
        ) : (
          <button
            type="button"
            aria-label="빈 공간을 눌러 파일 추가"
            ref={w.dropTarget}
            className="canvas-drop-target"
            disabled={w.a.busy}
            onClick={w.openFiles}
          />
        )}
      </section>
      <form
        className="canvas-search-bar"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          w.search();
          if (area.current) area.current.scrollTop = 0;
        }}
      >
        <label htmlFor="home-query" className="home-sr-only">
          내 저장 자료 검색
        </label>
        <input
          id="home-query"
          ref={w.searchInput}
          type="search"
          placeholder="기억나는 단어나 내용으로 내 자료를 찾아보세요."
          value={w.query}
          onChange={(e) => w.setQuery(e.target.value)}
          maxLength={2000}
          autoComplete="off"
        />
        <button
          aria-label="내 자료 찾기"
          disabled={!w.query.trim() || w.searching}
          className="canvas-search-send"
        >
          <ArrowUp size={26} />
        </button>
      </form>
    </div>
  );
}
