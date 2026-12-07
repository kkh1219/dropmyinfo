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
};
export const HomeWorkspaceMemoryContext = createContext<HomeMemory | null>(
  null,
);

/** Session-scoped, in-memory UI context. No drafts or queries in URLs/storage. */
export default function HomeWorkspaceMemory({
  children,
}: {
  children: ReactNode;
}) {
  const [text, setText] = useState('');
  const [allowed, setAllowed] = useState(true);
  const [query, setQuery] = useState('');
  const submittedQuery = useRef('');
  const scroll = useRef(0);
  const writeBusy = useRef(false);
  const [saving, setSaving] = useState(false);
  const active = useRef(true);
  const operationId = useRef<string | null>(null);
  const feedback = useContext(HomeFeedbackContext);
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
      }}
    >
      {children}
    </HomeWorkspaceMemoryContext.Provider>
  );
}
