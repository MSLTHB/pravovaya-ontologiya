// Ревизия 2, уточнённая сверка цитат с сохранёнными артефактами.
// Отличие от checks.mjs: нормализуются пробелы внутри скобок (источники печатают «( статья 128»),
// и приводится фрагмент текста СРАЗУ ПОСЛЕ цитаты — чтобы видеть, не обрезана ли норма.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { loadYaml } from '../../../tools/build/yaml.mjs';

const norm = (s) => String(s ?? '')
  .replace(/[\u00a0\u202f\u2009]/g, ' ')
  .replace(/[«»„“”"']/g, '"')
  .replace(/[—–−]/g, '-')
  .replace(/\(\s+/g, '(')
  .replace(/\s+\)/g, ')')
  .replace(/\s+/g, ' ')
  .replace(/\s*"\s*/g, '"')
  .trim();

const node = await loadYaml(readFileSync('ontology/nodes/sudebnyj-prikaz-otmena.yaml', 'utf8'));
const out = [];

for (const [i, l] of node.legal_basis.entries()) {
  const rel = l.source_artifact;
  const label = `${l.act.match(/N 62/) ? 'ППВС 62 п.' : 'ГПК ст.'} ${l.article}${l.part ? ' ч. ' + l.part : ''}`;
  out.push(`===== [${i}] ${label} → ${rel}`);
  if (!rel || !existsSync(rel)) { out.push('  артефакт не найден'); continue; }
  const raw = readFileSync(rel, 'utf8');
  const body = (raw.match(/^---\n[\s\S]*?\n---\n([\s\S]*)$/) || [, raw])[1];
  const t = norm(body);
  const q = norm(l.quote);
  const idx = t.indexOf(q);
  out.push(`  цитата найдена целиком: ${idx >= 0 ? 'ДА' : 'НЕТ'} (длина ${q.length} симв.)`);
  if (idx < 0) {
    // ищем по голове, чтобы понять, где расхождение
    const head = q.slice(0, 60);
    const hi = t.indexOf(head);
    out.push(`  голова цитаты найдена на позиции: ${hi}`);
    if (hi >= 0) {
      out.push(`  в артефакте: «${t.slice(hi, hi + q.length + 120)}»`);
      out.push(`  в узле:     «${q}»`);
    }
    continue;
  }
  const after = t.slice(idx + q.length, idx + q.length + 220);
  out.push(`  СРАЗУ ПОСЛЕ ЦИТАТЫ в артефакте: «${after.trim()}»`);
  const before = t.slice(Math.max(0, idx - 90), idx);
  out.push(`  перед цитатой: «${before.trim()}»`);
}

writeFileSync('ontology/audit/refetch2/quotes.txt', out.join('\n') + '\n', 'utf8');
