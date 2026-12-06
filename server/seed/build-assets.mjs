// Run from this worktree. The source photos are optional: generated WebP files are committed.
import path from 'node:path';
import { mkdir } from 'node:fs/promises';
import sharp from 'sharp';
const source = process.argv[2];
if (!source) throw new Error('Pass the supplied Shanghai photo directory as the first argument.');
const output = path.resolve('server/assets');
await mkdir(output, { recursive: true });
sharp.concurrency(1);
for (const name of ['wukang_road', 'five_leaves', 'autumn_wall', 'suzhou_skyline', 'suzhou_golden', 'night_city', 'waibaidu_sunset', 'bridge_rail', 'river_reflect', 'avatar_aman', 'avatar_chen', 'avatar_lin']) {
  const avatar = name.startsWith('avatar_');
  await sharp(path.join(source, `${name}.png`)).rotate().resize({ width: avatar ? 192 : 960, kernel: 'lanczos3' })
    .sharpen({ sigma: 0.6, m1: 0.4, m2: 0.8 }).webp({ quality: 90 }).toFile(path.join(output, `${name}.webp`));
}
// Purpose-made quiet editorial illustrations for subjects without source photography.
const svg = (body, width = 1280, height = 900) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${body}</svg>`);
const scenes = {
  anfu_shops: `<rect width="1280" height="900" fill="#e1d8c5"/><rect y="690" width="1280" height="210" fill="#bbb3a2"/>
    <path d="M0 150L1280 50V260L0 360Z" fill="#d5c9b4"/>
    <rect x="210" y="260" width="490" height="440" fill="#647565"/><rect x="238" y="300" width="430" height="290" fill="#293e38"/>
    <path d="M450 300V590M238 450H668" stroke="#a9aa90" stroke-width="12"/>
    <rect x="770" y="220" width="240" height="480" rx="120" fill="#b2a48d"/><rect x="793" y="340" width="194" height="360" fill="#534f43"/>
    <path d="M810 690V565H965V690M808 615H970" stroke="#d3b587" stroke-width="12" fill="none"/>
    <rect x="190" y="220" width="520" height="64" fill="#f0e9d8"/><path d="M220 252H680" stroke="#807d69" stroke-width="3"/>
    <path d="M90 0Q150 330 100 900M1160 0Q1040 420 1170 900" stroke="#77765a" stroke-width="34" fill="none"/>
    <g fill="#839379"><ellipse cx="100" cy="95" rx="240" ry="100"/><ellipse cx="1180" cy="50" rx="290" ry="140"/></g>
    <path d="M120 0L670 900H890L340 0" fill="#faf4dc" opacity=".12"/>`,
  westbund_bench: `<rect width="1280" height="900" fill="#d7e0da"/><rect y="290" width="1280" height="370" fill="#9baea9"/>
    <path d="M0 420Q360 365 700 420T1280 415M0 500Q400 450 900 500T1280 490" stroke="#e1e5db" stroke-width="5" fill="none"/>
    <path d="M0 610L1280 570V900H0Z" fill="#cfccbb"/><path d="M0 650L1280 610" stroke="#f0ece0" stroke-width="18"/>
    <g fill="#8b9990"><rect x="70" y="220" width="45" height="70"/><rect x="140" y="195" width="90" height="95"/><rect x="250" y="240" width="65" height="50"/></g>
    <g stroke="#786b54" stroke-width="25"><path d="M520 590H940M520 630H940M500 700H970"/></g>
    <g stroke="#4b5750" stroke-width="13"><path d="M540 560V820M910 560V800"/></g>
    <path d="M1050 0Q1100 400 1140 900" stroke="#64765e" stroke-width="28" fill="none"/><ellipse cx="1120" cy="55" rx="240" ry="155" fill="#98a58b"/>`,
  reading_desk: `<rect width="1280" height="900" fill="#b9ad96"/><path d="M0 0H1280V570L0 790Z" fill="#e9e0ce"/>
    <path d="M100 0L370 0L1010 900H700Z" fill="#fff9e9" opacity=".48"/>
    <path d="M300 330Q480 280 650 360Q820 280 990 330L960 700Q800 665 640 725Q460 655 285 700Z" fill="#a69b82" opacity=".3"/>
    <path d="M280 300Q460 250 640 330Q820 245 1000 300L960 660Q800 620 640 685Q460 620 290 665Z" fill="#fffaf0"/>
    <path d="M640 330V685" stroke="#d4cbbb" stroke-width="5"/>
    <g stroke="#b5ad99" stroke-width="4" opacity=".65"><path d="M335 370L560 390M334 410L565 430M332 450L560 470M330 490L560 510M330 530L545 547M720 380L925 355M717 420L920 395M714 460L913 437M710 500L908 478M708 540L870 520"/></g>
    <path d="M700 310V420L720 405L740 415V300" fill="#7c8c73"/>
    <ellipse cx="180" cy="245" rx="80" ry="70" fill="#aa9b83" opacity=".3"/><circle cx="175" cy="210" r="70" fill="#f9f1e1"/>
    <circle cx="175" cy="210" r="51" fill="#756148"/><path d="M240 180Q300 185 250 235" fill="none" stroke="#f9f1e1" stroke-width="16"/>`,
};
for (const [name, scene] of Object.entries(scenes)) await sharp(svg(scene)).webp({ quality: 91 }).toFile(path.join(output, `${name}.webp`));
for (const [name, bg, hair, shirt] of [['zhou', '#e3e9df', '#3e463e', '#657d68'], ['lu', '#e9e0d9', '#4e4140', '#9c8276']]) {
  await sharp(svg(`<rect width="256" height="256" fill="${bg}"/><ellipse cx="128" cy="263" rx="93" ry="89" fill="${shirt}"/><rect x="111" y="143" width="34" height="53" rx="15" fill="#cba98d"/><ellipse cx="128" cy="114" rx="53" ry="65" fill="#e1bca0"/><path d="M74 114Q62 34 128 33Q196 32 182 119L170 83Q112 98 94 71Z" fill="${hair}"/><path d="M108 119H113M145 119H150" stroke="#51463e" stroke-width="5" stroke-linecap="round"/><path d="M115 146Q128 154 141 146" stroke="#9f7060" stroke-width="3" fill="none"/>`, 256, 256)).webp({ quality: 90 }).toFile(path.join(output, `avatar_${name}.webp`));
}
