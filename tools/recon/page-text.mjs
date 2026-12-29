// Извлечение текста с JS-страниц (включая shadow DOM) через свой браузер.
// Нужен для сайтов вида Госуслуг, где обычный HTTP-запрос отдаёт пустоту.
//
//   node tools/recon/page-text.mjs <url> <outFile> [--wait 6000]
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { launch, Cdp } from './browser.mjs';

const EXTRACT = String.raw`(() => {
  const parts = [];
  const walk = (root, depth) => {
    if (!root || depth > 12) return;
    let text = '';
    try { text = root.innerText || ''; } catch (e) { text = ''; }
    if (text.trim()) parts.push(text.trim());
    const hosts = root.querySelectorAll ? root.querySelectorAll('*') : [];
    for (const el of hosts) if (el.shadowRoot) walk(el.shadowRoot, depth + 1);
  };
  walk(document.body, 0);
  const uniq = [];
  for (const p of parts) if (!uniq.some((u) => u.includes(p.slice(0, 120)))) uniq.push(p);
  return {
    title: document.title,
    url: location.href,
    shadowHosts: [...document.querySelectorAll('*')].filter((el) => el.shadowRoot).length,
    htmlChars: document.documentElement.innerHTML.length,
    text: uniq.join('\n\n').replace(/\n{3,}/g, '\n\n'),
  };
})()`;

const [url, outPath, ...rest] = process.argv.slice(2);
if (!url || !outPath) {
  process.stdout.write('usage: page-text.mjs <url> <outFile> [--wait 6000]\n');
  process.exit(2);
}
const waitIdx = rest.indexOf('--wait');
const wait = waitIdx >= 0 ? Number(rest[waitIdx + 1]) : 7000;

await launch({});
const cdp = await new Cdp().connect();
const page = await cdp.newPage();
await page.navigate(url, wait);
const data = await page.evalJs(EXTRACT);
await page.close();
cdp.close();

mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, `# ${url}\ntitle: ${data.title}\nshadow-хостов: ${data.shadowHosts}, HTML: ${data.htmlChars} симв.\n\n${data.text}`, 'utf8');
process.stdout.write(`title: ${data.title}\nshadow-хостов: ${data.shadowHosts}, HTML: ${data.htmlChars} симв., текста: ${data.text.length} симв.\n`);
