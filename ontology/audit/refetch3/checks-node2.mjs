// Узел 2: структура по schema.json, хеши артефактов, полнота цитат.
// Результат → ontology/audit/refetch3/checks-node2.txt
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { loadYaml } from '../../../tools/build/yaml.mjs';

const NODE = 'ontology/nodes/sudebnyj-prikaz-vosstanovlenie-sroka.yaml';
const out = [];
const schema = JSON.parse(readFileSync('ontology/schema.json', 'utf8'));
const node = await loadYaml(readFileSync(NODE, 'utf8'));

const norm = (s) => String(s ?? '')
  .replace(/[\u00a0\u202f\u2009]/g, ' ').replace(/[«»„“”"']/g, '"').replace(/[—–−]/g, '-')
  .replace(/\(\s+/g, '(').replace(/\s+\)/g, ')').replace(/\s+([,.;:])/g, '$1')
  .replace(/\s+/g, ' ').replace(/\s*"\s*/g, '"').trim();

out.push(`== узел: ${node.id} (${node.legal_basis.length} норм, ${node.field_defs.length} полей, ${node.steps.length} шагов, ${node.branches.length} веток)`);

// 1. структура
const problems = [];
const topKeys = Object.keys(schema.properties);
for (const k of schema.required) if (!(k in node)) problems.push(`нет обязательного ключа: ${k}`);
for (const k of Object.keys(node)) if (!topKeys.includes(k)) problems.push(`лишний ключ верхнего уровня: ${k}`);
const lbKeys = Object.keys(schema.properties.legal_basis.items.properties);
node.legal_basis.forEach((l, i) => {
  for (const r of schema.properties.legal_basis.items.required) if (!(l[r] ?? null)) problems.push(`legal_basis[${i}]: нет ${r}`);
  for (const k of Object.keys(l)) if (!lbKeys.includes(k)) problems.push(`legal_basis[${i}]: лишний ключ ${k}`);
});
const dlKeys = Object.keys(schema.properties.deadlines.items.properties);
node.deadlines.forEach((d, i) => { for (const k of Object.keys(d)) if (!dlKeys.includes(k)) problems.push(`deadlines[${i}]: лишний ключ ${k}`); });
const brKeys = Object.keys(schema.properties.branches.items.properties);
node.branches.forEach((b, i) => { for (const k of Object.keys(b)) if (!brKeys.includes(k)) problems.push(`branches[${i}]: лишний ключ ${k}`); });
out.push('== 1. Структура по schema.json ==');
out.push(problems.length ? problems.map((p) => ' ! ' + p).join('\n') : ' проблем не найдено');

// 2. поля ↔ шаблон
const ids = new Set(node.field_defs.map((f) => f.id));
const docFields = node.documents[0].fields;
const fp = [];
for (const f of docFields) if (!ids.has(f)) fp.push(`documents.fields: ${f} нет в field_defs`);
for (const f of ids) if (!docFields.includes(f)) fp.push(`field_defs: ${f} нет в documents.fields`);
const tmpl = readFileSync(node.documents[0].template, 'utf8');
const GENERATED = new Set(['poluchil_line', 'propusk_block']);
const ph = new Set([...tmpl.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]));
for (const p of ph) if (!ids.has(p) && !GENERATED.has(p)) fp.push(`шаблон: {{${p}}} не объявлено в field_defs`);
for (const f of ids) if (!ph.has(f)) fp.push(`field_defs: ${f} не используется в шаблоне`);
out.push('== 2. Поля формы ↔ шаблон ==');
out.push(fp.length ? fp.map((p) => ' ! ' + p).join('\n') : ' согласовано');

// 3. хеши
const bodyExact = (rel) => { const raw = readFileSync(rel, 'utf8'); const m = raw.match(/^---\r?\n[\s\S]*?\r?\n---\r?\n([\s\S]*)$/); return m ? m[1] : raw; };
const bodyCanon = (rel) => bodyExact(rel).replace(/\r\n/g, '\n').trim();
const sha = (s) => createHash('sha256').update(s, 'utf8').digest('hex');
out.push('== 3. Хеши артефактов ==');
node.legal_basis.forEach((l, i) => {
  const rel = l.source_artifact;
  if (!rel || !existsSync(rel)) { out.push(` [${i}] ${rel}: НЕ НАЙДЕН`); return; }
  const raw = readFileSync(rel, 'utf8');
  const declared = (raw.match(/text_sha256:\s*([0-9a-f]+)/) ?? [])[1] ?? '—';
  const canon = sha(bodyCanon(rel));
  const exact = sha(bodyExact(rel));
  out.push(` [${String(i).padStart(2)}] ${/N 62/.test(l.act) ? 'ППВС п.' : 'ГПК ст.'} ${l.article}${l.part ? ' ч.' + l.part : ''} · ${l.edition ?? '—'}`);
  out.push(`      yaml=${(l.source_sha256 ?? '—').slice(0, 16)} шапка=${declared.slice(0, 16)} канон=${canon.slice(0, 16)} точное=${exact.slice(0, 16)} → yaml==шапка:${l.source_sha256 === declared ? 'ДА' : 'НЕТ'} yaml==канон:${l.source_sha256 === canon ? 'ДА' : 'НЕТ'}`);
});

// 4. цитаты
out.push('== 4. Цитаты против артефактов ==');
node.legal_basis.forEach((l, i) => {
  const rel = l.source_artifact;
  if (!rel || !existsSync(rel)) return;
  const t = norm(bodyCanon(rel));
  const q = norm(l.quote);
  const idx = t.indexOf(q);
  const label = `${/N 62/.test(l.act) ? 'ППВС п.' : 'ГПК ст.'} ${l.article}${l.part ? ' ч.' + l.part : ''}`;
  if (idx < 0) {
    out.push(` [${i}] ${label}: ЦИТАТА НЕ НАЙДЕНА (голова на позиции ${t.indexOf(q.slice(0, 60))})`);
  } else {
    out.push(` [${i}] ${label}: найдена целиком (${q.length} симв.). Следом: «${t.slice(idx + q.length, idx + q.length + 80).trim()}»`);
  }
});

// 5. календарь/срок в собранной странице
const page = readFileSync('build/sudebnyj-prikaz-vosstanovlenie-sroka/index.html', 'utf8');
const m = page.match(/var CAL_DATES = (\[[^\]]*\]);/);
const emb = m ? JSON.parse(m[1]) : [];
out.push('== 5. Календарь в узле 2 ==');
out.push(` calendar.years=${JSON.stringify(node.calendar?.years)}, дат встроено=${emb.length}, 31.12.2026 внутри: ${emb.includes('2026-12-31') ? 'ДА' : 'НЕТ'}`);
out.push(` deadlines[0].term="${node.deadlines[0].term}", start_field=${node.deadlines[0].start_field ?? '—'}`);
out.push(` в собранной странице START_FIELD=${(page.match(/var START_FIELD = ([^;]+);/) ?? [, '—'])[1]}, DAYS=${(page.match(/var DAYS = (\d+);/) ?? [, '—'])[1]}`);

writeFileSync('ontology/audit/refetch3/checks-node2.txt', out.join('\n') + '\n', 'utf8');
