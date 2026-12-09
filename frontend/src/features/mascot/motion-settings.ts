import { useEffect, useState } from 'react';
export const MOTION_KEY = 'dropmyinfo:mascot-motion:v1';
const changed = 'dropmyinfo-mascot-motion-changed';
export function readMotionEnabled(): boolean {
  try {
    const value = JSON.parse(localStorage.getItem(MOTION_KEY) || 'null');
    return value?.version === 1 && typeof value.enabled === 'boolean'
      ? value.enabled
      : true;
  } catch {
    return true;
  }
}
export function writeMotionEnabled(enabled: boolean) {
  localStorage.setItem(MOTION_KEY, JSON.stringify({ version: 1, enabled }));
  window.dispatchEvent(new Event(changed));
}
export function useMotionEnabled() {
  const [enabled, setEnabled] = useState(readMotionEnabled);
  useEffect(() => {
    const update = () => setEnabled(readMotionEnabled());
    const storage = (event: StorageEvent) => {
      if (event.key === MOTION_KEY || event.key === null) update();
    };
    window.addEventListener(changed, update);
    window.addEventListener('storage', storage);
    return () => {
      window.removeEventListener(changed, update);
      window.removeEventListener('storage', storage);
    };
  }, []);
  return enabled;
}
