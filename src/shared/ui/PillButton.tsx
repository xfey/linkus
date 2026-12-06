import { motion, useReducedMotion } from 'motion/react';
import type { ReactNode } from 'react';
import type { HTMLMotionProps } from 'motion/react';
import { springs } from './motion';
import { cx } from './cx';
import styles from './primitives.module.css';

export interface PillButtonProps extends Omit<HTMLMotionProps<'button'>, 'children'> { children?: ReactNode; variant?: 'primary' | 'tinted' | 'secondary' | 'quiet'; size?: 'small' | 'regular'; busy?: boolean }
export function PillButton({ variant = 'primary', size = 'regular', busy = false, disabled, className, children, ...props }: PillButtonProps) {
  const reduce = useReducedMotion();
  return <motion.button type="button" {...props} disabled={disabled || busy} aria-busy={busy || undefined}
    className={cx(styles.pill, styles[variant], size === 'small' && styles.pillSmall, className)}
    whileTap={disabled || busy || reduce ? undefined : { scale: .97 }} transition={springs.press}>
    {busy && <span className={styles.spinner} aria-hidden="true" />}{children}
  </motion.button>;
}
