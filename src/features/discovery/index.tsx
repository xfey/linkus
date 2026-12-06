import { RoutePlaceholder } from '../../shared/ui/RoutePlaceholder';
import { BottomSheet } from '../../shared/ui';
import { useOverlays } from '../../shared/navigation/OverlayProvider';

export function OnboardingPage() { return <RoutePlaceholder title="最近想怎么逛上海？" />; }
export function DiscoverPage() { return <RoutePlaceholder title="探索" />; }
/** Track B owns the two complete sheet contents. Keep this public export stable. */
export function DiscoveryOverlays() {
  const { active, close } = useOverlays();
  const open = active?.kind === 'squad' || active?.kind === 'footprints';
  return <BottomSheet open={open} onClose={close} title={active?.kind === 'footprints' ? '任务足迹' : '一起做件小事'}><div /></BottomSheet>;
}
