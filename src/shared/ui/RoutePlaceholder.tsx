import styles from './placeholder.module.css';

/** Stage 0 route slot. Replaced by its owning Track; contains no business data. */
export function RoutePlaceholder({ title }: { title: string }) {
  return <section className="page" aria-label={title}>
    <header className="page-header"><h1>{title}</h1><span className={styles.city}>上海</span></header>
    <div aria-hidden="true" className={styles.placeholder}>
      <div className={styles.outline}><span /><span /><span /></div>
      <div className={styles.line} /><div className={styles.shortLine} />
    </div>
  </section>;
}
