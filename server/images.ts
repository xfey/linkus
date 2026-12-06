import { existsSync, statSync } from 'node:fs';
import { rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import sharp, { type OutputInfo } from 'sharp';
import type { UploadedImageDTO } from '../shared/contracts';
import { LIMITS } from '../shared/contracts';
import { fail } from './errors';
import type { Store } from './store';

sharp.concurrency(1);
export function validateImages(store: Store, userId: string, urls: string[], { allowSeed = false } = {}) {
  for (const url of urls) {
    const seed = /^\/seed\/[A-Za-z0-9_-]+\.webp$/.test(url);
    const upload = /^\/uploads\/[A-Za-z0-9_-]+\.webp$/.test(url);
    if (!seed && !upload) fail(400, 'VALIDATION_ERROR', '请选择已上传的图片');
    const file = seed ? path.resolve('server/assets', path.basename(url)) : path.join(store.dataDir, 'uploads', path.basename(url));
    if (!existsSync(file) || !statSync(file).isFile()) fail(400, 'VALIDATION_ERROR', '这张图片已失效，请重新上传');
    const owner = upload ? store.one<{ userId: string }>('SELECT userId FROM uploads WHERE url = ?', url)?.userId === userId
      : allowSeed || !!store.one(`SELECT 1 FROM check_ins c, json_each(c.images) image WHERE c.userId = ? AND image.value = ? LIMIT 1`, userId, url);
    if (!owner) fail(403, 'FORBIDDEN', '请使用自己上传的图片');
  }
}
export interface PreparedImage { result: UploadedImageDTO; file: string; discard: () => Promise<void> }
export async function prepareImage(store: Store, buffer: Buffer): Promise<PreparedImage> {
  if (buffer.length > LIMITS.imageBytes) fail(413, 'UPLOAD_TOO_LARGE', '图片要小于 10MiB');
  let output: { data: Buffer; info: OutputInfo };
  try {
    const image = sharp(buffer, { limitInputPixels: LIMITS.imagePixels, failOn: 'warning' });
    const metadata = await image.metadata();
    if (!['jpeg', 'png', 'webp'].includes(metadata.format ?? '') || (metadata.pages ?? 1) !== 1) throw new Error('unsupported image');
    output = await image.rotate().resize({ width: 1920, height: 1920, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 86 }).toBuffer({ resolveWithObject: true });
  } catch { return fail(415, 'UNSUPPORTED_IMAGE', '请选择 JPEG、PNG 或 WebP 静态图片'); }
  const name = `${randomUUID()}.webp`;
  const file = path.join(store.dataDir, 'uploads', name), temporary = `${file}.tmp`;
  try {
    await writeFile(temporary, output.data, { flag: 'wx', mode: 0o600 });
    await rename(temporary, file);
  } catch (error) {
    await unlink(temporary).catch(() => {});
    throw error;
  }
  return { result: { url: `/uploads/${name}`, width: output.info.width, height: output.info.height, mimeType: 'image/webp', sizeBytes: output.info.size },
    file, discard: () => unlink(file).catch(() => {}) };
}
