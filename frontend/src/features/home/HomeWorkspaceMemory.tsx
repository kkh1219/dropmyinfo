import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type MutableRefObject,
  type ReactNode,
  type SetStateAction,
} from 'react';
import { HomeFeedbackContext } from '../mascot/home-feedback';
import { readHomeDraft, writeHomeDraft } from './home-draft';
import { useSaveRequests } from './save-requests';

type HomeMemory = {
  text: string;
  setText: Dispatch<SetStateAction<string>>;
  allowed: boolean;
  setAllowed: Dispatch<SetStateAction<boolean>>;
  query: string;
  setQuery: Dispatch<SetStateAction<string>>;
  submittedQuery: MutableRefObject<string>;
  scroll: MutableRefObject<number>;
  writeBusy: MutableRefObject<boolean>;
  saving: boolean;
  setSaving: Dispatch<SetStateAction<boolean>>;
  active: MutableRefObject<boolean>;
  operationId: MutableRefObject<string | null>;
  storageUnavailable: boolean;
  recovery: ReturnType<typeof useSaveRequests>;
};
export const HomeWorkspaceMemoryContext = createContext<HomeMemory | null>(
  null,
);

/** Session-scoped UI context; only the unsaved draft is restored in this tab. */
export default function HomeWorkspaceMemory({
  children,
  sessionId,
}: {
  children: ReactNode;
  sessionId?: string;
}) {
  const [initial] = useState(() => readHomeDraft(sessionId));
  const recovery = useSaveRequests(sessionId);
  const [text, setText] = useState(initial?.text ?? '');
  const [allowed, setAllowed] = useState(initial?.allowed ?? true);
  const [storageUnavailable, setStorageUnavailable] = useState(false);
  const [query, setQuery] = useState('');
  const submittedQuery = useRef('');
  const scroll = useRef(0);
  const writeBusy = useRef(false);
  const [saving, setSaving] = useState(false);
  const active = useRef(true);
  const operationId = useRef<string | null>(null);
  const feedback = useContext(HomeFeedbackContext);
  useEffect(() => {
    setStorageUnavailable(!writeHomeDraft(sessionId, { text, allowed }));
  }, [sessionId, text, allowed]);
  useEffect(() => {
    const flush = () => {
      writeHomeDraft(sessionId, { text, allowed });
    };
    window.addEventListener('pagehide', flush);
    return () => window.removeEventListener('pagehide', flush);
  }, [sessionId, text, allowed]);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      if (operationId.current)
        feedback({ kind: 'save', id: operationId.current, state: 'canceled' });
    };
  }, [feedback]);
  return (
    <HomeWorkspaceMemoryContext.Provider
      value={{
        text,
        setText,
        allowed,
        setAllowed,
        query,
        setQuery,
        submittedQuery,
        scroll,
        writeBusy,
        saving,
        setSaving,
        active,
        operationId,
        storageUnavailable,
        recovery,
      }}
    >
      {children}
    </HomeWorkspaceMemoryContext.Provider>
  );
}
