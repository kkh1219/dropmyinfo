import { Upload, FileText, Check } from 'lucide-react';
import { go } from '../../api';
import { Notice } from '../../ui';
import type { HomeWorkspace } from './useHomeWorkspace';
import { captureTarget } from '../mascot/capture-motion';
export default function CapturePanel({
  workspace: w,
}: {
  workspace: HomeWorkspace;
}) {
  return (
    <section
      ref={w.entry}
      className="capture-card home-capture-panel"
      aria-label="자료 넣기"
    >
      <div className="home-panel-heading">
        <span className="home-symbol">
          <Upload aria-hidden="true" />
        </span>
        <h2>새 자료 넣기</h2>
      </div>
      <p className="home-panel-description">파일도, 링크도, 떠오른 생각도.</p>
      <button
        ref={w.dropTarget}
        className={'capture-drop' + (w.drag ? ' dragging' : '')}
        onClick={() => w.input.current?.click()}
        disabled={w.a.busy}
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
        }}
      >
        <span className="home-file-stack" aria-hidden="true">
          <FileText />
          <Upload />
        </span>
        <strong>
          {w.a.busy
            ? '자료를 안전하게 저장하고 있어요…'
            : w.drag
              ? '여기에 놓으면 저장을 시작합니다'
              : '파일을 끌어놓거나 선택하세요'}
        </strong>
        <span className="drop-formats">PDF · 문서 · 시트 · 사진 · 메모</span>
      </button>
      <input
        ref={w.input}
        type="file"
        aria-label="보관할 파일 선택"
        multiple
        hidden
        onChange={(e) => w.upload(e.target.files)}
      />
      <div className="capture-quick">
        <div className="quick-entry">
          <textarea
            aria-label="링크 또는 메모"
            placeholder="링크를 붙여넣거나, 생각을 적어보세요"
            value={w.text}
            onChange={(e) => w.setText(e.target.value)}
            onKeyDown={(e) => {
              if (
                (e.metaKey || e.ctrlKey) &&
                e.key === 'Enter' &&
                !e.nativeEvent.isComposing &&
                w.text.trim() &&
                !w.a.busy
              ) {
                e.preventDefault();
                w.save();
              }
            }}
          />
          <button
            className="quick-save"
            aria-label="자료 저장"
            disabled={!w.text.trim() || w.a.busy}
            onClick={w.save}
          >
            <Check size={20} />
          </button>
        </div>
        <div className="quick-bottom">
          <button onClick={() => go('/editor')}>메모 펼쳐 쓰기</button>
          <span>⌘ / Ctrl + Enter</span>
        </div>
      </div>
      <div className="capture-foot">
        <label>
          <input
            type="checkbox"
            checked={w.allowed}
            onChange={(e) => w.setAllowed(e.target.checked)}
          />
          ChatGPT로 요약·분류 허용
        </label>
      </div>
      {w.a.error && <Notice error>{w.a.error}</Notice>}
    </section>
  );
}
