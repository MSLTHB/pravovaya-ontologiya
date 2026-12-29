// Сканирование выдачи Bing по списку запросов и агрегация доменов:
// кто чаще всех попадает в топ → кандидаты в конкуренты (без ключей и платных API).
// Запуск: node tools/recon/host-scan.mjs <queriesFile.txt> <outPath>
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';

function decodeBingLink(href) {
  try {
    const u = new URL(href, 'https://www.bing.com');
    const raw = u.searchParams.get('u');
    if (raw && raw.startsWith('a1')) return Buffer.from(raw.slice(2), 'base64url').toString('utf8');
    if (/^https?:\/\//i.test(href)) return href;
    return u.href;
  } catch {
    return href;
  }
}

async function bingTop(query, limit = 10) {
  const url = `https://www.bing.com/search?setlang=ru&cc=RU&count=30&q=${encodeURIComponent(query)}`;
  const res = await fetch(url, {
    headers: { 'user-agent': UA, 'accept-language': 'ru-RU,ru;q=0.9', accept: 'text/html,*/*;q=0.8' },
    signal: AbortSignal.timeout(30000),
  });
  const html = await res.text();
  const rows = [];
  for (const block of html.split(/<li class="b_algo"/i).slice(1)) {
    const m = block.match(/<h2[^>]*>\s*<a[^>]+href="([^"]+)"/i);
    if (!m) continue;
    const link = decodeBingLink(m[1].replace(/&amp;/g, '&'));
    if (/^https?:/i.test(link)) rows.push(link);
  }
  return rows.slice(0, limit);
}

const queries = readFileSync(process.argv[2], 'utf8').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
const hostHits = new Map();
const perQuery = [];

for (const q of queries) {
  let rows = [];
  try {
    rows = await bingTop(q);
  } catch (e) {
    perQuery.push(`- ${q}: ОШИБКА ${e.message}`);
    continue;
  }
  const hosts = [];
  for (const u of rows) {
    try {
      const h = new URL(u).hostname.replace(/^www\./, '');
      if (/(^|\.)(bing|microsoft|msn|live)\.com$/.test(h)) continue;
      hosts.push(h);
      hostHits.set(h, (hostHits.get(h) ?? 0) + 1);
    } catch { /* skip */ }
  }
  perQuery.push(`- ${q}: ${rows.length} результатов → ${[...new Set(hosts)].join(', ')}`);
}

const ranked = [...hostHits.entries()].sort((a, b) => b[1] - a[1]);
const out = [
  '# Скан выдачи Bing: домены-кандидаты',
  '',
  `Запросов: ${queries.length}`,
  '',
  '## Частота попадания в топ',
  ...ranked.map(([h, c]) => `${String(c).padStart(3)} × ${h}`),
  '',
  '## По запросам',
  ...perQuery,
];

mkdirSync(dirname(process.argv[3]), { recursive: true });
writeFileSync(process.argv[3], out.join('\n'), 'utf8');
