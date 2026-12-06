import { useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { AnimatePresence, motion, useDragControls, useReducedMotion } from 'motion/react';
import { X } from 'lucide-react';
import { springs } from './motion';
import { useSheetDepth } from './SheetDepthProvider';
import styles from './primitives.module.css';

export interface BottomSheetProps { open: boolean; onClose: () => void; title: string; description?: string; children: ReactNode; fixedTop?: ReactNode; size?: 'half' | 'tall' }
export function BottomSheet({ open, onClose, title, description, children, fixedTop, size = 'half' }: BottomSheetProps) {
  const reduce = useReducedMotion();
  const controls = useDragControls();
  const id = useId();
  const { register } = useSheetDepth();
  const [portal, setPortal] = useState<HTMLElement | null>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  useEffect(() => { setPortal(document.getElementById('overlay-root')); }, []);
  useEffect(() => { if (open) return register(id); }, [open, id, register]);
  return <Dialog.Root open={open} onOpenChange={next => { if (!next) onClose(); }}>
    <AnimatePresence>{open && portal && <Dialog.Portal container={portal} forceMount>
      <Dialog.Overlay asChild forceMount><motion.div className={styles.sheetBackdrop} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduce ? 0 : .2 }} /></Dialog.Overlay>
      <Dialog.Content asChild forceMount aria-describedby={description ? `${id}-description` : undefined}
        onOpenAutoFocus={() => { previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null; }}
        onCloseAutoFocus={event => {
          event.preventDefault();
          const topSheet = Array.from(portal.querySelectorAll('[role="dialog"][data-state="open"]')).at(-1);
          // A nested badge sheet returns focus to its trigger in the still-open profile.
          if (!topSheet || (previousFocus.current && topSheet.contains(previousFocus.current))) previousFocus.current?.focus({ preventScroll: true });
        }}>
        <motion.section className={styles.sheet} data-size={size}
          initial={{ y: reduce ? 0 : '100%' }} animate={{ y: 0 }} exit={{ y: reduce ? 0 : '100%', opacity: reduce ? 0 : 1 }}
          transition={reduce ? { duration: 0 } : springs.sheet}
          drag="y" dragControls={controls} dragListener={false} dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: .65 }} dragMomentum={false}
          onDragEnd={(_, info) => { if (info.offset.y > 110 || (info.offset.y > 24 && info.velocity.y > 650)) onClose(); }}>
          <div className={styles.sheetHandleArea} onPointerDown={event => controls.start(event)} aria-hidden="true"><span className={styles.sheetHandle} /></div>
          <div className={styles.sheetHeading}>
            <div><Dialog.Title asChild><h2>{title}</h2></Dialog.Title>{description && <Dialog.Description id={`${id}-description`} className="meta">{description}</Dialog.Description>}</div>
            <Dialog.Close className="icon-button" aria-label="关闭抽屉"><X size={19} /></Dialog.Close>
          </div>
          {fixedTop && <div className={styles.sheetFixedTop}>{fixedTop}</div>}
          <div className={styles.sheetScroll}>{children}</div>
        </motion.section>
      </Dialog.Content>
    </Dialog.Portal>}</AnimatePresence>
  </Dialog.Root>;
}
