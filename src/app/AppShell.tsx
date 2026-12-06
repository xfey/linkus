import { useEffect, useLayoutEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { motion, useReducedMotion } from 'motion/react';
import { useQuery } from '@tanstack/react-query';
import { FloatingTabBar, springs, useSheetDepth } from '../shared/ui';
import { useSession } from '../shared/session/SessionProvider';
import { api } from '../shared/api/client';
import { queryKeys } from '../shared/api/query';
import { useViewportHeight } from '../shared/utils/useViewportHeight';
import styles from './shell.module.css';

export function AppShell({ children, overlays }: { children: ReactNode; overlays: ReactNode }) {
  const { pathname } = useLocation();
  const { user, status, isChangingIdentity } = useSession();
  const { depth } = useSheetDepth();
  const reduce = useReducedMotion();
  const viewportHeight = useViewportHeight();
  const scroller = useRef<HTMLElement>(null);
  const showTabs = ['/discover', '/active', '/me', '/__ui'].includes(pathname);
  const rooms = useQuery({
    queryKey: queryKeys.myRooms(user?.id ?? null),
    queryFn: ({ signal }) => api.rooms.mine({ signal }),
    enabled: status === 'ready' && !isChangingIdentity,
    refetchInterval: status === 'ready' ? 20_000 : false,
  });
  // Reset before page effects restore their own position (e.g. the latest chat
  // card when returning from check-in with an already populated feed cache).
  useLayoutEffect(() => { scroller.current?.scrollTo({ top: 0 }); }, [pathname]);
  useEffect(() => {
    const viewport = window.visualViewport;
    let previousHeight = viewport?.height ?? window.innerHeight;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const isInput = (element: EventTarget | null) => element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement;
    const focusOut = (event: FocusEvent) => {
      if (!isInput(event.target)) return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (!isInput(document.activeElement)) window.scrollTo(0, 0);
      }, 60);
    };
    const resize = () => {
      if (!viewport) return;
      const restored = viewport.height > previousHeight && viewport.height >= window.innerHeight - 1;
      if (viewport.scale === 1 && restored) window.scrollTo(0, 0);
      previousHeight = viewport.height;
    };
    document.addEventListener('focusout', focusOut);
    viewport?.addEventListener('resize', resize);
    return () => { clearTimeout(timer); document.removeEventListener('focusout', focusOut); viewport?.removeEventListener('resize', resize); };
  }, []);
  return <div className={styles.stage} style={{ height: viewportHeight }}><div className={styles.viewport} data-testid="app-viewport">
    <motion.div className={styles.scene} data-testid="app-scene"
      animate={{ scale: depth > 0 && !reduce ? .96 : 1, borderRadius: depth > 0 ? 28 : 0, y: depth > 0 && !reduce ? -6 : 0 }}
      transition={reduce ? { duration: 0 } : springs.sheet}>
      <main ref={scroller} className={styles.scroller} data-tabs={showTabs} aria-busy={isChangingIdentity}>
        {children}
      </main>
      {showTabs && <FloatingTabBar hasActiveRooms={Boolean(rooms.data?.items.length)} />}
    </motion.div>
    <div id="overlay-root" className={styles.overlayRoot} />
    {overlays}
  </div></div>;
}
