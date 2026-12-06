import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import type { ReactNode } from 'react';

export type OverlayIntent =
  | { kind: 'createTask' }
  | { kind: 'squad'; taskId: string }
  | { kind: 'footprints'; taskId: string }
  | { kind: 'user'; userId: string };
interface OverlayContextValue {
  active: OverlayIntent | null;
  openCreateTask: () => void;
  openSquad: (taskId: string) => void;
  openFootprints: (taskId: string) => void;
  openUser: (userId: string) => void;
  close: () => void;
  closeAll: () => void;
}
const OverlayContext = createContext<OverlayContextValue | null>(null);
export function OverlayProvider({ children }: { children: ReactNode }) {
  const [stack, setStack] = useState<OverlayIntent[]>([]);
  const push = useCallback((intent: OverlayIntent) => setStack(v => [...v, intent]), []);
  const value = useMemo<OverlayContextValue>(() => ({
    active: stack.at(-1) ?? null,
    openCreateTask: () => push({ kind: 'createTask' }),
    openSquad: taskId => push({ kind: 'squad', taskId }),
    openFootprints: taskId => push({ kind: 'footprints', taskId }),
    openUser: userId => push({ kind: 'user', userId }),
    close: () => setStack(v => v.slice(0, -1)),
    closeAll: () => setStack([]),
  }), [stack, push]);
  return <OverlayContext.Provider value={value}>{children}</OverlayContext.Provider>;
}
export function useOverlays(): OverlayContextValue {
  const value = useContext(OverlayContext);
  if (!value) throw new Error('useOverlays must be used inside OverlayProvider');
  return value;
}
