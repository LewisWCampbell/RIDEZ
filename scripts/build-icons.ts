import sharp from 'sharp';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';

const ICON_SVG = `<svg viewBox="0 0 512 512" xmlns="http://www.w3.org/2000/svg">
  <rect width="512" height="512" fill="#e10600"/>
  <rect x="100" y="100" width="312" height="62" fill="#ffffff"/>
  <polygon points="412,162 350,162 100,350 162,350" fill="#ffffff"/>
  <rect x="100" y="350" width="312" height="62" fill="#ffffff"/>
</svg>`;

const MASKABLE_SVG = `<svg viewBox="0 0 512 512" xmlns="http://www.w3.org/2000/svg">
  <rect width="512" height="512" fill="#e10600"/>
  <g transform="translate(102.4 102.4) scale(0.6)">
    <rect x="100" y="100" width="312" height="62" fill="#ffffff"/>
    <polygon points="412,162 350,162 100,350 162,350" fill="#ffffff"/>
    <rect x="100" y="350" width="312" height="62" fill="#ffffff"/>
  </g>
</svg>`;

const ICONS_DIR = path.join('public', 'icons');

async function render(svg: string, size: number, outName: string): Promise<void> {
  const png = await sharp(Buffer.from(svg))
    .resize(size, size)
    .png()
    .toBuffer();
  await writeFile(path.join(ICONS_DIR, outName), png);
}

async function main(): Promise<void> {
  await render(ICON_SVG, 192, 'icon-192.png');
  await render(ICON_SVG, 512, 'icon-512.png');
  await render(MASKABLE_SVG, 512, 'icon-maskable.png');
  console.log('Wrote 3 icons to', ICONS_DIR);
}

main().catch((e) => { console.error(e); process.exit(1); });
