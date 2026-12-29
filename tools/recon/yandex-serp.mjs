// Настоящая выдача Яндекса через свой браузер по CDP (без ключей и платных API).
// Требует запущенного tools/recon/start-browser.cmd.
//
//   node tools/recon/yandex-serp.mjs "<запрос>" <out.json>
//   node tools/recon/yandex-serp.mjs --file <queries.txt> <outDir>
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { launch, Cdp } from './browser.mjs';
import { yandexQuery } from './yandex-lib.mjs';

const [arg1, arg2] = process.argv.slice(2);
if (!arg1) {
  process.stdout.write('usage: yandex-serp.mjs "<query>" <out.json> | --file <queries.txt> <outDir>\n');
  process.exit(2);
}

await launch({});
const cdp = await new Cdp().connect();
const page = await cdp.newPage();

if (arg1 === '--file') {
  const queries = readFileSync(arg2, 'utf8').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const outDir = process.argv[4];
  mkdirSync(outDir, { recursive: true });
  const all = [];
  for (const q of queries) {
    const res = await yandexQuery(page, q);
    all.push(res);
    process.stdout.write(`${q} → органика ${res.organic.length}, реклама ${res.ads}${res.captcha ? ' (КАПЧА)' : ''}\n`);
    await new Promise((r) => setTimeout(r, 2500));
  }
  writeFileSync(join(outDir, 'yandex-serp.json'), JSON.stringify(all, null, 1), 'utf8');
} else {
  const res = await yandexQuery(page, arg1);
  const outPath = arg2;
  if (outPath) {
    mkdirSync(dirname(outPath), { recursive: true });
    writeFileSync(outPath, JSON.stringify(res, null, 1), 'utf8');
  }
  process.stdout.write(`органика ${res.organic.length}, реклама ${res.ads}, капча: ${res.captcha ? 'ДА' : 'нет'}\n`);
  for (const it of res.organic.slice(0, 12)) process.stdout.write(`  ${it.host} — ${it.title.slice(0, 90)}\n`);
  if (res.related.length) process.stdout.write('  похожие запросы: ' + res.related.slice(0, 10).join(' | ') + '\n');
}

await page.close();
cdp.close();
