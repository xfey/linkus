import path from 'node:path';
import { stat } from 'node:fs/promises';
import sharp from 'sharp';

// The original contact sheet stays outside Git; process portraits sequentially.
const source = process.argv[2] ?? 'docs/assets/generateded-tasks/img-avatar.png';
const portraits = [
  ['aman', 42, 43], ['chen', 537, 43], ['lin', 1032, 43],
  ['zhou', 288, 529], ['lu', 787, 529],
];
sharp.concurrency(1);
for (const [name, left, top] of portraits) {
  const output = path.join('server/assets', `avatar_${name}.webp`);
  await sharp(source).extract({ left, top, width: 462, height: 453 })
    .resize(320, 320, { fit: 'cover', position: 'centre' })
    .webp({ quality: 84, effort: 6 }).toFile(output);
  console.log(`avatar_${name}: 320×320, ${((await stat(output)).size / 1024).toFixed(1)} KiB`);
}
