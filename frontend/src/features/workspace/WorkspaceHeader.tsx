import { useEffect, useRef } from 'react';
import { CalendarDays, Menu } from 'lucide-react';
import { go } from '../../api';
import { moreNavigation, utilityNavigation } from '../../screenRegistry';
import Sidebar from './Sidebar';
import AIUsageMenu from './AIUsageMenu';
export default function WorkspaceHeader({
  home,
  onLogout,
}: {
  home: boolean;
  onLogout: () => void;
}) {
  const more = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (e: PointerEvent) => {
      if (more.current && !more.current.contains(e.target as Node))
        more.current.open = false;
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, []);
  const calendar = utilityNavigation.find((s) => s.id === 'calendar');
  return (
    <header className="canvas-header">
      <Sidebar />
      {home ? (
        <div id="canvas-entry-host" className="canvas-entry-host" />
      ) : (
        <a href="#/capture" className="canvas-brand">
          dropmyinfo
        </a>
      )}
      <div className="canvas-header-actions">
        {utilityNavigation.some((s) => s.id === 'ai') && <AIUsageMenu />}
        {calendar && (
          <button
            className="canvas-icon"
            aria-label="캘린더 열기"
            onClick={() => go('/' + calendar.id)}
          >
            <CalendarDays size={25} />
          </button>
        )}
        <details
          className="more-menu canvas-more"
          ref={more}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && more.current) {
              more.current.open = false;
              more.current.querySelector<HTMLElement>('summary')?.focus();
            }
          }}
        >
          <summary aria-label="더보기" className="canvas-icon">
            <Menu size={26} />
          </summary>
          <div className="more-popover">
            {moreNavigation.map((s) => (
              <button
                key={s.id}
                onClick={() => {
                  if (more.current) more.current.open = false;
                  go('/' + s.id);
                }}
              >
                {s.title}
              </button>
            ))}
            <div className="more-divider" />
            <button onClick={onLogout}>로그아웃</button>
          </div>
        </details>
      </div>
    </header>
  );
}
