import { useState } from 'react';
import type { User } from '../../../shared/contracts';
import { cx } from './cx';
import styles from './primitives.module.css';

export type AvatarUser = Pick<User, 'id' | 'nickname' | 'avatar'>;
export function Avatar({ user, size = 32 }: { user: AvatarUser; size?: number }) {
  const [failed, setFailed] = useState(false);
  return <span className={styles.avatar} style={{ width: size, height: size }}>
    {user.avatar && !failed ? <img src={user.avatar} alt="" loading="lazy" onError={() => setFailed(true)} /> : <span aria-hidden="true">{user.nickname.slice(0, 1)}</span>}
  </span>;
}
export function AvatarStack({ users, max = 4, size = 28, onUserClick, className }: {
  users: readonly AvatarUser[]; max?: number; size?: number; onUserClick?: (userId: string) => void; className?: string;
}) {
  const visible = users.slice(0, max);
  return <div className={cx(styles.avatarStack, onUserClick && styles.avatarInteractive, className)} aria-label={`${users.length} 位同行朋友`}>
    {visible.map(user => onUserClick
      ? <button type="button" key={user.id} className={styles.avatarButton} onClick={() => onUserClick(user.id)} aria-label={`查看${user.nickname}的档案`}><Avatar user={user} size={size} /></button>
      : <span key={user.id} title={user.nickname}><Avatar user={user} size={size} /></span>)}
    {users.length > max && <span className={styles.avatarMore}>+{users.length - max}</span>}
  </div>;
}
