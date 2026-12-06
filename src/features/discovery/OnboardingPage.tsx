import { useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { motion, useReducedMotion } from 'motion/react';
import { Check } from 'lucide-react';
import type { FormEvent } from 'react';
import type { InterestTag } from '../../../shared/contracts';
import { LIMITS } from '../../../shared/contracts';
import { useSession } from '../../shared/session/SessionProvider';
import { routes } from '../../shared/navigation/routes';
import { Avatar, LiquidGlass, PillButton, springs } from '../../shared/ui';
import { InlineError, interestIcons } from './components';
import { useCatalog } from './discovery-data';
import styles from './onboarding.module.css';

export function OnboardingPage() {
  const catalog = useCatalog();
  const session = useSession();
  const navigate = useNavigate();
  const reduce = useReducedMotion();
  const [tags, setTags] = useState<InterestTag[]>([]);
  const [avatar, setAvatar] = useState('');
  const [nickname, setNickname] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [submitting, setSubmitting] = useState(false);
  const locked = useRef(false);
  const selectedAvatar = avatar || catalog.data?.avatars[0]?.url || '';
  const busy = submitting || session.isChangingIdentity;
  const valid = tags.length >= 2 && tags.length <= 4 && nickname.trim().length > 0 && Boolean(selectedAvatar);

  if (session.status === 'ready' && !busy) return <Navigate to={routes.discover} replace />;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!valid || locked.current || busy) return;
    locked.current = true;
    setSubmitting(true);
    setError(null);
    try {
      await session.onboard({ nickname: nickname.trim(), avatar: selectedAvatar, interestTags: tags });
      navigate(routes.discover, { replace: true });
    } catch (failure) {
      if (!(failure instanceof DOMException && failure.name === 'AbortError')) setError(failure);
    } finally {
      locked.current = false;
      setSubmitting(false);
    }
  }

  return <section className={styles.page}>
    <header className={styles.heading}>
      <h1>最近想怎么逛上海？</h1>
      <p aria-live="polite">挑 2~4 个喜欢的节奏 · 已选 {tags.length} 个</p>
    </header>
    {catalog.isPending && <div className={styles.interests} role="status" aria-label="正在载入兴趣">
      {Array.from({ length: 8 }, (_, index) => <div key={index} className={styles.placeholder} />)}
    </div>}
    {catalog.isError && <InlineError error={catalog.error} retry={() => { void catalog.refetch(); }} busy={catalog.isFetching} />}
    {catalog.data && <div className={styles.interests} role="group" aria-label="兴趣标签">
      {catalog.data.interests.map(interest => {
        const selected = tags.includes(interest.id);
        const Icon = interestIcons[interest.icon];
        return <motion.button key={interest.id} type="button" className={styles.interest}
          aria-label={interest.label} aria-pressed={selected} disabled={busy || (!selected && tags.length === 4)}
          whileTap={reduce ? undefined : { scale: .97 }} transition={springs.selection}
          animate={{ backgroundColor: selected ? 'var(--color-ink)' : 'var(--color-surface)', color: selected ? 'var(--color-surface)' : 'var(--color-ink)' }}
          onClick={() => setTags(current => selected ? current.filter(id => id !== interest.id) : [...current, interest.id])}>
          <span className={styles.interestIcon}><Icon size={21} aria-hidden="true" /></span>
          {selected && <motion.span className={styles.check} initial={reduce ? false : { scale: .5 }} animate={{ scale: 1 }} transition={springs.selection}><Check size={10} aria-hidden="true" /></motion.span>}
          <span className={styles.interestWords}><strong>{interest.label}</strong><span>{interest.subtitle}</span></span>
        </motion.button>;
      })}
    </div>}
    {catalog.data && <form className={styles.identityPosition} onSubmit={event => { void submit(event); }}>
      <LiquidGlass shape="card" className={styles.identity}>
        <div className={styles.avatarRow} role="group" aria-label="选择头像">
          <div className={styles.avatarChoices}>
            {catalog.data.avatars.map(option => <button key={option.id} type="button" className={styles.avatarChoice}
              aria-label={`选择${option.label}头像`} aria-pressed={selectedAvatar === option.url} disabled={busy} onClick={() => setAvatar(option.url)}>
              <Avatar user={{ id: option.id, nickname: option.label, avatar: option.url }} size={36} />
            </button>)}
          </div>
          <span className={styles.avatarHint}>选个头像</span>
        </div>
        <div className={styles.identityRow}>
          <label className={styles.nickname}><span className="sr-only">昵称</span>
            <input name="nickname" autoComplete="nickname" placeholder="怎么称呼你" maxLength={LIMITS.nicknameLength} required
              value={nickname} disabled={busy} onChange={event => setNickname(event.target.value)} />
          </label>
          <PillButton type="submit" className={styles.submit} disabled={!valid || session.status === 'loading'} busy={busy}>逛逛上海</PillButton>
        </div>
        {error !== null && <InlineError error={error} />}
      </LiquidGlass>
    </form>}
  </section>;
}
