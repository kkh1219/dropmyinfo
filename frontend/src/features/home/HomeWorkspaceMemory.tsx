import {
  createContext,
  useRef,
  useState,
  type Dispatch,
  type MutableRefObject,
  type ReactNode,
  type SetStateAction,
} from 'react';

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
      }}
    >
      {children}
    </HomeWorkspaceMemoryContext.Provider>
  );
}
