import { useState } from 'react';
import { ArrowUpRight, SlidersHorizontal, Wind } from 'lucide-react';
import { AvatarStack, BottomSheet, EmptyState, LiquidGlass, PillButton, TicketStubCard } from '../shared/ui';
import { useOverlays } from '../shared/navigation/OverlayProvider';
import { useSession } from '../shared/session/SessionProvider';
import type { TicketSummaryDTO, User } from '../../shared/contracts';
import river from './river.svg';
import styles from './gallery.module.css';

const users: User[] = [
  { id: 'sample-1', nickname: '阿满', avatar: '', interestTags: ['walk', 'books'], joinedAt: '2026-11-25T00:00:00Z' },
  { id: 'sample-2', nickname: '林夕', avatar: '', interestTags: ['photo', 'nature'], joinedAt: '2026-11-12T00:00:00Z' },
];
const ticket: TicketSummaryDTO = {
  roomId: 'material-study', task: { id: 'material-study', title: '沿着河边，慢慢走', type: 'route', tags: ['walk'], district: '虹口 · 苏州河', coverImage: river },
  heroImage: river, aiMemoryTitle: '把今天的风，收进口袋里', memorySource: 'local', memoryStatus: 'ready',
  completedAt: '2026-12-06T09:30:00Z', updatedAt: '2026-12-06T09:30:00Z',
  completedMembers: users.map(user => ({ user, completedAt: '2026-12-06T09:30:00Z' })),
};

/** Development-only material lab. Never included in the production route tree. */
export default function UIGallery() {
  const [sheet, setSheet] = useState(false);
  const { openUser, openSquad } = useOverlays();
  const session = useSession();
  return <section className="page">
    <header className={styles.header}><span className={styles.wordmark}>LinkUs<span> / </span>界面工坊</span><span className="meta">SHANGHAI</span></header>
    <h1 className={styles.title}>小事，也值得<br />好好发生。</h1>
    <p className={styles.intro}>温和的实体，轻盈的操作。</p>
    <div className={styles.materialScene}>
      <img src={river} alt="用于材质检查的河岸插画" />
      <LiquidGlass className={styles.sceneControl} density="light"><button className="icon-button" aria-label="打开材质抽屉" onClick={() => setSheet(true)}><SlidersHorizontal size={20} /></button></LiquidGlass>
      <LiquidGlass shape="card" className={styles.floatCard} density="light"><div><span className="meta">17:30 · 河边见</span><h2>留一点时间，吹吹风</h2></div><Wind size={23} /></LiquidGlass>
    </div>
    <div className={styles.sectionHeading}><h2>实体票根</h2><span className="meta">纸张 · 缺口 · 留白</span></div>
    <TicketStubCard ticket={ticket} onOpen={() => setSheet(true)} onUserClick={openUser} />
    <div className={styles.sectionHeading}><h2>轻轻一按</h2><AvatarStack users={users} /></div>
    <div className={styles.actions}><PillButton onClick={() => setSheet(true)}>打开半屏抽屉 <ArrowUpRight size={16} /></PillButton><PillButton variant="secondary" onClick={() => openSquad('material-study')}>组队入口</PillButton></div>
    <EmptyState title="还没有收集到票根" description="完成第一个任务就会出现在这里" />
    <div className={styles.sessionLab}>
      <p className="meta">会话验证 · 仅开发环境</p>
      <output data-testid="session-user">{session.user?.nickname ?? session.status}</output>
      <PillButton size="small" variant="secondary" disabled={session.isChangingIdentity} onClick={() => { void session.switchIdentity('demo-b').catch(() => undefined); }}>切换测试身份</PillButton>
    </div>
    <BottomSheet open={sheet} onClose={() => setSheet(false)} title="留白，刚刚好" description="公共原语预览">
      <div className={styles.sheetSample}><h3>同心圆角</h3><p className="meta">表面温和，边界清晰。</p><input aria-label="一句话" placeholder="顺手记一句" /></div>
      <div className={styles.sheetActions}><PillButton size="small">主要操作</PillButton><PillButton size="small" variant="secondary">轻操作</PillButton></div>
      <div className={styles.sheetSample}><p>不急着赶路，看看今天的上海。</p></div>
    </BottomSheet>
  </section>;
}
