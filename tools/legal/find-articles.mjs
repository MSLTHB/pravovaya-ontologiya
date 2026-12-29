// Находит ссылки на конкретные статьи в оглавлении правового источника.
//   node tools/legal/find-articles.mjs <outPath>
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { get, decodeEntities } from '../recon/lib.mjs';

const indexes = [
  ['consultant-gpk', 'https://www.consultant.ru/document/cons_doc_LAW_39570/'],
  ['sudact-gpk', 'https://sudact.ru/law/gpk-rf/'],
];

// Что искать в оглавлении: по умолчанию статьи о приказном производстве,
// можно передать свой шаблон аргументом: node find-articles.mjs <out> "Статья 10[0-9]"
const pattern = process.argv[3] ?? 'Статья\\s*(12[0-9]|130)\\b';
const rx = new RegExp(pattern);

const out = [];
for (const [name, url] of indexes) {
  try {
    const { status, body } = await get(url, { timeout: 30000 });
    out.push(`## ${name} — HTTP ${status}, ${body.length} байт`);
    const seen = new Set();
    for (const m of body.matchAll(/<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
      const text = decodeEntities(m[2].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
      if (!rx.test(text)) continue;
      const href = new URL(m[1], url).href;
      const key = text + '|' + href;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(`   ${text} → ${href}`);
    }
    out.push('');
  } catch (e) {
    out.push(`## ${name} — ОШИБКА: ${e.message}\n`);
  }
}

mkdirSync(dirname(process.argv[2]), { recursive: true });
writeFileSync(process.argv[2], out.join('\n'), 'utf8');
