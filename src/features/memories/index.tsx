import { RoutePlaceholder } from '../../shared/ui/RoutePlaceholder';
import { UserProfileSheet } from '../../shared/ui';
import { useOverlays } from '../../shared/navigation/OverlayProvider';

export function SettlementPage() { return <RoutePlaceholder title="收下一段好时光" />; }
export function TimelinePage() { return <RoutePlaceholder title="一起走过" />; }
export function MyProfilePage() { return <RoutePlaceholder title="我的票根" />; }
export function SettingsPage() { return <RoutePlaceholder title="设置" />; }
/** Track D owns loading user data and the ticket wall; B/C only call openUser(id). */
export function ProfileOverlays() {
  const { active, close } = useOverlays();
  return <UserProfileSheet open={active?.kind === 'user'} onClose={close} profile={null} />;
}
