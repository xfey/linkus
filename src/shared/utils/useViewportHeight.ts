import { useEffect, useState } from 'react';

/** iOS/WeChat keyboards resize visualViewport even when 100dvh stays unchanged. */
export function useViewportHeight() {
  const [height, setHeight] = useState<number>();
  useEffect(() => {
    const viewport = window.visualViewport;
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        // Preserve browser zoom instead of relaying out a magnified page.
        if (!viewport || viewport.scale === 1) setHeight(viewport?.height ?? window.innerHeight);
      });
    };
    update();
    viewport?.addEventListener('resize', update);
    window.addEventListener('resize', update);
    return () => { cancelAnimationFrame(frame); viewport?.removeEventListener('resize', update); window.removeEventListener('resize', update); };
  }, []);
  return height;
}
