import { useLayoutEffect, useRef } from "react";

/**
 * Shrinks `content` so it fits inside `box` without cropping: sets `--fit` on the box
 * (1 when it fits as is, smaller when it doesn't). CSS decides whether to use it.
 */
export function useFitScale<Box extends HTMLElement, Content extends HTMLElement>() {
  const box = useRef<Box>(null);
  const content = useRef<Content>(null);

  useLayoutEffect(() => {
    const b = box.current;
    const c = content.current;
    if (!b || !c) return;
    const fit = () => {
      const style = getComputedStyle(b);
      const room = b.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
      const need = c.offsetHeight;
      const scale = need > 0 && room > 0 ? Math.min(1, room / need) : 1;
      b.style.setProperty("--fit", scale.toFixed(3));
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(b);
    observer.observe(c);
    return () => observer.disconnect();
  }, []);

  return { box, content };
}
