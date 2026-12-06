import { Compass, MessageCircle, UserRound } from 'lucide-react';
import { LayoutGroup, motion, useReducedMotion } from 'motion/react';
import { NavLink } from 'react-router-dom';
import { LiquidGlass } from './LiquidGlass';
import { springs } from './motion';
import { routes } from '../navigation/routes';
import styles from './primitives.module.css';

const tabs = [
  { label: '发现', to: routes.discover, Icon: Compass },
  { label: '进行中', to: routes.active, Icon: MessageCircle },
  { label: '我的', to: routes.me, Icon: UserRound },
];
export function FloatingTabBar({ hasActiveRooms = false }: { hasActiveRooms?: boolean }) {
  const reduce = useReducedMotion();
  return <nav className={styles.tabPosition} aria-label="主导航"><LiquidGlass className={styles.tabs}>
    <LayoutGroup id="main-tabs">{tabs.map(({ label, to, Icon }) => <NavLink key={to} to={to} className={styles.tab}>
      {({ isActive }) => <>
        {isActive && <motion.span className={styles.tabBubble} layoutId="selected-tab" transition={reduce ? { duration: 0 } : springs.selection} />}
        <span className={styles.tabContent}><span className={styles.tabIcon}><Icon size={21} />{to === routes.active && hasActiveRooms && <span className={styles.statusDot} aria-label="有进行中的小队" />}</span><span>{label}</span></span>
      </>}
    </NavLink>)}</LayoutGroup>
  </LiquidGlass></nav>;
}
