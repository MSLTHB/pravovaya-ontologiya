// Ревизия 3: ссылки на статьи 33 и 123 ГПК в оглавлении КонсультантПлюс (для проверки
// нового основания ветки «нарушение подсудности»).
import { writeFileSync } from 'node:fs';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
const res = await fetch('https://www.consultant.ru/document/cons_doc_LAW_39570/', {
  headers: { 'user-agent': UA, 'accept-language': 'ru-RU,ru;q=0.9' },
  signal: AbortSignal.timeout(30000),
});
const html = await res.text();
const rows = [];
for (const m of html.matchAll(/<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
  const text = m[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  if (!/Статья\s*(33|123|125)\b/.test(text)) continue;
  rows.push(`${text} → ${new URL(m[1], 'https://www.consultant.ru').href}`);
}
writeFileSync('ontology/audit/refetch3/consultant-toc-33-123.txt', `HTTP ${res.status}\n` + [...new Set(rows)].join('\n') + '\n', 'utf8');
