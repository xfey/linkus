import path from 'node:path';
import { constants, copyFile, stat } from 'node:fs/promises';
import sharp from 'sharp';

// Run from the repository root. Process one source at a time to bound memory use.
const source = process.argv[2] ?? 'docs/assets/generateded-tasks';
const names = ['wukang_perspectives', 'suzhou_postcard', 'westbund_outdoor', 'anfu_shops', 'night_city', 'reading_desk'];
sharp.concurrency(1);
for (const [index, name] of names.entries()) {
  const output = path.join('server/assets', `${name}.webp`);
  await sharp(path.join(source, `imgset-${index + 1}.png`)).rotate()
    .resize(1200, 900, { fit: 'cover', position: 'centre' }).webp({ quality: 86 }).toFile(output);
  console.log(`${name}: 1200×900, ${Math.round((await stat(output)).size / 1024)} KiB`);
}
// Keep published tasks that reference the former covers on the same illustration set.
for (const [current, previous] of [['wukang_perspectives', 'wukang_road'], ['suzhou_postcard', 'waibaidu_sunset'], ['westbund_outdoor', 'westbund_bench']]) {
  await copyFile(`server/assets/${current}.webp`, `server/assets/${previous}.webp`);
}
// Stable placeholder URLs; reruns preserve artwork supplied by later batches.
for (const [source, target] of [['autumn_wall', 'sinan_clue'], ['night_city', 'new_year_eve'], ['anfu_shops', 'city_wish']]) {
  await copyFile(`server/assets/${source}.webp`, `server/assets/${target}.webp`, constants.COPYFILE_EXCL)
    .catch(error => { if (error.code !== 'EEXIST') throw error; });
}
