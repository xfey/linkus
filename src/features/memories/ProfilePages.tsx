import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Settings2 } from 'lucide-react';
import type { BadgeProgressDTO } from '../../../shared/contracts';
import { useSession } from '../../shared/session/SessionProvider';
import { useOverlays } from '../../shared/navigation/OverlayProvider';
import { routes } from '../../shared/navigation/routes';
import { Avatar, BadgeHoneycomb, UserProfileSheet } from '../../shared/ui';
import { joinedDays, useCatalog, useProfile } from './data';
import { InterestTags, LoadingNote, RequestError, TicketWall } from './components';
import styles from './memories.module.css';

function ProfileBadges({ badges, obtainedOnly = false }: { badges?: BadgeProgressDTO[]; obtainedOnly?: boolean }) {
  if (!badges?.length) return null;
  const obtained = badges.filter(badge => badge.tier > 0);
  return <section className={styles.wall} aria-label="徽章">
    <div className={styles.wallHeading}><h2>徽章</h2><span className={styles.count} aria-label={`已获得 ${obtained.length} / ${badges.length} 枚徽章`}>{obtained.length}/{badges.length}</span></div>
    <BadgeHoneycomb badges={obtainedOnly ? obtained : badges} />
  </section>;
}

export function MyProfilePage() {
  const { user, error, refresh } = useSession();
  const catalog = useCatalog();
  const profile = useProfile(user?.id ?? '');
  if (!user) return <RequestError error={error} retry={() => { void refresh(); }} />;
  return <section className={`page ${styles.profilePage}`} aria-label="我的档案">
    <header className={styles.profileHeading}>
      <Avatar key={user.avatar} user={user} size={72} />
      <div className={styles.profileIdentity}><h1>{user.nickname}</h1><span className={styles.joined}>加入第 {profile.data?.joinedDays ?? joinedDays(user.joinedAt)} 天</span></div>
      <Link to={routes.settings} className={`icon-button ${styles.roundButton}`} aria-label="设置"><Settings2 size={20} /></Link>
    </header>
    <InterestTags ids={user.interestTags} catalog={catalog.data} />
    {catalog.isError && <RequestError error={catalog.error} retry={() => { void catalog.refetch(); }} />}
    {profile.isError && <RequestError error={profile.error} retry={() => { void profile.refetch(); }} />}
    <ProfileBadges key={user.id} badges={profile.data?.badges} />
    <TicketWall userId={user.id} source="mine" count={profile.data?.ticketCount} />
  </section>;
}

export function ProfileOverlays() {
  const { active } = useOverlays();
  const requestedId = active?.kind === 'user' ? active.userId : null;
  const [lastId, setLastId] = useState('');
  useEffect(() => { if (requestedId) setLastId(requestedId); }, [requestedId]);
  // Keep the shared sheet mounted for its exit motion and focus restoration.
  const userId = requestedId ?? lastId;
  return <UserPreview key={userId} userId={userId} open={requestedId !== null} />;
}

function UserPreview({ userId, open }: { userId: string; open: boolean }) {
  const { close, closeAll } = useOverlays();
  const profile = useProfile(userId, open);
  const catalog = useCatalog(open);
  return <UserProfileSheet open={open} onClose={close} profile={profile.data ?? null}
    tags={profile.data && <InterestTags ids={profile.data.user.interestTags} catalog={catalog.data} />}>
    {!profile.data && (profile.isError ? <RequestError error={profile.error} retry={() => { void profile.refetch(); }} /> : <LoadingNote>正在翻开档案…</LoadingNote>)}
    {catalog.isError && <RequestError error={catalog.error} retry={() => { void catalog.refetch(); }} />}
    <ProfileBadges badges={profile.data?.badges} obtainedOnly />
    <TicketWall userId={userId} source="profile" title="收集的票根" count={profile.data?.ticketCount} onOpen={closeAll} />
  </UserProfileSheet>;
}
