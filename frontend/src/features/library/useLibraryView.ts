import {
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { api, type Row } from '../../api';
import { Ctx } from '../../ui';
import type { Criteria, LibraryMemory } from './LibraryMemory';

export function useLibraryView(memory: LibraryMemory) {
  const [form, setForm] = useState(memory.form),
    [selected, setSelected] = useState(memory.selected);
  const [result, setResult] = useState<Row | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const { tick } = useContext(Ctx);
  const root = useRef<HTMLDivElement>(null),
    alive = useRef(true),
    sequence = useRef(0),
    intent = useRef(0);
  const request = useRef<AbortController | null>(null),
    loading = useRef(false),
    currentResult = useRef<Row | null>(null);
  const restoreTop = useRef<number | null>(memory.scrollTop);
  const changeForm = (patch: Partial<typeof form>) => {
    const next = { ...memory.form, ...patch };
    memory.form = next;
    setForm(next);
    return next;
  };
  const changeSelection = (ids: string[]) => {
    memory.selected = ids;
    setSelected(ids);
  };
  const fetchPage = (
    criteria: Criteria,
    cursor: number,
    signal: AbortSignal,
  ) =>
    criteria.query
      ? api(
          '/search',
          'POST',
          {
            query: criteria.query,
            filters: { type: criteria.type, topic: criteria.topic },
            cursor,
            limit: 40,
          },
          signal,
        )
      : api(
          '/documents?limit=40&cursor=' +
            cursor +
            (criteria.type
              ? '&type=' + encodeURIComponent(criteria.type)
              : '') +
            (criteria.topic
              ? '&topic=' + encodeURIComponent(criteria.topic)
              : ''),
          'GET',
          undefined,
          signal,
        );
  const load = async (criteria: Criteria, pages = 1, append = false) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const generation = ++sequence.current;
    const valid = () =>
      alive.current &&
      !controller.signal.aborted &&
      sequence.current === generation;
    const previous = currentResult.current;
    let cursor = append ? previous?.next_cursor : 0,
      loaded = append ? memory.pages : 0;
    let items: Row[] = append ? previous?.items || [] : [];
    if (cursor == null) return;
    if (!append) {
      restoreTop.current = memory.scrollTop;
      currentResult.current = null;
      setResult(null);
    } else restoreTop.current = null;
    loading.current = true;
    setBusy(true);
    setError('');
    try {
      let last: Row;
      do {
        last = await fetchPage(criteria, cursor, controller.signal);
        if (!valid()) return;
        items = [...items, ...last.items];
        loaded++;
        const next = last.next_cursor;
        if (append || loaded >= pages || next == null || next <= cursor) break;
        cursor = next;
      } while (true);
      const unique = [...new Map(items.map((d) => [d.id, d])).values()];
      const value = { ...last, items: unique, submitted_query: criteria.query };
      memory.pages = loaded;
      const ids = new Set(unique.map((d) => d.id));
      changeSelection(memory.selected.filter((id) => ids.has(id)));
      currentResult.current = value;
      setResult(value);
    } catch (e) {
      if (valid()) setError((e as Error).message);
    } finally {
      if (valid()) {
        loading.current = false;
        setBusy(false);
      }
    }
  };
  useEffect(() => {
    alive.current = true;
    void load(memory.applied, memory.pages);
    return () => {
      alive.current = false;
      ++sequence.current;
      request.current?.abort();
    };
  }, [tick]);
  useLayoutEffect(() => {
    const main = root.current?.closest<HTMLElement>('main.content');
    if (!main) return;
    const scroll = () => {
      if (restoreTop.current === null && !loading.current)
        memory.scrollTop = main.scrollTop;
    };
    main.addEventListener('scroll', scroll, { passive: true });
    return () => main.removeEventListener('scroll', scroll);
  }, [memory]);
  useLayoutEffect(() => {
    if (!result || restoreTop.current === null) return;
    const main = root.current?.closest<HTMLElement>('main.content');
    if (main) main.scrollTop = restoreTop.current;
    restoreTop.current = null;
  }, [result]);
  const apply = (next = form) => {
    ++intent.current;
    memory.applied = {
      query: next.query.trim(),
      type: next.type,
      topic: next.topic,
    };
    memory.pages = 1;
    memory.scrollTop = 0;
    changeSelection([]);
    void load(memory.applied);
  };
  const toggle = (id: string) => {
    if (
      loading.current ||
      !currentResult.current?.items.some((d: Row) => d.id === id)
    )
      return;
    changeSelection(
      memory.selected.includes(id)
        ? memory.selected.filter((x) => x !== id)
        : [...memory.selected, id],
    );
  };
  const scopeGuard = () => {
    const generation = intent.current;
    return () => alive.current && intent.current === generation;
  };
  return {
    root,
    form,
    selected,
    result,
    busy,
    error,
    toggle,
    scopeGuard,
    setQuery: (query: string) => changeForm({ query }),
    setTab: (tab: string) => changeForm({ tab }),
    setType: (type: string) => apply(changeForm({ type })),
    setTopic: (topic: string) => apply(changeForm({ topic })),
    search: () => apply(memory.form),
    refresh: () => load(memory.applied, memory.pages),
    more: () => {
      if (!loading.current && currentResult.current?.next_cursor != null)
        void load(memory.applied, 1, true);
    },
  };
}
