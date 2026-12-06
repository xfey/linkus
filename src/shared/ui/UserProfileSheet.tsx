import type { ReactNode } from 'react';
import type { UserProfileDTO } from '../../../shared/contracts';
import { BottomSheet } from './BottomSheet';
import { Avatar } from './AvatarStack';
import styles from './primitives.module.css';

/** Presentation only. Track D supplies profile data, tag labels and the ticket wall. */
export function UserProfileSheet({ open, onClose, profile, tags, children }: {
  open: boolean; onClose: () => void; profile: UserProfileDTO | null; tags?: ReactNode; children?: ReactNode;
}) {
  return <BottomSheet open={open} onClose={onClose} title={profile?.user.nickname ?? '朋友的票根'} size="tall">
    {profile && <div className={styles.profileHeader}>
      <Avatar user={profile.user} size={64} />
      <div><p className={styles.joined}>加入第 {profile.joinedDays} 天</p>{tags && <div className={styles.profileTags}>{tags}</div>}</div>
    </div>}
    {children}
  </BottomSheet>;
}
