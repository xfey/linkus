import { z } from 'zod';
import { INTEREST_IDS } from './domain';

export const LIMITS = { imageBytes: 10 * 1024 * 1024, imagePixels: 40_000_000, imagesPerCheckIn: 4, messageLength: 500, noteLength: 300, nicknameLength: 16 } as const;
const interest = z.enum(INTEREST_IDS);
const interests = z.array(interest).min(2).max(4).refine(v => new Set(v).size === v.length, '不要重复选择兴趣');
const localImage = z.string().max(512).regex(/^\/(?:uploads|seed)\/[A-Za-z0-9_./-]+$/, '请选择本地图片').refine(value => !value.split('/').some(part => part === '..' || part === '.'), '请选择本地图片');
const nickname = z.string().trim().min(1).max(LIMITS.nicknameLength);
export const createSessionSchema = z.object({ nickname, avatar: localImage, interestTags: interests }).strict();
export const updateProfileSchema = createSessionSchema.partial().refine(v => Object.keys(v).length > 0, '请填写要更新的内容');
export const switchIdentitySchema = z.object({ userId: z.string().min(1).max(128) }).strict();
export const createRoomSchema = z.object({
  taskId: z.string().min(1).max(128),
  startTime: z.iso.datetime({ offset: true }),
  capacity: z.number().int().min(1).max(6),
  meetupNote: z.string().trim().max(120).default(''),
}).strict();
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
  recruitingOnly: z.enum(['true', 'false']).transform(v => v === 'true').optional(),
  tags: csv(interest),
});
export const feedQuerySchema = z.object({ after: z.string().min(1).optional(), limit: z.coerce.number().int().min(1).max(100).default(50) }).strict();
export type CreateSessionRequest = z.input<typeof createSessionSchema>;
export type UpdateProfileRequest = z.input<typeof updateProfileSchema>;
export type SwitchIdentityRequest = z.input<typeof switchIdentitySchema>;
export type CreateRoomRequest = z.input<typeof createRoomSchema>;
export type SendMessageRequest = z.input<typeof sendMessageSchema>;
export type CheckInRequest = z.input<typeof checkInSchema>;
export type CompleteRoomRequest = z.input<typeof completeRoomSchema>;
