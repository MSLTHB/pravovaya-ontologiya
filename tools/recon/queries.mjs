// Инвентарь запросов без Wordstat: подсказки Яндекса, Google и DuckDuckGo.
// Даёт реальные формулировки людей + прокси спроса (позиция в подсказке, глубина, число движков).
//
//   node tools/recon/queries.mjs <seedsFile.txt> <out.jsonl>
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { pool, suggestYandex, suggestGoogle, suggestDdg } from './lib.mjs';

const ALPHABET = 'абвгдежзиклмнопрстуфхцчшщэюя'.split('');

const [seedsFile, outPath] = process.argv.slice(2);
const seeds = readFileSync(seedsFile, 'utf8').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);

/** query -> { engines:Set, bestPos:number, depth:number, parents:Set } */
const acc = new Map();
function add(rawQuery, engine, pos, depth, parent) {
  // Яндекс отдаёт подсказки Алисы с префиксом «Алиса AI ⋅ …» — это не поисковый запрос.
  const query = String(rawQuery).replace(/^\s*(Алиса\s*AI|Alisa\s*AI)\s*[⋅·•]\s*/i, '').trim();
  const key = query.toLowerCase().trim();
  if (key.length < 3) return;
  let rec = acc.get(key);
  if (!rec) {
    rec = { query: query.trim(), engines: new Set(), bestPos: 99, depth: 0, parents: new Set() };
    acc.set(key, rec);
  }
  rec.engines.add(engine);
  rec.bestPos = Math.min(rec.bestPos, pos);
  rec.depth = Math.max(rec.depth, depth);
  if (parent) rec.parents.add(parent);
}

async function ask(part) {
  const out = [];
  for (const [engine, fn] of [['yandex', suggestYandex], ['google', suggestGoogle], ['ddg', suggestDdg]]) {
    try {
      const list = await fn(part);
      list.forEach((q, i) => out.push({ engine, q, pos: i + 1 }));
    } catch { /* движок недоступен — не блокирует остальные */ }
  }
  return out;
}

// Уровень 1: базовые подсказки по каждому seed.
const base = await pool(seeds, 3, async (seed) => {
  const rows = await ask(seed);
  rows.forEach((r) => add(r.q, r.engine, r.pos, 1, seed));
  return rows;
});

// Уровень 2: вложенные подсказки (длинные хвосты) по самым популярным формулировкам.
const level2Seeds = [...acc.values()]
  .sort((a, b) => a.bestPos - b.bestPos)
  .slice(0, 18)
  .map((r) => r.query);

await pool(level2Seeds, 3, async (parent) => {
  const rows = await ask(parent);
  rows.forEach((r) => add(r.q, r.engine, r.pos, 2, parent));
  return rows;
});

// Уровень 3: алфавитное расширение двух главных seed — вытаскивает то, что не видно в топе подсказок.
for (const seed of seeds.slice(0, 2)) {
  await pool(ALPHABET, 4, async (letter) => {
    try {
      const list = await suggestYandex(`${seed} ${letter}`);
      list.forEach((q, i) => add(q, 'yandex', i + 1, 3, seed));
    } catch { /* пропускаем букву */ }
    return null;
  });
}

const rows = [...acc.values()].map((r) => ({
  query: r.query,
  engines: [...r.engines].sort(),
  engine_count: r.engines.size,
  best_pos: r.bestPos,
  depth: r.depth,
  parents: [...r.parents].slice(0, 3),
  // прокси спроса: чем выше в подсказке, чем больше движков и чем глубже уровень — тем популярнее ниша
  demand_score: Number(
    ((4 - Math.min(r.bestPos, 10) / 3) + r.engines.size * 1.5 + r.depth * 0.5).toFixed(2),
  ),
}));

rows.sort((a, b) => b.demand_score - a.demand_score);

mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, rows.map((r) => JSON.stringify(r)).join('\n') + '\n', 'utf8');

const uniq = rows.length;
process.stdout.write(`queries: ${uniq} (seeds ${seeds.length}, level2 ${level2Seeds.length})\n`);
