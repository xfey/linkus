import { z } from 'zod';
import { INTEREST_IDS } from './domain';

export const LIMITS = { imageBytes: 10 * 1024 * 1024, imagePixels: 40_000_000, imagesPerCheckIn: 4, messageLength: 500, noteLength: 300, nicknameLength: 16 } as const;
const interest = z.enum(INTEREST_IDS);
const interests = z.array(interest).min(1, '至少挑 1 个喜欢的节奏').refine(v => new Set(v).size === v.length, '不要重复选择兴趣');
const localImage = z.string().max(512).regex(/^\/(?:uploads|seed)\/[A-Za-z0-9_./-]+$/, '请选择本地图片').refine(value => !value.split('/').some(part => part === '..' || part === '.'), '请选择本地图片');
const nickname = z.string().trim().min(1).max(LIMITS.nicknameLength);
export const createSessionSchema = z.object({ nickname, avatar: localImage, interestTags: interests }).strict();
export const updateProfileSchema = createSessionSchema.partial().refine(v => Object.keys(v).length > 0, '请填写要更新的内容');
export const switchIdentitySchema = z.object({ userId: z.string().min(1).max(128) }).strict();
export const createRoomSchema = z.object({
  taskId: z.string().min(1).max(128),
  startTime: z.iso.datetime({ offset: true }),
  capacity: z.number().int().min(1).max(6).optional(),
  meetupNote: z.string().trim().max(120).default(''),
}).strict();
export const createTaskSchema = z.object({
  title: z.string().trim().min(1, '给玩法起个名字吧').max(24, '任务名最多 24 字'),
  description: z.string().trim().min(1, '写一句怎么玩吧').max(160, '玩法描述最多 160 字'),
  type: z.enum(['landmark', 'route', 'anywhere']),
  tags: z.array(interest).transform(tags => [...new Set(tags)]).pipe(z.array(interest).min(1, '选 1–3 个兴趣吧').max(3, '最多选 3 个兴趣')),
  district: z.string().trim().min(1).max(60).nullable(),
  coverImage: localImage.optional(),
  steps: z.array(z.object({
    name: z.string().trim().min(1, '填一下站点名吧').max(24, '站点名最多 24 字'),
    coordinate: z.object({ lng: z.number().min(-180).max(180), lat: z.number().min(-90).max(90) }).strict(),
    prompt: z.string().trim().max(160).optional(),
  }).strict()).max(4),
  durationMin: z.number().int().min(1).max(1440).optional(),
  capacity: z.number().int().min(2).max(6).optional(),
  startTime: z.iso.datetime({ offset: true }),
  meetupNote: z.string().trim().max(120).optional(),
}).strict().superRefine((input, ctx) => {
  const count = input.steps.length;
  if (input.type === 'landmark' ? count !== 1 : input.type === 'route' ? count < 2 || count > 4 : count !== 0) {
    ctx.addIssue({ code: 'custom', path: ['steps'], message: '单地标选 1 站，路线选 2–4 站，不限地点无需选点' });
  }
  if (input.type === 'anywhere' && input.district !== null) ctx.addIssue({ code: 'custom', path: ['district'], message: '不限地点无需片区' });
});
export const sendMessageSchema = z.object({ content: z.string().trim().min(1).max(LIMITS.messageLength) }).strict();
export const checkInSchema = z.object({
  stepIndex: z.number().int().min(0).nullable(),
  images: z.array(localImage).max(LIMITS.imagesPerCheckIn),
  note: z.string().trim().max(LIMITS.noteLength),
}).strict().refine(v => v.images.length > 0 || v.note.length > 0, { message: '拍一张，或顺手记一句', path: ['note'] });
export const completeRoomSchema = z.object({ checkIn: checkInSchema.optional() }).strict();
/** Apply to decoded search params; array values are comma-separated on the wire. */
const csv = <T extends z.ZodType>(item: T) => z.preprocess(v => typeof v === 'string' ? v.split(',').filter(Boolean) : v, z.array(item).optional());
export const pageQuerySchema = z.object({ cursor: z.string().min(1).optional(), limit: z.coerce.number().int().min(1).max(50).default(20) }).strict();
export const taskQuerySchema = pageQuerySchema.extend({
  types: csv(z.enum(['route', 'landmark', 'anywhere'])),
  participation: z.enum(['solo', 'group']).optional(),
  duration: z.enum(['under45', 'under60', 'over60']).optional(),
  recruitingOnly: z.enum(['true', 'false']).transform(v => v === 'true').optional(),
  tags: csv(interest),
});
export const feedQuerySchema = z.object({ after: z.string().min(1).optional(), limit: z.coerce.number().int().min(1).max(100).default(50) }).strict();
export type CreateSessionRequest = z.input<typeof createSessionSchema>;
export type UpdateProfileRequest = z.input<typeof updateProfileSchema>;
export type SwitchIdentityRequest = z.input<typeof switchIdentitySchema>;
export type CreateRoomRequest = z.input<typeof createRoomSchema>;
export type CreateTaskRequest = z.input<typeof createTaskSchema>;
export type SendMessageRequest = z.input<typeof sendMessageSchema>;
export type CheckInRequest = z.input<typeof checkInSchema>;
export type CompleteRoomRequest = z.input<typeof completeRoomSchema>;
