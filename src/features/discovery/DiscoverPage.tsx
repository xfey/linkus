import { useEffect, useId, useRef, useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Check, Plus, SlidersHorizontal, Users } from 'lucide-react';
import type { CatalogDTO, TaskFilters, TaskType } from '../../../shared/contracts';
import { api } from '../../shared/api/client';
import { queryKeys } from '../../shared/api/query';
import { useOverlays } from '../../shared/navigation/OverlayProvider';
import { useSession } from '../../shared/session/SessionProvider';
import { BrandMark, EmptyState, LiquidGlass, PillButton, springs } from '../../shared/ui';
import { InlineError, LoadingCards } from './components';
import { useCatalog, useRefreshSessionOnError } from './discovery-data';
import { TaskCard } from './TaskCard';
import styles from './discovery.module.css';

const taskTypes: { id: TaskType; label: string }[] = [
  { id: 'route', label: '路线' }, { id: 'landmark', label: '单地标' }, { id: 'anywhere', label: '不限地点' },
];
const durations: { id: NonNullable<TaskFilters['duration']>; label: string }[] = [
  { id: 'under45', label: '45 分钟内' }, { id: 'under60', label: '1 小时内' }, { id: 'over60', label: '1 小时以上' },
];
function toggle<T extends string>(values: T[] | undefined, value: T): T[] | undefined {
  const next = values?.includes(value) ? values.filter(item => item !== value) : [...(values ?? []), value].sort();
  return next.length ? next : undefined;
}

function FilterPanel({ filters, onChange, catalog, total, fetching }: {
  filters: TaskFilters; onChange: (filters: TaskFilters) => void; catalog?: CatalogDTO;
  total?: number; fetching: boolean;
}) {
  return <>
    <fieldset className={styles.filterGroup}><legend>玩法</legend><div className={styles.chips}>
      {taskTypes.map(type => <button key={type.id} type="button" className={styles.filterChip} aria-pressed={filters.types?.includes(type.id) ?? false}
        onClick={() => onChange({ ...filters, types: toggle(filters.types, type.id) })}>
        {type.label}
      </button>)}
    </div></fieldset>
    <fieldset className={styles.filterGroup}><legend>时长</legend><div className={styles.chips}>
      {durations.map(value => <button key={value.id} type="button" className={styles.filterChip} aria-pressed={filters.duration === value.id}
        onClick={() => onChange({ ...filters, duration: filters.duration === value.id ? undefined : value.id })}>{value.label}</button>)}
    </div></fieldset>
    <fieldset className={styles.filterGroup}><legend>组队</legend><div className={styles.chips}>
      <button type="button" className={styles.filterChip} aria-pressed={filters.recruitingOnly ?? false}
        onClick={() => onChange({ ...filters, recruitingOnly: filters.recruitingOnly ? undefined : true })}>
        {filters.recruitingOnly ? <Check size={14} aria-hidden="true" /> : <Users size={14} aria-hidden="true" />}组队中
      </button>
    </div></fieldset>
    {catalog && <fieldset className={styles.filterGroup}><legend>兴趣</legend><div className={styles.chips}>
      {catalog.interests.map(interest => <button key={interest.id} type="button" className={styles.filterChip} aria-pressed={filters.tags?.includes(interest.id) ?? false}
        onClick={() => onChange({ ...filters, tags: toggle(filters.tags, interest.id) })}>
        {interest.label}
      </button>)}
    </div></fieldset>}
    <div className={styles.filterFooter}>
      <span aria-live="polite">{fetching ? '筛选中…' : total === undefined ? '任务暂未载入' : `${total} 个任务`}</span>
      <PillButton variant="quiet" size="small" onClick={() => onChange({})}>清空筛选</PillButton>
    </div>
  </>;
}

export function DiscoverPage() {
  const { user, isChangingIdentity } = useSession();
  const catalog = useCatalog();
  const { openCreateTask } = useOverlays();
  const [filters, setFilters] = useState<TaskFilters>({});
  const [filterOpen, setFilterOpen] = useState(false);
  const anchor = useRef<HTMLDivElement>(null);
  const filterButton = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const reduce = useReducedMotion();
  const tasks = useInfiniteQuery({
    queryKey: [...queryKeys.tasks(user?.id ?? null, filters), 'pages'],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) => api.tasks.list({ ...filters, cursor: pageParam }, { signal }),
    getNextPageParam: page => page.nextCursor ?? undefined,
    enabled: !isChangingIdentity,
    refetchInterval: 20_000,
  });
  useRefreshSessionOnError(tasks.error);
  const firstPage = tasks.data?.pages[0];
  const items = [...new Map(tasks.data?.pages.flatMap(page => page.items).map(item => [item.task.id, item])).values()];
  const filterCount = (filters.types?.length ?? 0) + (filters.tags?.length ?? 0) + Number(Boolean(filters.duration)) + Number(Boolean(filters.recruitingOnly));

  useEffect(() => {
    if (!filterOpen) return;
    const outside = (event: PointerEvent) => { if (event.target instanceof Node && !anchor.current?.contains(event.target)) setFilterOpen(false); };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setFilterOpen(false); filterButton.current?.focus(); }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, [filterOpen]);

  return <section className="page">
    <div className={styles.filterAnchor} ref={anchor}>
      <header className={styles.header}>
        <div className={styles.heading}><BrandMark size={30} /><h1>碰头</h1><span className={styles.city}>上海</span></div>
        <div className={styles.headerActions}>
          <button type="button" className={`icon-button ${styles.headerButton}`} aria-label="发个新玩法" onClick={() => { setFilterOpen(false); openCreateTask(); }}><Plus size={22} strokeWidth={1.5} /></button>
          <button ref={filterButton} type="button" className={`${styles.headerButton} ${styles.filterButton}`} aria-expanded={filterOpen} aria-controls={panelId}
            aria-label={filterCount ? `筛选，已选${filterCount}项` : '筛选'} onClick={() => setFilterOpen(open => !open)}>
            <SlidersHorizontal size={17} aria-hidden="true" /><span>筛选</span>{filterCount > 0 && <span className={styles.filterCount}>{filterCount}</span>}
          </button>
        </div>
      </header>
      <AnimatePresence>{filterOpen && <motion.div id={panelId} className={styles.filterPosition} role="region" aria-label="任务筛选"
        initial={reduce ? false : { opacity: 0, y: -8, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: reduce ? 0 : -8 }}
        transition={reduce ? { duration: 0 } : springs.selection}>
        <LiquidGlass shape="card" className={styles.filterPanel}>
          <FilterPanel filters={filters} onChange={setFilters} catalog={catalog.data} total={firstPage?.total} fetching={tasks.isFetching} />
          {catalog.isError && <InlineError error={catalog.error} retry={() => { void catalog.refetch(); }} busy={catalog.isFetching} />}
        </LiquidGlass>
      </motion.div>}</AnimatePresence>
    </div>
    <div aria-busy={tasks.isFetching}>
      {tasks.isPending && <LoadingCards />}
      {tasks.isError && <InlineError error={tasks.error} retry={() => { void (tasks.isFetchNextPageError ? tasks.fetchNextPage() : tasks.refetch()); }} busy={tasks.isFetching} />}
      {tasks.isSuccess && items.length === 0 && <EmptyState title="暂时没筛到合适的任务" action={<PillButton size="small" onClick={() => setFilters({})}>清空筛选</PillButton>} />}
      <div className={styles.cardList}>{items.map((item, index) => <TaskCard key={item.task.id} item={item} eager={index === 0} />)}</div>
      {tasks.hasNextPage && !tasks.isFetchNextPageError && <div className={styles.loadMore}><PillButton variant="secondary" size="small" busy={tasks.isFetchingNextPage} onClick={() => { void tasks.fetchNextPage(); }}>再看看</PillButton></div>}
    </div>
  </section>;
}
