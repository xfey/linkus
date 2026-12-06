import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { motion, useReducedMotion } from 'motion/react';
import { Camera, Check, ChevronLeft, Globe2, X } from 'lucide-react';
import type { CheckInRequest, FeedDTO, RoomDetailDTO } from '../../../shared/contracts';
import { LIMITS } from '../../../shared/contracts';
import { api, ApiError, mutationKey } from '../../shared/api/client';
import { queryKeys } from '../../shared/api/query';
import { heroIds, routes } from '../../shared/navigation/routes';
import { useSession } from '../../shared/session/SessionProvider';
import { EmptyState, PillButton, springs } from '../../shared/ui';
import { errorMessage, mergeFeed, useRoom, useRoomAction } from './room-data';
import { InlineError, RoomError, RoomLoading, startLabel } from './room-ui';
import { ShanghaiMap } from './ShanghaiMap';
import styles from './rooms.module.css';

type Photo = { id: string; file: File; preview: string; url?: string; uploading: boolean; error?: string };
type Draft = { note: string; photos: Photo[] };
const emptyDraft: Draft = { note: '', photos: [] };

function CheckInForm({ detail }: { detail: RoomDetailDTO }) {
  const { task, room, permissions, myMembership } = detail;
  const { refresh } = useSession();
  const cache = useQueryClient();
  const navigate = useNavigate();
  const reduce = useReducedMotion();
  const action = useRoomAction(room.id);
  const completed = new Set(detail.myCheckIns.map(item => item.stepIndex));
  const [selected, setSelected] = useState(() => Math.max(0, task.steps.findIndex((_, i) => !completed.has(i))));
  const [drafts, setDrafts] = useState<Record<number, Draft>>({});
  const [validation, setValidation] = useState<string | null>(null);
  const [synced, setSynced] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const alive = useRef(true);
  const blobs = useRef(new Set<string>());
  const uploads = useRef(new Map<string, AbortController>());
  const draft = drafts[selected] ?? emptyDraft;
  const step = task.steps[selected];
  const isRoute = task.type === 'route';
  const hasContent = Boolean(draft.note.trim() || draft.photos.length);
  const hasPending = draft.photos.some(photo => photo.uploading || !photo.url);
  const readOnly = !permissions.canCheckIn || Boolean(myMembership?.completedAt) || room.status === 'closed';
  useEffect(() => {
    alive.current = true;
    const urls = blobs.current, controllers = uploads.current;
    return () => { alive.current = false; controllers.forEach(controller => controller.abort()); urls.forEach(url => URL.revokeObjectURL(url)); };
  }, []);
  const changeDraft = (index: number, update: (old: Draft) => Draft) => setDrafts(old => ({ ...old, [index]: update(old[index] ?? emptyDraft) }));
  const select = (index: number) => { if (!action.busy) { setSelected(index); setValidation(null); setSynced(false); action.clearError(); } };
  const upload = async (photo: Photo, index: number) => {
    const controller = new AbortController();
    uploads.current.set(photo.id, controller);
    changeDraft(index, old => ({ ...old, photos: old.photos.map(p => p.id === photo.id ? { ...p, uploading: true, error: undefined } : p) }));
    try {
      const image = await api.images.upload(photo.file, { signal: controller.signal, idempotencyKey: photo.id });
      if (alive.current && !controller.signal.aborted) changeDraft(index, old => ({ ...old, photos: old.photos.map(p => p.id === photo.id ? { ...p, uploading: false, url: image.url } : p) }));
    } catch (failure) {
      if (!alive.current || controller.signal.aborted) return;
      changeDraft(index, old => ({ ...old, photos: old.photos.map(p => p.id === photo.id ? { ...p, uploading: false, error: errorMessage(failure) } : p) }));
      if (failure instanceof ApiError && failure.status === 401) void refresh();
    } finally { uploads.current.delete(photo.id); }
  };
  const choosePhotos = (files: FileList | null) => {
    if (!files || readOnly || action.busy) return;
    const available = LIMITS.imagesPerCheckIn - draft.photos.length;
    const picked = Array.from(files);
    const valid: Photo[] = [];
    let warning: string | null = picked.length > available ? '一次最多放 4 张照片' : null;
    for (const file of picked.slice(0, available)) {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { warning = '选一张 JPG、PNG 或 WebP 照片吧'; continue; }
      if (file.size > LIMITS.imageBytes) { warning = '这张照片有点大，换一张 10 MB 以内的吧'; continue; }
      const preview = URL.createObjectURL(file);
      blobs.current.add(preview);
      valid.push({ id: mutationKey(), file, preview, uploading: true });
    }
    setValidation(warning);
    setSynced(false);
    changeDraft(selected, old => ({ ...old, photos: [...old.photos, ...valid] }));
    // At most four small uploads; sequential to keep memory use predictable.
    void (async () => { for (const photo of valid) { if (alive.current && blobs.current.has(photo.preview)) await upload(photo, selected); } })();
  };
  const removePhoto = (photo: Photo) => {
    uploads.current.get(photo.id)?.abort();
    URL.revokeObjectURL(photo.preview);
    blobs.current.delete(photo.preview);
    changeDraft(selected, old => ({ ...old, photos: old.photos.filter(p => p.id !== photo.id) }));
  };
  const clearDraft = () => {
    draft.photos.forEach(photo => { URL.revokeObjectURL(photo.preview); blobs.current.delete(photo.preview); });
    changeDraft(selected, () => emptyDraft);
  };
  const submit = (finish: boolean) => {
    setValidation(null);
    if (readOnly || action.busy) return;
    if (hasPending) { setValidation('等照片传好，或移除没传上的那张'); return; }
    if (!hasContent && (!finish || detail.myCheckIns.length === 0)) { setValidation('拍一张，或顺手记一句'); return; }
    // Each station keeps its own draft. Do not silently discard another station.
    if (finish && Object.entries(drafts).some(([index, other]) => Number(index) !== selected && (other.note.trim() || other.photos.length))) {
      setValidation('还有其他站的图文没同步，先回那一站保存吧'); return;
    }
    const checkIn: CheckInRequest = { stepIndex: task.type === 'anywhere' ? null : selected, images: draft.photos.flatMap(photo => photo.url ? [photo.url] : []), note: draft.note.trim() };
    if (finish) {
      const body = hasContent ? { checkIn } : {};
      void action.run('complete', body, options => api.rooms.complete(room.id, body, options), (result, identity) => {
        clearDraft();
        void cache.invalidateQueries({ queryKey: queryKeys.scope(identity) });
        cache.setQueryData(queryKeys.ticket(identity, room.id), result.ticket);
        navigate(routes.settlement(room.id), { replace: true });
      });
    } else {
      void action.run('checkin', checkIn, options => api.rooms.checkIn(room.id, checkIn, options), (result, identity) => {
        clearDraft();
        setSynced(true);
        cache.setQueryData<RoomDetailDTO>(queryKeys.room(identity, room.id), old => old ? { ...old, myCheckIns: [...old.myCheckIns.filter(item => item.id !== result.checkIn.id), result.checkIn] } : old);
        cache.setQueryData<FeedDTO>(queryKeys.feed(identity, room.id), old => old ? { ...old, items: mergeFeed(old.items, [result.feedItem]) } : old);
        void cache.invalidateQueries({ queryKey: queryKeys.room(identity, room.id) });
        void cache.invalidateQueries({ queryKey: queryKeys.feed(identity, room.id) });
        void cache.invalidateQueries({ queryKey: queryKeys.myRooms(identity) });
      });
    }
  };
  return <section className={styles.checkInPage} aria-label="任务打卡">
    <header className={styles.checkInHeader}><Link to={routes.room(room.id)} className={styles.backLink}><ChevronLeft size={20} />聊天室</Link><h1>任务打卡</h1>{isRoute ? <span className={styles.stationCount}>站 {selected + 1}/{task.steps.length}</span> : <span />}</header>
    <motion.div data-room-hero className={styles.checkInVisual} layoutId={heroIds.task(room.id)} transition={reduce ? { duration: 0 } : springs.page}>
      {task.type === 'anywhere' ? <p className={styles.anywhereMeta}><Globe2 size={14} />不限地点 · {startLabel(room.startTime)} · {detail.members.length} 人同房</p> : <ShanghaiMap steps={task.steps} selected={selected} completed={completed} onSelect={select} landmark={task.type === 'landmark'} />}
    </motion.div>
    {isRoute && <div className={styles.stationTabs} role="group" aria-label="选择打卡站点">{task.steps.map((s, i) => <button key={s.id} type="button" aria-pressed={selected === i} disabled={Boolean(action.busy)} onClick={() => select(i)} data-done={completed.has(i)}>{completed.has(i) ? <Check size={14} /> : <span>{String(i + 1).padStart(2, '0')}</span>}{s.name}</button>)}</div>}
    {readOnly ? <EmptyState title={myMembership?.completedAt ? '这一程，已经收进你的票根' : room.status === 'closed' ? '房间已归档，留下的记录还在' : '你已离开这个小队'} action={myMembership?.completedAt ? <PillButton onClick={() => navigate(routes.ticket(room.id, 'chat'))}>看票根</PillButton> : <Link className={styles.backLink} to={routes.room(room.id)}>回聊天室</Link>} /> : <>
      <article className={styles.checkInCard}>
        <p className="meta">{step ? `${isRoute ? `站 ${selected + 1} · ` : ''}${step.name}` : task.title}</p>
        <h2>{step?.prompt ?? task.hook}</h2>
        <p className={styles.icebreaker}><span>顺口聊聊</span>{step?.icebreakerPrompt || task.icebreakerPrompt}</p>
        <div className={styles.photoGrid}>
          {draft.photos.map((photo, i) => <div className={styles.photoPreview} key={photo.id}><img src={photo.preview} alt={`待提交照片 ${i + 1}`} /><button type="button" className={styles.removePhoto} disabled={Boolean(action.busy)} aria-label={`移除照片 ${i + 1}`} onClick={() => removePhoto(photo)}><X size={16} /></button>{photo.uploading && <span className={styles.uploadState}>上传中…</span>}{photo.error && <button type="button" className={styles.uploadRetry} onClick={() => void upload(photo, selected)} title={photo.error}>重试上传</button>}</div>)}
          {draft.photos.length < LIMITS.imagesPerCheckIn && <button type="button" className={styles.addPhoto} disabled={Boolean(action.busy)} onClick={() => input.current?.click()}><Camera size={25} /><span>{draft.photos.length ? '再添一张' : '拍一张'}</span></button>}
        </div>
        <input ref={input} className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" multiple aria-label="选择打卡照片" tabIndex={-1} onChange={event => { choosePhotos(event.target.files); event.target.value = ''; }} />
        {draft.photos.some(photo => photo.error) && <p className={styles.inlineError} role="alert">{draft.photos.find(photo => photo.error)?.error}</p>}
        <label className={styles.noteLabel} htmlFor="checkin-note">顺手记一句{draft.note.length > 200 && <span>{draft.note.length}/{LIMITS.noteLength}</span>}</label>
        <textarea id="checkin-note" className={styles.noteInput} value={draft.note} maxLength={LIMITS.noteLength} placeholder="此刻有什么想留下的？" disabled={Boolean(action.busy)} onChange={event => { changeDraft(selected, old => ({ ...old, note: event.target.value })); setSynced(false); }} rows={3} />
        <InlineError>{validation ?? action.error}</InlineError>
        {synced && <p className={styles.synced} role="status"><Check size={15} />已同步到聊天室<Link to={routes.room(room.id)}>去看看 ›</Link></p>}
        <PillButton className={styles.submitButton} disabled={hasPending || (isRoute ? !permissions.canCheckIn : !permissions.canComplete)} busy={Boolean(action.busy)} onClick={() => submit(!isRoute)}>{isRoute ? '打卡并同步到聊天室' : '提交并生成我的票根'}</PillButton>
        {!isRoute && <PillButton className={styles.submitButton} variant="quiet" disabled={Boolean(action.busy) || hasPending} onClick={() => submit(false)}>先打卡并同步到聊天室</PillButton>}
      </article>
      {isRoute && <div className={styles.finishArea}><PillButton variant="quiet" busy={action.busy === 'complete'} disabled={Boolean(action.busy) || hasPending || !permissions.canComplete} onClick={() => submit(true)}>提交并生成我的票根</PillButton></div>}
    </>}
  </section>;
}
function CheckInRoom({ roomId }: { roomId: string }) {
  const room = useRoom(roomId);
  const session = useSession();
  if (session.status === 'unavailable') return <RoomError error={session.error} retry={() => { void session.refresh(); }} />;
  if (!room.data) return room.isError ? <RoomError error={room.error} retry={() => { void room.refetch(); }} /> : <RoomLoading />;
  return <CheckInForm detail={room.data} />;
}
export function CheckInPage() {
  const { roomId = '' } = useParams();
  const { user } = useSession();
  return <CheckInRoom key={`${user?.id}:${roomId}`} roomId={roomId} />;
}
