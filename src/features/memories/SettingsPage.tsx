import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Check, ChevronLeft } from 'lucide-react';
import { LIMITS } from '../../../shared/contracts';
import type { InterestTag, User } from '../../../shared/contracts';
import { api } from '../../shared/api/client';
import { queryKeys } from '../../shared/api/query';
import { useSession } from '../../shared/session/SessionProvider';
import { routes } from '../../shared/navigation/routes';
import { Avatar, PillButton } from '../../shared/ui';
import { useCatalog } from './data';
import { LoadingNote, RequestError } from './components';
import styles from './memories.module.css';

export function SettingsPage() {
  const session = useSession();
  return <section className={`page ${styles.settingsPage}`} aria-label="设置">
    <header className={styles.settingsHeading}><Link to={routes.me} className="icon-button" aria-label="返回我的"><ChevronLeft size={22} /></Link><h1>设置</h1></header>
    {session.user ? <ProfileForm key={session.user.id} user={session.user} /> : <RequestError error={session.error} retry={() => { void session.refresh(); }} />}
  </section>;
}

function ProfileForm({ user }: { user: User }) {
  const session = useSession();
  const catalog = useCatalog();
  const navigate = useNavigate();
  const [nickname, setNickname] = useState(user.nickname);
  const [avatar, setAvatar] = useState(user.avatar);
  const [tags, setTags] = useState<InterestTag[]>(user.interestTags);
  const [pending, setPending] = useState<string | null>(null);
  const [validation, setValidation] = useState<string | null>(null);
  const busyRef = useRef(false);
  const busy = session.isChangingIdentity || pending !== null;
  const identities = useQuery({
    queryKey: [...queryKeys.scope(user.id), 'demo-identities'],
    queryFn: ({ signal }) => api.session.identities({ signal }),
    enabled: !session.isChangingIdentity,
  });
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busyRef.current) return;
    if (!nickname.trim() || nickname.trim().length > LIMITS.nicknameLength) { setValidation('昵称写 1–16 个字就好'); return; }
    if (tags.length < 2 || tags.length > 4) { setValidation('挑 2–4 个喜欢的节奏'); return; }
    busyRef.current = true;
    setPending('save');
    setValidation(null);
    try {
      await session.updateProfile({ nickname: nickname.trim(), avatar, interestTags: tags });
      navigate(routes.me, { replace: true });
    } catch { /* The shared session retains the error across SessionGate remounts. */ }
    finally { busyRef.current = false; setPending(null); }
  };
  const switchTo = async (userId: string) => {
    if (busyRef.current || userId === user.id) return;
    busyRef.current = true;
    setPending(userId);
    try {
      await session.switchIdentity(userId);
      navigate(routes.me, { replace: true });
    } catch { /* Render session.error in place, including after a failed switch. */ }
    finally { busyRef.current = false; setPending(null); }
  };
  return <>
    {session.error && <p role="alert" className={styles.formError}>{session.error.message}</p>}
    <form onSubmit={event => { void save(event); }} className={styles.profileForm}>
      <h2>个人资料</h2>
      <fieldset disabled={busy} className={styles.formGroup}><legend>头像</legend>
        <div className={styles.avatarChoices}>
          {catalog.data?.avatars.map(option => <button type="button" className={styles.avatarChoice} key={option.id} aria-label={option.label} aria-pressed={avatar === option.url} onClick={() => setAvatar(option.url)}><Avatar user={{ id: option.id, nickname: option.label, avatar: option.url }} size={52} />{avatar === option.url && <Check size={12} className={styles.avatarCheck} />}</button>)}
        </div>
        {catalog.isPending && <LoadingNote>正在准备头像与兴趣…</LoadingNote>}
      </fieldset>
      <label className={styles.nicknameLabel} htmlFor="profile-nickname">昵称<input id="profile-nickname" value={nickname} onChange={event => setNickname(event.target.value)} maxLength={LIMITS.nicknameLength} required autoComplete="nickname" disabled={busy} /></label>
      <fieldset disabled={busy} className={styles.formGroup}><legend>兴趣 <span className="meta">挑 2–4 个</span></legend>
        <div className={styles.interestChoices}>{catalog.data?.interests.map(interest => <PillButton key={interest.id} variant={tags.includes(interest.id) ? 'primary' : 'secondary'} size="small" aria-pressed={tags.includes(interest.id)} disabled={!tags.includes(interest.id) && tags.length >= 4} onClick={() => {
          setValidation(null);
          setTags(current => current.includes(interest.id) ? current.filter(id => id !== interest.id) : [...current, interest.id]);
        }}>{interest.label}</PillButton>)}</div>
      </fieldset>
      {catalog.isError && <RequestError error={catalog.error} retry={() => { void catalog.refetch(); }} />}
      {validation && <p role="alert" className={styles.formError}>{validation}</p>}
      <PillButton type="submit" busy={pending === 'save'} disabled={busy || !catalog.data} className={styles.saveButton}>保存资料</PillButton>
    </form>
    <section className={styles.identities} aria-label="切换体验身份">
      <div className={styles.identityHeading}><h2>切换体验身份</h2><span className="meta">Demo 调试</span></div>
      {!identities.data && (identities.isError ? <RequestError error={identities.error} retry={() => { void identities.refetch(); }} /> : <LoadingNote>正在准备体验身份…</LoadingNote>)}
      <div className={styles.identityList}>{identities.data?.items.map(identity => <button type="button" className={styles.identityOption} key={identity.id} disabled={busy || identity.id === user.id} aria-label={`切换为${identity.nickname}`} aria-current={identity.id === user.id ? 'true' : undefined} aria-busy={pending === identity.id || undefined} onClick={() => { void switchTo(identity.id); }}>
        <Avatar key={identity.avatar} user={identity} size={36} /><span>{identity.nickname}</span>{identity.id === user.id && <span className={styles.currentIdentity}>当前</span>}
      </button>)}</div>
    </section>
  </>;
}
