// Ревизия 2: проверка хешей артефактов, структуры узла и полноты цитат.
// Артефакты узла не изменяются. Результат → ontology/audit/refetch2/checks.txt
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { loadYaml } from '../../../tools/build/yaml.mjs';

mkdirSync('ontology/audit/refetch2', { recursive: true });
const out = [];
const schema = JSON.parse(readFileSync('ontology/schema.json', 'utf8'));
const node = await loadYaml(readFileSync('ontology/nodes/sudebnyj-prikaz-otmena.yaml', 'utf8'));

// 1. Структура по схеме
const problems = [];
const topKeys = Object.keys(schema.properties);
for (const k of schema.required) if (!(k in node)) problems.push(`нет обязательного ключа: ${k}`);
for (const k of Object.keys(node)) if (!topKeys.includes(k)) problems.push(`лишний ключ верхнего уровня: ${k}`);
if (!new RegExp(schema.properties.id.pattern).test(node.id)) problems.push('id не соответствует pattern');
if (!schema.properties.status.enum.includes(node.status)) problems.push('status вне enum');
const lbKeys = Object.keys(schema.properties.legal_basis.items.properties);
node.legal_basis.forEach((l, i) => {
  for (const r of schema.properties.legal_basis.items.required) if (!(l[r] ?? null)) problems.push(`legal_basis[${i}]: нет ${r}`);
  for (const k of Object.keys(l)) if (!lbKeys.includes(k)) problems.push(`legal_basis[${i}]: лишний ключ ${k}`);
});
const psKeys = Object.keys(schema.properties.procedural_sources.items.properties);
(node.procedural_sources ?? []).forEach((p, i) => {
  for (const r of schema.properties.procedural_sources.items.required) if (!(p[r] ?? null)) problems.push(`procedural_sources[${i}]: нет ${r}`);
  for (const k of Object.keys(p)) if (!psKeys.includes(k)) problems.push(`procedural_sources[${i}]: лишний ключ ${k}`);
});
const fdKeys = Object.keys(schema.properties.field_defs.items.properties);
node.field_defs.forEach((f, i) => {
  for (const r of schema.properties.field_defs.items.required) if (!(f[r] ?? null)) problems.push(`field_defs[${i}]: нет ${r}`);
  for (const k of Object.keys(f)) if (!fdKeys.includes(k)) problems.push(`field_defs[${i}]: лишний ключ ${k}`);
  if (!schema.properties.field_defs.items.properties.type.enum.includes(f.type)) problems.push(`field_defs[${i}]: type=${f.type}`);
});
out.push('== 1. Структура по schema.json ==');
out.push(problems.length ? problems.map((p) => ' ! ' + p).join('\n') : ' проблем не найдено');

// 2. Согласованность field_defs ↔ documents.fields ↔ шаблон
const ids = new Set(node.field_defs.map((f) => f.id));
const docFields = node.documents[0].fields;
for (const f of docFields) if (!ids.has(f)) problems.push(`documents.fields: ${f} нет в field_defs`);
for (const f of ids) if (!docFields.includes(f)) problems.push(`field_defs: ${f} не указано в documents.fields`);
const tmpl = readFileSync(node.documents[0].template, 'utf8');
const GENERATED = new Set(['poluchil_line']); // подставляет build-node.mjs
const placeholders = new Set([...tmpl.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]));
for (const p of placeholders) if (!ids.has(p) && !GENERATED.has(p)) problems.push(`шаблон: {{${p}}} не объявлено в field_defs`);
for (const f of ids) if (!placeholders.has(f) && f !== 'ne_poluchen') problems.push(`field_defs: ${f} не используется в шаблоне (кроме ne_poluchen — управляющее поле)`);
out.push('== 2. Поля формы ↔ шаблон ==');
out.push(problems.length ? ' (см. пункт 1)' : ' согласовано (в шаблоне есть {{poluchil_line}} — генерируемое поле)');

// 3. Хеши артефактов: yaml.source_sha256 против text_sha256 в шапке и против фактического тела
out.push('== 3. Хеши сохранённых артефактов ==');
for (const [i, l] of node.legal_basis.entries()) {
  const rel = l.source_artifact;
  if (!rel) { out.push(` [${i}] ${l.act} ст./п. ${l.article}: source_artifact не указан`); continue; }
  if (!existsSync(rel)) { out.push(` [${i}] ${rel}: ФАЙЛ НЕ НАЙДЕН`); continue; }
  const raw = readFileSync(rel, 'utf8');
  const m = raw.match(/^---\n([\s\S]*?)\n---\n/);
  const declared = (m?.[1].match(/text_sha256:\s*(\w+)/) || [])[1] ?? null;
  const body = m ? raw.slice(m[0].length) : raw;
  const computed = createHash('sha256').update(body).digest('hex');
  const yamlSha = l.source_sha256 ?? null;
  const okYaml = yamlSha && declared && yamlSha === declared;
  const okBody = declared === computed;
  out.push(` [${i}] ${l.act} ст./п. ${l.article} → ${rel}`);
  out.push(`      yaml=${(yamlSha ?? '—').slice(0, 16)} шапка=${(declared ?? '—').slice(0, 16)} тело=${computed.slice(0, 16)}  yaml==шапка: ${okYaml ? 'ДА' : 'НЕТ'}  шапка==тело: ${okBody ? 'ДА' : 'НЕТ'}`);
}
for (const [i, p] of (node.procedural_sources ?? []).entries()) {
  const rel = p.artifact;
  if (!rel || !existsSync(rel)) { out.push(` [proc ${i}] ${rel}: ФАЙЛ НЕ НАЙДЕН`); continue; }
  const raw = readFileSync(rel, 'utf8');
  const m = raw.match(/^---\n([\s\S]*?)\n---\n/);
  const declared = (m?.[1].match(/text_sha256:\s*(\w+)/) || [])[1] ?? null;
  const body = m ? raw.slice(m[0].length) : raw;
  const computed = createHash('sha256').update(body).digest('hex');
  out.push(` [proc ${i}] ${rel}: yaml=${(p.source_sha256 ?? '—').slice(0, 16)} шапка=${(declared ?? '—').slice(0, 16)} тело=${computed.slice(0, 16)}  yaml==шапка: ${p.source_sha256 === declared ? 'ДА' : 'НЕТ'}  шапка==тело: ${declared === computed ? 'ДА' : 'НЕТ'}`);
}

// 4. Полнота цитат: содержится ли цитата в артефакте и есть ли в артефакте продолжение нормы
out.push('== 4. Цитаты против артефактов (и проверка на усечение) ==');
const norm = (s) => String(s ?? '').replace(/[\u00a0\u202f\u2009]/g, ' ').replace(/[«»„“”"']/g, '"').replace(/[—–−]/g, '-').replace(/\s+/g, ' ').replace(/\s*"\s*/g, '"').trim();
for (const [i, l] of node.legal_basis.entries()) {
  const rel = l.source_artifact;
  if (!rel || !existsSync(rel)) continue;
  const raw = readFileSync(rel, 'utf8');
  const body = (raw.match(/^---\n[\s\S]*?\n---\n([\s\S]*)$/) || [, raw])[1];
  const t = norm(body);
  const q = norm(l.quote);
  const present = t.includes(q);
  let tailNote = '';
  if (present) {
    const idx = t.indexOf(q) + q.length;
    tailNote = ' после цитаты в артефакте ещё ' + (t.length - idx) + ' симв.';
    // ищем ближайшее продолжение той же нормы: текст сразу после цитаты до следующего абзацного обрыва
    const follow = t.slice(idx, idx + 160);
    if (follow.trim()) tailNote += ' | следующий фрагмент: «' + follow.trim().slice(0, 90) + '…»';
  }
  out.push(` [${i}] ст./п. ${l.article}: цитата найдена в артефакте: ${present ? 'ДА' : 'НЕТ'};${tailNote}`);
  out.push(`      цитата начинается: «${q.slice(0, 70)}…»`);
}

writeFileSync('ontology/audit/refetch2/checks.txt', out.join('\n') + '\n', 'utf8');
