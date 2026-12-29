// Ревизия 3: найти ссылку на ст. 135 ГПК (ст. 125 ссылается на её основания возвращения).
import { writeFileSync } from 'node:fs';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
const res = await fetch('https://www.consultant.ru/document/cons_doc_LAW_39570/', {
  headers: { 'user-agent': UA, 'accept-language': 'ru-RU,ru;q=0.9' },
  signal: AbortSignal.timeout(30000),
});
const html = await res.text();
const rows = [];
for (const m of html.matchAll(/<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
  const t = m[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  if (/Статья\s*135\b/.test(t)) rows.push(`${t} → ${new URL(m[1], 'https://www.consultant.ru').href}`);
}
writeFileSync('ontology/audit/refetch3/toc-135.txt', `HTTP ${res.status}\n` + [...new Set(rows)].join('\n') + '\n', 'utf8');
