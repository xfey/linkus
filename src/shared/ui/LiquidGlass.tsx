import type { HTMLAttributes } from 'react';
import { cx } from './cx';
import styles from './primitives.module.css';

export interface LiquidGlassProps extends HTMLAttributes<HTMLDivElement> {
  shape?: 'pill' | 'card';
  /** Small floating controls can use compact glass; content cards must be opaque. */
  density?: 'regular' | 'light';
}
export function LiquidGlass({ shape = 'pill', density = 'regular', className, children, ...props }: LiquidGlassProps) {
  return <div {...props} className={cx(styles.glass, shape === 'card' && styles.glassCard, density === 'light' && styles.glassLight, className)}>{children}</div>;
}
