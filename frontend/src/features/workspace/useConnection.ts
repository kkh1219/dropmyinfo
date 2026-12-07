import { useCallback, useEffect, useRef, useState } from 'react';
import { api, setCSRF, type Row } from '../../api';
import { retainHomeDraft } from '../home/home-draft';

export function useConnection() {
  const [state, setState] = useState<Row | null>(null);
  const [offline, setOffline] = useState(false);
  const [checking, setChecking] = useState(false);
  const [tick, setTick] = useState(0);
  const generation = useRef(0),
    failures = useRef(0);
  const refresh = useCallback(() => setTick((t) => t + 1), []);
  const retry = useCallback(() => {
    failures.current = 0;
    refresh();
  }, [refresh]);
  useEffect(() => {
    const current = ++generation.current,
      controller = new AbortController();
    setChecking(true);
    api('/app-state', 'GET', undefined, controller.signal)
      .then((value) => {
        if (controller.signal.aborted || current !== generation.current) return;
        retainHomeDraft(value.authenticated ? value.session_id : undefined);
        setState(value);
        setCSRF(value.csrf_token || '');
        setOffline(false);
        failures.current = 0;
      })
      .catch(() => {
        if (!controller.signal.aborted && current === generation.current) {
          failures.current++;
          setOffline(true);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted && current === generation.current)
          setChecking(false);
      });
    return () => controller.abort();
  }, [tick]);
  useEffect(() => {
    if (!offline || checking) return;
    const timer = window.setTimeout(
      refresh,
      Math.min(30000, 1000 * 2 ** Math.min(failures.current, 5)),
    );
    return () => clearTimeout(timer);
  }, [offline, checking, refresh]);
  useEffect(() => {
    window.addEventListener('online', retry);
    window.addEventListener('offline', refresh);
    return () => {
      window.removeEventListener('online', retry);
      window.removeEventListener('offline', refresh);
    };
  }, [retry, refresh]);
  const signedOut = useCallback(() => {
    ++generation.current;
    retainHomeDraft();
    setCSRF('');
    setState(null);
    setOffline(false);
    refresh();
  }, [refresh]);
  return { state, offline, checking, tick, refresh, retry, signedOut };
}
