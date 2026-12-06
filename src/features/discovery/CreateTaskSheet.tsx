import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { CalendarDays, ChevronDown, ImagePlus, X } from 'lucide-react';
import { createTaskSchema, LIMITS } from '../../../shared/contracts';
import type { CreateTaskRequest, InterestTag, TaskType } from '../../../shared/contracts';
import { api, ApiError, mutationKey } from '../../shared/api/client';
import { queryKeys } from '../../shared/api/query';
import { useOverlays } from '../../shared/navigation/OverlayProvider';
import { routes } from '../../shared/navigation/routes';
import { useSession } from '../../shared/session/SessionProvider';
import { BottomSheet, PillButton } from '../../shared/ui';
import { newPin, ShanghaiPinPicker } from '../../shared/ui/ShanghaiPinPicker';
import type { PinStep } from '../../shared/ui/ShanghaiPinPicker';
import { formatStartTime, shanghaiInputToISO } from '../../shared/utils/format';
import { errorText, nextShanghaiStart, useCatalog } from './discovery-data';
import { InlineError } from './components';
import sheet from './sheets.module.css';
import styles from './create-task.module.css';

const shapes: { type: TaskType; label: string }[] = [{ type: 'landmark', label: '单地标' }, { type: 'route', label: '路线' }, { type: 'anywhere', label: '不限地点' }];
export function CreateTaskSheet({ open }: { open: boolean }) {
  const session = useSession();
  const scope = session.user?.id ?? null;
  const { close, closeAll } = useOverlays();
  const navigate = useNavigate();
  const cache = useQueryClient();
  const catalog = useCatalog();
  const reduce = useReducedMotion();
  const [type, setType] = useState<TaskType>('landmark');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [tags, setTags] = useState<InterestTag[]>([]);
  const [pins, setPins] = useState<Record<'landmark' | 'route', PinStep[]>>(() => ({
    landmark: [newPin({ lng: 121.435, lat: 31.211 })],
    route: [newPin({ lng: 121.447, lat: 31.231 }), newPin({ lng: 121.480, lat: 31.247 })],
  }));
  const [startTime, setStartTime] = useState(nextShanghaiStart);
  const [capacity, setCapacity] = useState(4);
  const [cover, setCover] = useState<string>();
  const [uploading, setUploading] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const fileInput = useRef<HTMLInputElement>(null);
  const write = useRef<AbortController | null>(null);
  const upload = useRef<AbortController | null>(null);
  const attempt = useRef<{ payload: string; key: string } | null>(null);
  const alive = useRef(true);
  const identity = useRef({ scope, revision: session.revision, changing: session.isChangingIdentity });
  identity.current = { scope, revision: session.revision, changing: session.isChangingIdentity };
  const busy = pending || session.isChangingIdentity;
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; write.current?.abort(); upload.current?.abort(); };
  }, []);
  async function chooseCover(file: File) {
    if (busy) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { setError('选一张 JPG、PNG 或 WebP 封面吧'); return; }
    if (file.size > LIMITS.imageBytes) { setError('封面要小于 10 MB'); return; }
    upload.current?.abort();
    const controller = new AbortController(); upload.current = controller;
    const started = identity.current;
    setUploading(true); setError(undefined);
    try {
      const image = await api.images.upload(file, { signal: controller.signal });
      if (alive.current && !controller.signal.aborted && started.scope === identity.current.scope && started.revision === identity.current.revision && !identity.current.changing) setCover(image.url);
    } catch (failure) {
      if (alive.current && !controller.signal.aborted) {
        setError(errorText(failure));
        if (failure instanceof ApiError && failure.status === 401) void session.refresh();
      }
    } finally {
      if (upload.current === controller) { upload.current = null; if (alive.current) setUploading(false); }
    }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || uploading || write.current || upload.current) return;
    if (!scope) { closeAll(); navigate(routes.onboarding); return; }
    let iso: string;
    try {
      iso = shanghaiInputToISO(startTime);
      if (Date.parse(iso) < Date.now()) throw new Error();
    } catch { setError('选个还没到的开始时间吧'); return; }
    const input: CreateTaskRequest = { title, description, type, tags, district: null, coverImage: cover,
      steps: type === 'anywhere' ? [] : pins[type].map(({ name, coordinate }) => ({ name, coordinate })), startTime: iso, capacity };
    const parsed = createTaskSchema.safeParse(input);
    if (!parsed.success) { setError(parsed.error.issues[0]?.message); return; }
    const payload = JSON.stringify(parsed.data);
    if (attempt.current?.payload !== payload) attempt.current = { payload, key: mutationKey() };
    const controller = new AbortController(); write.current = controller;
    const started = identity.current;
    const stillCurrent = () => alive.current && !controller.signal.aborted && identity.current.scope === started.scope && identity.current.revision === started.revision && !identity.current.changing;
    setPending(true); setError(undefined);
    try {
      const result = await api.tasks.create(parsed.data, { idempotencyKey: attempt.current.key, signal: controller.signal });
      if (!stillCurrent()) return;
      void cache.invalidateQueries({ queryKey: queryKeys.scope(started.scope) });
      closeAll(); navigate(routes.room(result.room.id));
    } catch (failure) {
      if (!stillCurrent()) return;
      setError(errorText(failure));
      if (failure instanceof ApiError && failure.status === 401) void session.refresh();
    } finally { if (write.current === controller) write.current = null; if (alive.current) setPending(false); }
  }
  return <BottomSheet open={open} onClose={() => { if (!pending) close(); }} title="发个新玩法" size="tall" fixedTop={<div className={styles.shapes} role="group" aria-label="任务形态">{shapes.map(shape => <button key={shape.type} type="button" aria-pressed={shape.type === type} disabled={busy} onClick={() => { setType(shape.type); setError(undefined); }}>{shape.label}</button>)}</div>}>
    <form className={styles.form} onSubmit={event => { void submit(event); }}>

      <div className={styles.basics}>
        <input aria-label="任务名" placeholder="给玩法起个名字" value={title} maxLength={24} required disabled={busy} onChange={event => setTitle(event.target.value)} />
        <textarea aria-label="玩法描述" placeholder="想一起做点什么？" value={description} maxLength={160} rows={2} required disabled={busy} onChange={event => setDescription(event.target.value)} />
        <div className={styles.coverRow}>
          {cover && <img src={cover} alt="玩法封面" />}
          <button type="button" className={styles.coverButton} disabled={busy || uploading} onClick={() => fileInput.current?.click()}><ImagePlus size={17} />{uploading ? '封面上传中…' : cover ? '换张封面' : '封面（选填）'}</button>
          {(cover || uploading) && <button type="button" className="icon-button" aria-label="清除封面" disabled={busy} onClick={() => { upload.current?.abort(); upload.current = null; setUploading(false); setCover(undefined); }}><X size={16} /></button>}
          <input className="sr-only" ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" aria-label="上传玩法封面" tabIndex={-1} onChange={event => { const file = event.target.files?.[0]; if (file) void chooseCover(file); event.target.value = ''; }} />
        </div>
        <fieldset className={styles.interests} disabled={busy}><legend>兴趣 <span>选 1–3 个</span></legend><div>{catalog.data?.interests.map(tag => <button key={tag.id} type="button" aria-pressed={tags.includes(tag.id)} disabled={!tags.includes(tag.id) && tags.length >= 3} onClick={() => setTags(current => current.includes(tag.id) ? current.filter(id => id !== tag.id) : [...current, tag.id])}>{tag.label}</button>)}</div></fieldset>
        {catalog.isError && <InlineError error={catalog.error} retry={() => { void catalog.refetch(); }} />}
      </div>
      <AnimatePresence mode="wait" initial={false}><motion.div key={type === 'anywhere' ? 'anywhere' : 'map'} initial={{ opacity: 0, height: reduce ? 'auto' : 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: reduce ? 'auto' : 0 }} transition={{ duration: reduce ? 0 : .2 }} className={styles.location}>
        {type === 'anywhere' ? <p className={styles.anywhere}>各地同时开始，无需选点</p> : <ShanghaiPinPicker route={type === 'route'} steps={pins[type]} onChange={next => setPins(current => ({ ...current, [type]: next }))} disabled={busy} />}
      </motion.div></AnimatePresence>
      <div className={styles.firstRoom}>
        <label className={sheet.timeField}><span className="sr-only">首场开始时间（上海时间）</span><span className={sheet.timeDisplay} aria-hidden="true"><CalendarDays size={14} /><span>{startTime ? formatStartTime(shanghaiInputToISO(startTime)) : '开始时间'}</span></span><input type="datetime-local" value={startTime} required disabled={busy} onChange={event => setStartTime(event.target.value)} /></label>
        <label className={sheet.capacityField}><span className="sr-only">人数上限</span><select value={capacity} disabled={busy} onChange={event => setCapacity(Number(event.target.value))}>{[2, 3, 4, 5, 6].map(n => <option key={n} value={n}>{n}人上限</option>)}</select><ChevronDown size={14} strokeWidth={1.5} aria-hidden="true" /></label>
      </div>
      {error && <p className={styles.error} role="alert">{error}</p>}
      <PillButton type="submit" busy={pending} disabled={busy || uploading || !catalog.data}>发布并开第一间房</PillButton>
    </form>
  </BottomSheet>;
}
