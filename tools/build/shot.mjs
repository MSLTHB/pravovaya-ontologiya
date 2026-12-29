// Скриншот страницы через свой браузер (для проверки вёрстки глазами).
//   node tools/build/shot.mjs <путь-к-html-или-url> <out.png> [--width 1200]
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { launch, Cdp } from '../recon/browser.mjs';

const [target, out, ...rest] = process.argv.slice(2);
if (!target || !out) {
  process.stdout.write('usage: shot.mjs <file.html|url> <out.png> [--width 1200]\n');
  process.exit(2);
}
const wIdx = rest.indexOf('--width');
const width = wIdx >= 0 ? Number(rest[wIdx + 1]) : 1200;

const url = /^https?:/i.test(target) ? target : pathToFileURL(resolve(target)).href;

await launch({});
const cdp = await new Cdp().connect();
const page = await cdp.newPage();
await cdp.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 2, mobile: false }, page.sessionId);
await page.navigate(url, 2500);
const title = await page.evalJs('document.title');
const { data } = await cdp.send(
  'Page.captureScreenshot',
  { format: 'png', captureBeyondViewport: true },
  page.sessionId,
);
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, Buffer.from(data, 'base64'));
await page.close();
cdp.close();
process.stdout.write(`saved ${out} · ${title}\n`);
