// Отрисовка иконок и картинки для соцсетей из SVG — через свой браузер, без сторонних библиотек.
//   node tools/build/favicon.mjs
// Результат кладётся в site/ и затем копируется в build/ сборщиком сайта.
import { writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { launch, Cdp } from '../recon/browser.mjs';

const ROOT = process.cwd();
const SITE_DIR = join(ROOT, 'site');

const targets = [
  { svg: 'favicon.svg', out: 'favicon-32.png', size: 32, transparent: true },
  { svg: 'favicon.svg', out: 'favicon-192.png', size: 192, transparent: true },
  { svg: 'favicon.svg', out: 'apple-touch-icon.png', size: 180, transparent: false },
  { svg: 'og-image.svg', out: 'og-image.png', width: 1200, height: 630, transparent: false },
];

await launch({});
const cdp = await new Cdp().connect();
const page = await cdp.newPage();

for (const t of targets) {
  const svgUrl = pathToFileURL(join(SITE_DIR, t.svg)).href;
  const size = t.size ?? t.width;
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: size,
    height: t.size ?? t.height,
    deviceScaleFactor: 1,
    mobile: false,
  }, page.sessionId);
  await cdp.send('Emulation.setDefaultBackgroundColorOverride', {
    color: t.transparent ? { r: 0, g: 0, b: 0, a: 0 } : { r: 244, g: 246, b: 248, a: 1 },
  }, page.sessionId);
  // Открываем SVG напрямую: браузер масштабирует его под нужный размер
  await page.navigate(`${svgUrl}`, 800);
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }, page.sessionId);
  writeFileSync(join(SITE_DIR, t.out), Buffer.from(data, 'base64'));
  process.stdout.write(`  ${t.out} — ${(Buffer.from(data, 'base64').length / 1024).toFixed(1)} КБ\n`);
}

await cdp.send('Emulation.setDefaultBackgroundColorOverride', {}, page.sessionId);

// ICO с PNG-полезной нагрузкой (поддерживается всеми актуальными браузерами и Яндексом)
const png32 = readFileSync(join(SITE_DIR, 'favicon-32.png'));
const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0); // reserved
header.writeUInt16LE(1, 2); // type: icon
header.writeUInt16LE(1, 4); // количество изображений
const entry = Buffer.alloc(16);
entry.writeUInt8(32, 0);            // ширина
entry.writeUInt8(32, 1);            // высота
entry.writeUInt8(0, 2);             // палитра
entry.writeUInt8(0, 3);             // reserved
entry.writeUInt16LE(1, 4);          // цветовые плоскости
entry.writeUInt16LE(32, 6);         // бит на пиксель
entry.writeUInt32LE(png32.length, 8);
entry.writeUInt32LE(header.length + entry.length, 12);
writeFileSync(join(SITE_DIR, 'favicon.ico'), Buffer.concat([header, entry, png32]));
process.stdout.write(`  favicon.ico — ${((header.length + entry.length + png32.length) / 1024).toFixed(1)} КБ\n`);

await page.close();
cdp.close();
process.stdout.write('иконки обновлены в site/\n');
