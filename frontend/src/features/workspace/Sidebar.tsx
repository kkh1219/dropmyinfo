import { useEffect, useRef, useState } from 'react';
import { PanelLeft, X } from 'lucide-react';
import { go } from '../../api';
import { primaryNavigation } from '../../screenRegistry';
import DocumentTree from './DocumentTree';
export default function Sidebar() {
  const [pinned, setPinned] = useState(false),
    [peek, setPeek] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null),
    panel = useRef<HTMLElement>(null);
  const open = pinned || peek;
  const close = () => {
    setPinned(false);
    setPeek(false);
    trigger.current?.focus();
  };
  useEffect(() => {
    if (pinned)
      panel.current?.querySelector<HTMLButtonElement>('button')?.focus();
  }, [pinned]);
  return (
    <div
      className="sidebar-anchor"
      onPointerEnter={(e) => {
        if (e.pointerType === 'mouse') setPeek(true);
      }}
      onPointerLeave={(e) => {
        if (
          !e.currentTarget.contains(e.relatedTarget as Node | null) &&
          !pinned &&
          !panel.current?.contains(document.activeElement)
        )
          setPeek(false);
      }}
    >
      <button
        ref={trigger}
        className="canvas-icon"
        aria-label="자료함 사이드바 열기"
        aria-expanded={open}
        aria-controls="workspace-sidebar"
        onClick={() => (pinned ? close() : setPinned(true))}
      >
        <PanelLeft size={25} />
      </button>
      {pinned && (
        <button
          className="sidebar-scrim"
          aria-label="사이드바 바깥 닫기"
          onClick={close}
        />
      )}
      {open && (
        <aside
          id="workspace-sidebar"
          ref={panel}
          className={'workspace-sidebar' + (!pinned ? ' is-peek' : '')}
          aria-label="나의 자료함"
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              close();
            }
            if (e.key === 'Tab' && pinned) {
              const focusables = Array.from(
                panel.current?.querySelectorAll<HTMLElement>(
                  'button:not(:disabled),a,summary,input,select',
                ) || [],
              ).filter((x) => x.getClientRects().length);
              const first = focusables[0],
                last = focusables.at(-1);
              if (e.shiftKey && document.activeElement === first) {
                e.preventDefault();
                last?.focus();
              } else if (!e.shiftKey && document.activeElement === last) {
                e.preventDefault();
                first?.focus();
              }
            }
          }}
        >
          <div className="sidebar-title">
            <button
              onClick={() => {
                go('/capture');
                close();
              }}
            >
              dropmyinfo
            </button>
            <button
              className="canvas-icon"
              aria-label="사이드바 닫기"
              onClick={close}
            >
              <X />
            </button>
          </div>
          <nav className="sidebar-navigation" aria-label="주요 화면">
            {primaryNavigation.map((s) => (
              <button
                key={s.id}
                onClick={() => {
                  go('/' + s.id);
                  close();
                }}
              >
                {s.title}
              </button>
            ))}
            <button
              onClick={() => {
                go('/library');
                close();
              }}
            >
              전체 기록
            </button>
          </nav>
          <h2 className="sidebar-section-title">자료</h2>
          <div className="sidebar-body">
            <DocumentTree onNavigate={close} />
          </div>
        </aside>
      )}
    </div>
  );
}
