import { useLayoutEffect, useRef } from 'react';
import { Check } from 'lucide-react';
import type { HomeWorkspace } from './useHomeWorkspace';
export default function CanvasEntry({
  workspace: w,
}: {
  workspace: HomeWorkspace;
}) {
  const field = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const resize = () => {
      const el = field.current;
      if (!el) return;
      el.style.height = 'auto';
      const height = window.visualViewport?.height || window.innerHeight;
      const max = Math.max(64, Math.min(260, height * 0.28));
      el.style.height = Math.min(max, Math.max(44, el.scrollHeight)) + 'px';
      el.style.overflowY = el.scrollHeight > max ? 'auto' : 'hidden';
    };
    resize();
    window.addEventListener('resize', resize);
    window.visualViewport?.addEventListener('resize', resize);
    return () => {
      window.removeEventListener('resize', resize);
      window.visualViewport?.removeEventListener('resize', resize);
    };
  }, [w.text]);
  return (
    <section
      ref={w.entry}
      className="canvas-entry"
      aria-label="텍스트와 링크 넣기"
    >
      <textarea
        ref={field}
        aria-label="링크 또는 메모"
        placeholder="간직할 내용이나 링크를 여기에 적어보세요."
        maxLength={250000}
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
      <div className="canvas-entry-actions">
        <label>
          <input
            type="checkbox"
            checked={w.allowed}
            onChange={(e) => w.setAllowed(e.target.checked)}
          />
          ChatGPT로 요약·분류 허용
        </label>
        <button
          aria-label="자료 저장"
          className="canvas-icon"
          disabled={!w.text.trim() || w.a.busy}
          onClick={w.save}
        >
          <Check size={20} />
        </button>
      </div>
    </section>
  );
}
