import sharp from 'sharp';

// Run from the repository root. Sources stay local; process one image at a time.
sharp.concurrency(1);
for (const [source, target] of [
  ['20261206-174425', 'real_caohejing_train'],
  ['20261206-174445', 'real_train_window'],
  ['20261206-174452', 'real_park_chair'],
  ['20261206-174502', 'real_park_walkway'],
]) {
  const result = await sharp(`docs/realimg/${source}.jpg`).rotate()
    .resize(1280, 1280, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 82, effort: 6 }).toFile(`server/assets/${target}.webp`);
  console.log(`${target}: ${result.width}×${result.height}, ${result.size} bytes`);
}
const cover = await sharp('docs/assets/imgset3-1.png').rotate()
  .resize(960, 720, { fit: 'cover', position: 'centre', kernel: 'mitchell' })
  .webp({ quality: 84, effort: 6 }).toFile('server/assets/caohejing_corner.webp');
console.log(`caohejing_corner: ${cover.width}×${cover.height}, ${cover.size} bytes`);
