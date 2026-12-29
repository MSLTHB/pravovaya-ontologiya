// Ревизия 3: структура, хеши (точное тело и «каноническая» форма), полнота всех цитат.
// Артефакты узла не изменяются. Результат → ontology/audit/refetch3/checks.txt
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { loadYaml } from '../../../tools/build/yaml.mjs';

mkdirSync('ontology/audit/refetch3', { recursive: true });
const out = [];
const schema = JSON.parse(readFileSync('ontology/schema.json', 'utf8'));
const node = await loadYaml(readFileSync('ontology/nodes/sudebnyj-prikaz-otmena.yaml', 'utf8'));

const norm = (s) => String(s ?? '')
  .replace(/[\u00a0\u202f\u2009]/g, ' ').replace(/[«»„“”"']/g, '"').replace(/[—–−]/g, '-')
  .replace(/\(\s+/g, '(').replace(/\s+\)/g, ')').replace(/\s+([,.;:])/g, '$1')
  .replace(/\s+/g, ' ').replace(/\s*"\s*/g, '"').trim();

// ---------- 1. структура ----------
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
const fdKeys = Object.keys(schema.properties.field_defs.items.properties);
node.field_defs.forEach((f, i) => {
  for (const r of schema.properties.field_defs.items.required) if (!(f[r] ?? null)) problems.push(`field_defs[${i}]: нет ${r}`);
  for (const k of Object.keys(f)) if (!fdKeys.includes(k)) problems.push(`field_defs[${i}]: лишний ключ ${k}`);
  if (!schema.properties.field_defs.items.properties.type.enum.includes(f.type)) problems.push(`field_defs[${i}]: type=${f.type}`);
});
const brKeys = Object.keys(schema.properties.branches.items.properties);
(node.branches ?? []).forEach((b, i) => {
  for (const r of schema.properties.branches.items.required) if (!(b[r] ?? null)) problems.push(`branches[${i}]: нет ${r}`);
  for (const k of Object.keys(b)) if (!brKeys.includes(k)) problems.push(`branches[${i}]: лишний ключ ${k}`);
});
const calKeys = Object.keys(schema.properties.calendar.properties);
for (const k of Object.keys(node.calendar ?? {})) if (!calKeys.includes(k)) problems.push(`calendar: лишний ключ ${k}`);
out.push('== 1. Структура по schema.json ==');
out.push(problems.length ? problems.map((p) => ' ! ' + p).join('\n') : ' проблем не найдено');

// ---------- 2. поля ↔ шаблон ----------
const ids = new Set(node.field_defs.map((f) => f.id));
const docFields = node.documents[0].fields;
const fieldProblems = [];
for (const f of docFields) if (!ids.has(f)) fieldProblems.push(`documents.fields: ${f} нет в field_defs`);
for (const f of ids) if (!docFields.includes(f)) fieldProblems.push(`field_defs: ${f} нет в documents.fields`);
const tmpl = readFileSync(node.documents[0].template, 'utf8');
const GENERATED = new Set(['poluchil_line', 'propusk_block']);
const placeholders = new Set([...tmpl.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]));
for (const p of placeholders) if (!ids.has(p) && !GENERATED.has(p)) fieldProblems.push(`шаблон: {{${p}}} не объявлено в field_defs`);
for (const f of ids) if (!placeholders.has(f) && !['ne_poluchen', 'prichina', 'prilozheniya'].includes(f)) fieldProblems.push(`field_defs: ${f} нет в шаблоне`);
out.push('== 2. Поля формы ↔ шаблон ↔ генератор ==');
out.push(fieldProblems.length ? fieldProblems.map((p) => ' ! ' + p).join('\n') : ' согласовано');

// ---------- 3. хеши: точное тело и каноническая форма ----------
const bodyExact = (rel) => { const raw = readFileSync(rel, 'utf8'); const m = raw.match(/^---\r?\n[\s\S]*?\r?\n---\r?\n([\s\S]*)$/); return m ? m[1] : raw; };
const bodyCanon = (rel) => bodyExact(rel).replace(/\r\n/g, '\n').trim();
const sha = (s) => createHash('sha256').update(s, 'utf8').digest('hex');
out.push('== 3. Хеши артефактов: точное тело / каноническая форма (LF+trim) против шапки и узла ==');
const allArtifacts = [
  ...node.legal_basis.map((l, i) => [`legal_basis[${i}] ${l.article}${l.part ? ' ч.' + l.part : ''}`, l]),
  ...(node.procedural_sources ?? []).map((p, i) => [`procedural[${i}] ${p.id}`, p]),
];
for (const [label, rec] of allArtifacts) {
  const rel = rec.source_artifact ?? rec.artifact;
  if (!rel || !existsSync(rel)) { out.push(` ${label}: артефакт не найден (${rel})`); continue; }
  const raw = readFileSync(rel, 'utf8');
  const declared = (raw.match(/text_sha256:\s*([0-9a-f]+)/) ?? [])[1] ?? '—';
  const exact = sha(bodyExact(rel));
  const canon = sha(bodyCanon(rel));
  const yaml = rec.source_sha256 ?? '—';
  const crlf = /\r\n/.test(raw);
  out.push(` ${label} → ${rel}`);
  out.push(`    шапка=${declared.slice(0, 16)} yaml=${yaml.slice(0, 16)} точное=${exact.slice(0, 16)} канон=${canon.slice(0, 16)}${crlf ? ' [CRLF]' : ''}`);
  out.push(`    yaml==шапка:${yaml === declared ? 'ДА' : 'НЕТ'}  yaml==канон:${yaml === canon ? 'ДА' : 'НЕТ'}  yaml==точное:${yaml === exact ? 'ДА' : 'НЕТ'}  шапка==точное:${declared === exact ? 'ДА' : 'НЕТ'}  шапка==канон:${declared === canon ? 'ДА' : 'НЕТ'}`);
}

// ---------- 4. цитаты: найдена ли и есть ли продолжение нормы ----------
out.push('== 4. Цитаты против артефактов и продолжение нормы ==');
for (const [i, l] of node.legal_basis.entries()) {
  const rel = l.source_artifact;
  if (!rel || !existsSync(rel)) { out.push(` [${i}] артефакт не найден`); continue; }
  const t = norm(bodyCanon(rel));
  const q = norm(l.quote);
  const idx = t.indexOf(q);
  const label = `${/N 62/.test(l.act) ? 'ППВС п.' : 'ГПК ст.'} ${l.article}${l.part ? ' ч.' + l.part : ''}`;
  if (idx < 0) {
    const hi = t.indexOf(q.slice(0, 60));
    out.push(` [${i}] ${label}: ЦИТАТА НЕ НАЙДЕНА (голова на позиции ${hi})`);
    if (hi >= 0) out.push(`      в артефакте: «${t.slice(hi, hi + q.length + 60)}»`);
  } else {
    const after = t.slice(idx + q.length, idx + q.length + 90).trim();
    out.push(` [${i}] ${label}: найдена целиком (${q.length} симв.). Следом: «${after}»`);
  }
}

// ---------- 5. календарь в собранной странице ----------
out.push('== 5. Календарь ==');
const cal = JSON.parse(readFileSync('ontology/calendar/ru-nonworking.json', 'utf8'));
const covered = (node.calendar?.years ?? []).map(String);
const calDates = (cal.dates ?? []).filter((d) => covered.some((y) => d.startsWith(y)));
out.push(` calendar.years=${JSON.stringify(covered)}, calendar.holidays=${JSON.stringify(node.calendar?.holidays)}, дат в JSON=${cal.dates.length}, из них покрытых=${calDates.length}`);
const page = readFileSync('build/sudebnyj-prikaz-otmena/index.html', 'utf8');
const m = page.match(/var CAL_DATES = (\[[^\]]*\]);/);
const embedded = m ? JSON.parse(m[1]) : [];
out.push(` встроено в страницу: ${embedded.length} дат; совпадает с JSON: ${JSON.stringify(embedded) === JSON.stringify(calDates) ? 'ДА' : 'НЕТ'}`);
out.push(` 31.12.2026 нерабочий в календаре: ${cal.dates.includes('2026-12-31') ? 'ДА' : 'НЕТ'}; встроено: ${embedded.includes('2026-12-31') ? 'ДА' : 'НЕТ'}`);

writeFileSync('ontology/audit/refetch3/checks.txt', out.join('\n') + '\n', 'utf8');
