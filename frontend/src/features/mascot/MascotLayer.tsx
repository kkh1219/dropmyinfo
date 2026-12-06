import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import './placement.css';
/** Lives with the home canvas; never covers another screen or search result. */
export default function MascotLayer({
  children,
  production = false,
}: {
  children: ReactNode;
  production?: boolean;
}) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  const layer = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const find = () => {
      const next = document.querySelector<HTMLElement>('.capture-canvas');
      setHost((p) => (p === next ? p : next));
    };
    const observer = new MutationObserver(find);
    observer.observe(document.getElementById('root')!, {
      childList: true,
      subtree: true,
    });
    find();
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!host || !layer.current) return;
    const footer = host.querySelector<HTMLElement>('.canvas-search-bar');
    const update = () => {
      const search = footer?.getBoundingClientRect().height || 96;
      const room = Math.max(
        0,
        host.getBoundingClientRect().height - search - 24,
      );
      layer.current?.style.setProperty('--mascot-search-height', search + 'px');
      layer.current?.style.setProperty('--mascot-room', room + 'px');
      if (layer.current) layer.current.dataset.compact = String(room < 96);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(host);
    if (footer) observer.observe(footer);
    return () => observer.disconnect();
  }, [host]);
  return host
    ? createPortal(
        <div
          className={
            'mascot-review-layer' + (production ? ' mascot-home-layer' : '')
          }
          ref={layer}
        >
          {children}
        </div>,
        host,
      )
    : null;
}
