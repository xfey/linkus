import path from 'node:path';
import { copyFile, stat } from 'node:fs/promises';
import sharp from 'sharp';

// Run from the repository root; sequential processing keeps peak memory bounded.
const source = process.argv[2] ?? 'docs/assets/generateded-tasks';
const assets = [
  ['imgset-1', 'wukang_perspectives'], ['imgset2-2', 'sinan_clue'],
  ['imgset2-1', 'five_leaves'], ['imgset-2', 'suzhou_postcard'],
  ['imgset-4', 'anfu_shops'], ['imgset-3', 'westbund_outdoor'],
  ['imgset2-3', 'new_year_eve'], ['imgset2-4', 'city_wish'],
  ['imgset-6', 'reading_desk'], ['imgset-5', 'night_city'],
];
sharp.concurrency(1);
for (const [file, name] of assets) {
  const output = path.join('server/assets', `${name}.webp`);
  await sharp(path.join(source, `${file}.png`)).rotate()
    .resize(960, 720, { fit: 'cover', position: 'centre', kernel: 'mitchell' })
    .webp({ quality: 82, effort: 6 }).toFile(output);
  console.log(`${name}: 960×720, ${((await stat(output)).size / 1024).toFixed(1)} KiB`);
}
for (const [current, previous] of [['wukang_perspectives', 'wukang_road'], ['suzhou_postcard', 'waibaidu_sunset'], ['westbund_outdoor', 'westbund_bench']]) {
  await copyFile(`server/assets/${current}.webp`, `server/assets/${previous}.webp`);
}
