import { createContext, useRef, type ReactNode } from 'react';
export type Criteria = { query: string; type: string; topic: string };
export type LibraryMemory = {
  form: Criteria & { tab: string };
  applied: Criteria;
  selected: string[];
  pages: number;
  scrollTop: number;
};
export const LibraryMemoryContext = createContext<Map<
  string,
  LibraryMemory
> | null>(null);
export function newLibraryMemory(query: string): LibraryMemory {
  const form = {
    query: query.slice(0, 2000),
    type: '',
    topic: '',
    tab: 'documents',
  };
  return {
    form,
    applied: { query: form.query.trim(), type: '', topic: '' },
    selected: [],
    pages: 1,
    scrollTop: 0,
  };
}
/** UI context only: no result/token cache and no browser-storage writes. */
export default function LibraryMemoryProvider({
  children,
}: {
  children: ReactNode;
}) {
  const views = useRef(new Map<string, LibraryMemory>());
  return (
    <LibraryMemoryContext.Provider value={views.current}>
      {children}
    </LibraryMemoryContext.Provider>
  );
}
