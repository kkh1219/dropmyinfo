import {
  lazy,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { HomeFeedbackManagedContext } from './features/mascot/HomeFeedbackProvider';
import MascotBoundary from './features/mascot/MascotBoundary';
import { JobFeedbackBridge } from './features/mascot/job-feedback';
import { HomeFeedbackContext } from './features/mascot/home-feedback';
import { ShieldCheck } from 'lucide-react';
import { api } from './api';
import { Ctx, Empty } from './ui';
import Login from './screens/Login';
import { renderScreen } from './screenRegistry';
import { applyTheme, useThemeSettings } from './features/theme/settings';
import './features/theme/theme.css';
import WorkspaceHeader from './features/workspace/WorkspaceHeader';
import HomeWorkspaceMemory from './features/home/HomeWorkspaceMemory';
import { SearchAnswerMemory } from './features/library/SearchAnswer';
import LibraryMemoryProvider from './features/library/LibraryMemory';
import { useConnection } from './features/workspace/useConnection';
import './features/workspace/connection.css';
import NotificationToast, {
  aiProcessingNotice,
} from './features/workspace/NotificationToast';
const ProductionMascot = lazy(
  () => import('./features/mascot/ProductionMascot'),
);
export default function App() {
  const theme = useThemeSettings();
  useEffect(() => applyTheme(theme), [theme]);
  const feedback = useContext(HomeFeedbackContext);
  const managedFeedback = useContext(HomeFeedbackManagedContext);
  const { state, offline, checking, tick, refresh, retry, signedOut } =
    useConnection();
  const [route, setRoute] = useState(location.hash.slice(1) || '/capture'),
    [toast, setToast] = useState<{ id: number; message: string } | null>(null);
  const shell = useRef<HTMLDivElement>(null);
  const sequence = useRef(0);
  const notify = useCallback(
    (message: string) => setToast({ id: ++sequence.current, message }),
    [],
  );
  const dismiss = useCallback(() => setToast(null), []);
  useEffect(() => {
    const f = () => setRoute(location.hash.slice(1) || '/capture');
    addEventListener('hashchange', f);
    return () => removeEventListener('hashchange', f);
  }, []);
  useEffect(() => {
    const resize = () =>
      shell.current?.style.setProperty(
        '--app-vh',
        (window.visualViewport?.height || window.innerHeight) + 'px',
      );
    resize();
    window.visualViewport?.addEventListener('resize', resize);
    window.addEventListener('resize', resize);
    return () => {
      window.visualViewport?.removeEventListener('resize', resize);
      window.removeEventListener('resize', resize);
    };
  }, []);
  useEffect(() => {
    if (managedFeedback) feedback({ kind: 'reset' });
  }, [state?.authenticated, state?.session_id, feedback, managedFeedback]);
  useEffect(() => {
    if (!state?.authenticated) return;
    const bridge =
      state.features?.home_mascot === true
        ? new JobFeedbackBridge(feedback, () => api('/mascot-state'))
        : undefined;
    const s = new EventSource(
      '/api/v1/events?after=' + (state.event_cursor || 0),
    );
    s.onopen = () => {
      void bridge?.synchronize();
    };
    s.onerror = () => {
      bridge?.disconnected();
      refresh();
    };
    let timer: number | undefined;
    let cursor = Number(state.event_cursor) || 0;
    s.onmessage = (message) => {
      try {
        const event = JSON.parse(message.data);
        if (!event || !Number.isSafeInteger(event.id) || event.id <= cursor)
          return;
        cursor = event.id;
        const text = aiProcessingNotice(event);
        if (text) notify(text);
        if (
          event.kind === 'job.changed' &&
          ['SUMMARY', 'ANSWER', 'EDIT'].includes(event.data?.stage) &&
          typeof event.data?.job_id === 'string'
        )
          if (bridge) bridge.receive(event);
          else
            feedback({
              kind: 'job',
              id: event.data.job_id,
              state: event.data.state,
            });
      } catch {
        return;
      }
      clearTimeout(timer);
      timer = window.setTimeout(refresh, 350);
    };
    return () => {
      s.close();
      bridge?.dispose();
      clearTimeout(timer);
    };
  }, [
    state?.authenticated,
    state?.session_id,
    state?.features?.home_mascot,
    feedback,
  ]);
  const [path, query = ''] = route.split('?'),
    q = new URLSearchParams(query),
    screen = path.split('/')[1] || 'capture',
    id = path.split('/')[2];
  return (
    <Ctx.Provider value={{ notify, changed: refresh, tick }}>
      <div
        ref={shell}
        className={
          'memory-app canvas-shell' +
          (state?.authenticated ? ' is-authenticated' : '')
        }
      >
        {state?.authenticated ? (
          <WorkspaceHeader
            home={screen === 'capture'}
            onLogout={() =>
              api('/session/logout', 'POST', {})
                .then(signedOut)
                .catch((e) => notify(e.message))
            }
          />
        ) : (
          <header className="canvas-login-header">
            <a href="#/capture">dropmyinfo</a>
          </header>
        )}
        <main
          className={
            'content' +
            (screen === 'capture' && state?.authenticated
              ? ' capture-content'
              : '')
          }
        >
          {!state ? (
            <Empty>
              {offline
                ? '서버 연결을 기다리고 있습니다.'
                : '자료함에 연결하고 있습니다.'}
            </Empty>
          ) : !state.authenticated ? (
            <Login configured={state.owner_configured} done={refresh} />
          ) : (
            <HomeWorkspaceMemory
              key={state.session_id || 'owner'}
              sessionId={state.session_id}
            >
              <SearchAnswerMemory>
                <LibraryMemoryProvider>
                  {renderScreen(screen, { id, query: q })}
                </LibraryMemoryProvider>
              </SearchAnswerMemory>
            </HomeWorkspaceMemory>
          )}
        </main>
        {offline && (
          <aside className="connection-notice" role="status" aria-live="polite">
            <span>
              서버 연결이 끊겼어요. 작성 내용은 유지하며 다시 연결하고 있습니다.
              서버 저장은 아직 확인되지 않았어요.
            </span>
            <button className="btn" onClick={retry} disabled={checking}>
              {checking ? '연결 확인 중…' : '다시 연결'}
            </button>
          </aside>
        )}
        {state?.authenticated &&
          state.features?.home_mascot === true &&
          screen === 'capture' && (
            <MascotBoundary key={state.session_id || 'owner'}>
              <Suspense fallback={null}>
                <ProductionMascot />
              </Suspense>
            </MascotBoundary>
          )}
        {!state?.authenticated && (
          <footer className="app-footer">
            <ShieldCheck size={13} />
            나만의 자료함 · 이 맥북에 보관 · 내부 네트워크
          </footer>
        )}
        {toast && <NotificationToast notice={toast} onClose={dismiss} />}
      </div>
    </Ctx.Provider>
  );
}
