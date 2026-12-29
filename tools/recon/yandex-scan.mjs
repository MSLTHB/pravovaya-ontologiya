// Разведка конкурентов по НАСТОЯЩЕЙ выдаче Яндекса: частота доменов в органике + доля рекламы.
// Требует запущенного tools/recon/start-browser.cmd.
//
//   node tools/recon/yandex-scan.mjs <queriesFile.txt> <outDir> [--lr 213]
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { launch, Cdp } from './browser.mjs';
import { yandexQuery } from './yandex-lib.mjs';

const [queriesFile, outDir, ...rest] = process.argv.slice(2);
const lrIdx = rest.indexOf('--lr');
const lr = lrIdx >= 0 ? rest[lrIdx + 1] : '213';

const queries = readFileSync(queriesFile, 'utf8').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);

await launch({});
const cdp = await new Cdp().connect();
const page = await cdp.newPage();

const hostHits = new Map();
const perQuery = [];
let captchaCount = 0;

for (const q of queries) {
  const res = await yandexQuery(page, q, { lr });
  if (res.captcha) captchaCount++;
  const hosts = [];
  for (const item of res.organic) {
    if (!item.host) continue;
    hosts.push(item.host);
    hostHits.set(item.host, (hostHits.get(item.host) ?? 0) + 1);
  }
  perQuery.push({
    query: q,
    found: res.found,
    ads: res.ads,
    quickAnswer: res.quickAnswer,
    captcha: res.captcha,
    hosts: [...new Set(hosts)],
    related: res.related,
  });
  process.stdout.write(`${q} → органика ${res.organic.length}, реклама ${res.ads}, быстрый ответ ${res.quickAnswer ? 'да' : 'нет'}${res.captcha ? ' КАПЧА' : ''}\n`);
  await new Promise((r) => setTimeout(r, 3000));
}

await page.close();
cdp.close();

const ranked = [...hostHits.entries()].sort((a, b) => b[1] - a[1]);
const allRelated = [...new Set(perQuery.flatMap((p) => p.related))];

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'yandex-scan.json'), JSON.stringify({ lr, queries: perQuery, hostHits: ranked }, null, 1), 'utf8');
writeFileSync(
  join(outDir, 'yandex-scan.md'),
  [
    '# Разведка по настоящей выдаче Яндекса',
    '',
    `- запросов: ${queries.length}, регион lr=${lr}, капч: ${captchaCount}`,
    `- домены в органике: ${ranked.length}`,
    '',
    '## Частота доменов в органической выдаче',
    '',
    ...ranked.map(([h, c]) => `${String(c).padStart(3)} × ${h}`),
    '',
    '## По запросам',
    '',
    '| Запрос | Органика | Реклама | Быстрый ответ | Топ-домены |',
    '|---|---|---|---|---|',
    ...perQuery.map((p) => `| ${p.query} | ${p.found - p.ads} | ${p.ads} | ${p.quickAnswer ? 'да' : '—'} | ${p.hosts.slice(0, 5).join(', ')} |`),
    '',
    '## Похожие запросы из выдачи (реальные формулировки)',
    '',
    ...allRelated.slice(0, 120).map((r) => `- ${r}`),
  ].join('\n'),
  'utf8',
);

process.stdout.write(`\nитог: домены ${ranked.length}, записано в ${outDir}\n`);
