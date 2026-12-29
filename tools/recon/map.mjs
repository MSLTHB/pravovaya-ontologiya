// Карта интентов: сопоставляет инвентарь запросов со страницами конкурентов,
// считает покрытие и находит пробелы (то, что не закрыто ни у кого).
//
//   node tools/recon/map.mjs <queries.jsonl> <pages.jsonl> <outDir>
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tokens } from './lib.mjs';

const [queriesPath, pagesPath, outDir] = process.argv.slice(2);
const readJsonl = (p) => readFileSync(p, 'utf8').split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l));

const queries = readJsonl(queriesPath);
const pages = readJsonl(pagesPath).filter((p) => p.title || p.h1);

const byDomain = new Map();
for (const p of pages) {
  const d = p.domain ?? '(unknown)';
  if (!byDomain.has(d)) byDomain.set(d, []);
  byDomain.get(d).push(p);
}

// совпадение запроса со страницей: по значимым словам в title/h1/url
const haystack = pages.map((p) => ({
  p,
  words: new Set(tokens(`${p.title} ${p.h1} ${p.url}`)),
}));

function matchQuery(q) {
  const qw = tokens(q).filter((w) => w.length >= 5);
  if (!qw.length) return [];
  const hits = [];
  for (const h of haystack) {
    let hit = 0;
    for (const w of qw) {
      for (const hw of h.words) {
        if (hw.startsWith(w.slice(0, Math.max(5, w.length - 2)))) { hit++; break; }
      }
    }
    if (hit >= Math.max(2, Math.ceil(qw.length * 0.6))) hits.push(h.p);
  }
  return hits;
}

const rows = queries.map((q) => {
  const hits = matchQuery(q.query);
  const domains = [...new Set(hits.map((h) => h.domain ?? '(unknown)'))];
  return {
    query: q.query,
    demand_score: q.demand_score,
    engines: q.engines.join('+'),
    best_pos: q.best_pos,
    pages_covering: hits.length,
    domains_covering: domains,
    example_url: hits[0]?.url ?? '',
    gap: hits.length === 0,
  };
});

rows.sort((a, b) => b.demand_score - a.demand_score);

mkdirSync(outDir, { recursive: true });
writeFileSync(
  join(outDir, 'intents.csv'),
  ['query;demand_score;engines;best_pos;pages_covering;domains;gap;example_url']
    .concat(rows.map((r) => [r.query, r.demand_score, r.engines, r.best_pos, r.pages_covering, r.domains_covering.join('|'), r.gap ? 'GAP' : '', r.example_url].join(';')))
    .join('\n'),
  'utf8',
);

const domainStats = [...byDomain.entries()]
  .map(([domain, list]) => ({
    domain,
    pages: list.length,
    with_forms: list.filter((p) => p.forms > 0).length,
    with_generator: list.filter((p) => p.has_generator).length,
    with_payment: list.filter((p) => p.has_payment).length,
    with_download: list.filter((p) => p.has_download).length,
    cpa: [...new Set(list.flatMap((p) => p.cpa_markers ?? []))].join(','),
    schema: [...new Set(list.flatMap((p) => p.schema_types ?? []))].slice(0, 6).join(','),
    avg_text: Math.round(list.reduce((s, p) => s + (p.text_chars ?? 0), 0) / list.length),
  }))
  .sort((a, b) => b.pages - a.pages);

const gaps = rows.filter((r) => r.gap);
const report = [
  '# Разведка конкурентов: карта интентов (без ключей)',
  '',
  `- запросов в инвентаре: ${queries.length} (из подсказок Яндекса, Google и DuckDuckGo)`,
  `- страниц конкурентов разобрано: ${pages.length} на ${byDomain.size} доменах`,
  `- пробелов (запрос не закрыт ни одной страницей): ${gaps.length}`,
  '',
  '## Конкуренты: чем занимаются',
  '',
  '| Домен | Страниц | Формы | Генератор/инструмент | Оплата/заявка | Скачать | Реклама | Schema | Текст, симв. |',
  '|---|---|---|---|---|---|---|---|---|',
  ...domainStats.map((d) =>
    `| ${d.domain} | ${d.pages} | ${d.with_forms} | ${d.with_generator} | ${d.with_payment} | ${d.with_download} | ${d.cpa || '—'} | ${d.schema || '—'} | ${d.avg_text} |`),
  '',
  '## Топ интентов по прокси спроса',
  '',
  '| Запрос | Прокси спроса | Движки | Позиция | Покрытий | Домены |',
  '|---|---|---|---|---|---|',
  ...rows.slice(0, 30).map((r) =>
    `| ${r.query} | ${r.demand_score} | ${r.engines} | ${r.best_pos} | ${r.pages_covering} | ${r.domains_covering.slice(0, 3).join(', ') || '—'} |`),
  '',
  '## Пробелы: спрос есть, страницы нет ни у кого',
  '',
  ...(gaps.length
    ? gaps.slice(0, 40).map((r) => `- (${r.demand_score}) ${r.query}`)
    : ['- пробелов не найдено: инвентарь закрыт разобранными страницами']),
  '',
  '> Прокси спроса — не частотность. Это порядок в подсказках (движок сортирует по популярности),',
  '> число движков, где запрос встречается, и глубина автодополнения. Абсолютные цифры Wordstat',
  '> для планирования не нужны: важны порядок приоритетов и пробелы покрытия.',
];

writeFileSync(join(outDir, 'report.md'), report.join('\n'), 'utf8');
process.stdout.write(`intents=${rows.length} gaps=${gaps.length} domains=${byDomain.size} pages=${pages.length}\n`);
