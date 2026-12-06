import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import type { CreateTaskResultDTO, Task, TaskStep, createTaskSchema } from '../shared/contracts';
import { nearestShanghaiPlace } from '../shared/contracts/shanghai';
import { validateImages } from './images';
import { Rooms } from './rooms';
import type { Store } from './store';

/** Called only inside the API write transaction, including the first room and replay record. */
export function createTask(store: Store, userId: string, input: z.output<typeof createTaskSchema>): CreateTaskResultDTO {
  if (input.coverImage) validateImages(store, userId, [input.coverImage], { allowSeed: true });
  const defaults = {
    landmark: { cover: 'wukang_perspectives', duration: 45 },
    route: { cover: 'suzhou_postcard', duration: 60 },
    anywhere: { cover: 'night_city', duration: 30 },
  }[input.type];
  const steps = input.steps.map(step => ({ ...step, id: `step_${randomUUID()}`, prompt: step.prompt || input.description, icebreakerPrompt: '' }));
  const base = {
    id: `task_${randomUUID()}`, title: input.title, hook: input.description, tags: input.tags,
    district: input.type === 'anywhere' ? null : input.district ?? nearestShanghaiPlace(steps[0]!.coordinate).district,
    durationMin: input.durationMin ?? defaults.duration, capacityRange: [2, input.capacity] as [number, number],
    coverImage: input.coverImage ?? `/seed/${defaults.cover}.webp`, suggestedStartLabel: null,
    icebreakerPrompt: '聊聊你为什么想来玩这个。', submissionPrompt: '拍一张，或留一句今天的小发现。',
  };
  // The strict schema above guarantees these tuple lengths.
  const task: Task = input.type === 'anywhere' ? { ...base, type: 'anywhere', steps: [] }
    : input.type === 'landmark' ? { ...base, type: 'landmark', steps: steps as [TaskStep] }
    : { ...base, type: 'route', steps: steps as [TaskStep, TaskStep, ...TaskStep[]] };
  store.db.prepare('INSERT INTO tasks VALUES (?,?)').run(task.id, JSON.stringify(task));
  const { room } = new Rooms(store).create(userId, { taskId: task.id, startTime: input.startTime, capacity: input.capacity, meetupNote: input.meetupNote });
  return { task, room };
}
