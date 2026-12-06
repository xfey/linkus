import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import type { ReactNode } from 'react';

const SheetDepthContext = createContext<{ depth: number; register: (id: string) => () => void } | null>(null);
export function SheetDepthProvider({ children }: { children: ReactNode }) {
  const [sheets, setSheets] = useState<Set<string>>(() => new Set());
  const register = useCallback((id: string) => {
    setSheets(v => new Set(v).add(id));
    return () => setSheets(v => { const next = new Set(v); next.delete(id); return next; });
  }, []);
  const value = useMemo(() => ({ depth: sheets.size, register }), [sheets, register]);
  return <SheetDepthContext.Provider value={value}>{children}</SheetDepthContext.Provider>;
}
export function useSheetDepth() {
  const value = useContext(SheetDepthContext);
  if (!value) throw new Error('BottomSheet requires SheetDepthProvider');
  return value;
}
