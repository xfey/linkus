import { Link } from 'react-router-dom';
import { ChevronLeft, MessageCircle } from 'lucide-react';
import { EmptyState, PillButton } from '../../shared/ui';
import { routes } from '../../shared/navigation/routes';
import { formatStartTime } from '../../shared/utils/format';
import { errorMessage } from './room-data';
import styles from './rooms.module.css';

export const typeLabels = { route: '路线', landmark: '单地标', anywhere: '不限地点' } as const;
export const clockTime = (iso: string) => new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso));
export function startLabel(iso: string) {
  const day = (date: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
  return day(new Date(iso)) === day(new Date()) ? `${clockTime(iso)} 开始` : `${formatStartTime(iso)} 开始`;
}
export function RoomLoading() {
  return <div className={styles.loading} role="status">正在找小队…<span className={styles.loadingLine} /></div>;
}
export function RoomError({ error, retry }: { error: unknown; retry: () => void }) {
  return <section className="page"><Link className={styles.backLink} to={routes.active}><ChevronLeft size={20} />进行中</Link>
    <EmptyState title={errorMessage(error)} icon={<MessageCircle size={26} />} action={<PillButton size="small" onClick={retry}>再试一次</PillButton>} />
  </section>;
}
export function InlineError({ children }: { children: string | null }) {
  return children ? <p role="alert" className={styles.inlineError}>{children}</p> : null;
}
