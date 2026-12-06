import { lazy, Suspense } from 'react';
import type { ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { MotionConfig } from 'motion/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from '../shared/api/query';
import { SessionProvider, useSession } from '../shared/session/SessionProvider';
import { OverlayProvider } from '../shared/navigation/OverlayProvider';
import { EmptyState, PillButton, SheetDepthProvider } from '../shared/ui';
import { ApiError } from '../shared/api/client';
import { AppShell } from './AppShell';
import { DiscoverPage, DiscoveryOverlays, OnboardingPage } from '../features/discovery';
import { ActiveRoomsPage, ChatRoomPage, CheckInPage } from '../features/rooms';
import { MyProfilePage, ProfileOverlays, SettingsPage, SettlementPage, TimelinePage } from '../features/memories';

const UIGallery = import.meta.env.DEV ? lazy(() => import('../dev/UIGallery')) : null;
function SessionGate({ children }: { children: ReactNode }) {
  const { status, isChangingIdentity, error, refresh } = useSession();
  if (status === 'loading' || isChangingIdentity) return <div aria-label="正在准备" />;
  if (status === 'anonymous') return <Navigate to="/onboarding" replace />;
  if (status === 'unavailable' && !(error instanceof ApiError && error.code === 'NOT_IMPLEMENTED')) {
    return <EmptyState title="暂时连不上，稍后再试吧" action={<PillButton size="small" onClick={() => { void refresh(); }}>再试一次</PillButton>} />;
  }
  // Foundation API explicitly returns 501. Empty route slots remain inspectable.
  return children;
}
function Composition() {
  const { revision } = useSession();
  return <OverlayProvider key={revision}><SheetDepthProvider><AppShell overlays={<><DiscoveryOverlays /><ProfileOverlays /></>}>
    <Suspense fallback={null}><Routes>
      <Route path="/" element={<Navigate to="/discover" replace />} />
      <Route path="/onboarding" element={<OnboardingPage />} />
      <Route path="/discover" element={<SessionGate><DiscoverPage /></SessionGate>} />
      <Route path="/active" element={<SessionGate><ActiveRoomsPage /></SessionGate>} />
      <Route path="/rooms/:roomId" element={<SessionGate><ChatRoomPage /></SessionGate>} />
      <Route path="/rooms/:roomId/check-in" element={<SessionGate><CheckInPage /></SessionGate>} />
      <Route path="/tickets/:roomId/complete" element={<SessionGate><SettlementPage /></SessionGate>} />
      <Route path="/tickets/:roomId" element={<TimelinePage />} />
      <Route path="/me" element={<SessionGate><MyProfilePage /></SessionGate>} />
      <Route path="/me/settings" element={<SessionGate><SettingsPage /></SessionGate>} />
      {UIGallery && <Route path="/__ui" element={<UIGallery />} />}
      <Route path="*" element={<EmptyState title="这条小路还没走通" action={<a href="/discover">回到探索</a>} />} />
    </Routes></Suspense>
  </AppShell></SheetDepthProvider></OverlayProvider>;
}
export function App() {
  return <MotionConfig reducedMotion="user"><QueryClientProvider client={queryClient}><SessionProvider>
    <BrowserRouter><Composition /></BrowserRouter>
  </SessionProvider></QueryClientProvider></MotionConfig>;
}
