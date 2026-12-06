import type { ErrorCode } from '../shared/contracts';

export class ApiError extends Error {
  constructor(public status: number, public code: ErrorCode, message: string, public fieldErrors?: Record<string, string[]>) {
    super(message);
  }
}
export function fail(status: number, code: ErrorCode, message: string): never {
  throw new ApiError(status, code, message);
}
export function required<T>(value: T | undefined | null, message = '暂时没找到'): T {
  return value ?? fail(404, 'NOT_FOUND', message);
}
