// Ревизия 2: каждая цитата проверяется по НЕЗАВИСИМОМУ от основного источника тексту.
// Основной источник узла — КонсультантПлюс (для ГПК) и sudact (для ППВС 62).
// Независимая проверка: zakonrf.info (свежая загрузка этой ревизии) и sudact (для ГПК ст. 107).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { loadYaml } from '../../../tools/build/yaml.mjs';

const norm = (s) => String(s ?? '')
  .replace(/[\u00a0\u202f\u2009]/g, ' ')
  .replace(/[«»„“”"']/g, '"')
  .replace(/[—–−]/g, '-')
  .replace(/\(\s+/g, '(')
  .replace(/\s+\)/g, ')')
  .replace(/\s+([,.;:])/g, '$1')   // источники печатают «ГПК РФ , часть»
  .replace(/\s+/g, ' ')
  .replace(/\s*"\s*/g, '"')
  .trim();

const textOf = (rel) => {
  if (!existsSync(rel)) return null;
  const raw = readFileSync(rel, 'utf8');
  const m = raw.match(/^---\n[\s\S]*?\n---\n([\s\S]*)$/);
  return norm(m ? m[1] : raw);
};

const indep = {
  '128': ['ontology/audit/refetch/zakonrf-gpk-128.md', 'ontology/audit/refetch2/gpk107-zakonrf.md'],
  '107': ['ontology/audit/refetch2/gpk107-zakonrf.md', 'ontology/sources/gpk-107-sudact.md'],
  '129': ['ontology/audit/refetch/zakonrf-gpk-129.md', 'ontology/sources/gpk-129-sudact.md'],
  '62': ['ontology/audit/refetch2/plenum62-zakonrf.md'],
};

const node = await loadYaml(readFileSync('ontology/nodes/sudebnyj-prikaz-otmena.yaml', 'utf8'));
const out = [];
out.push('== Независимая перекрёстная проверка цитат (zakonrf.info / sudact) ==');
for (const [i, l] of node.legal_basis.entries()) {
  const isPlenum = /N 62/.test(l.act);
  const key = isPlenum ? '62' : String(l.article);
  const label = `${isPlenum ? 'ППВС 62 п.' : 'ГПК ст.'} ${l.article}${l.part ? ' ч. ' + l.part : ''}`;
  const q = norm(l.quote);
  const rows = [];
  for (const rel of indep[key] ?? []) {
    const t = textOf(rel);
    if (t === null) { rows.push(`${rel}: нет файла`); continue; }
    rows.push(`${rel}: ${t.includes(q) ? 'СОВПАДАЕТ ДОСЛОВНО' : 'не найдено'}`);
  }
  out.push(` [${i}] ${label} (${q.length} симв.)`);
  for (const r of rows) out.push('     ' + r);
}

// Специально: где в независимом тексте ст.107 стоит абзац о нерабочих днях
const t107 = textOf('ontology/audit/refetch2/gpk107-zakonrf.md');
if (t107) {
  const i = t107.indexOf('не включаются нерабочие дни');
  out.push('');
  out.push('== ст.107 ГПК (zakonrf, свежая загрузка): окружение абзаца о нерабочих днях ==');
  out.push(' ...' + t107.slice(Math.max(0, i - 320), i + 120) + '...');
}

// Специально: продолжение п.32, п.33, п.35 ППВС (то, что НЕ включено в цитаты узла)
const tp = textOf('ontology/audit/refetch2/plenum62-zakonrf.md');
if (tp) {
  out.push('');
  out.push('== ППВС 62: полные абзацы 32, 33, 35 (независимый текст), чтобы видеть невключённую часть ==');
  for (const [name, anchor] of [['32', 'Начало течения десятидневного срока'], ['33', 'В случае пропуска десятидневного срока'], ['35', 'Отмена судебного приказа является самостоятельным основанием']]) {
    const i = tp.indexOf(anchor);
    if (i < 0) { out.push(` п.${name}: не найден`); continue; }
    out.push(` --- п.${name} (первые 900 симв.) ---`);
    out.push('   ' + tp.slice(i, i + 900));
  }
}

writeFileSync('ontology/audit/refetch2/crosscheck.txt', out.join('\n') + '\n', 'utf8');
