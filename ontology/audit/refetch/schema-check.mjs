// Структурная проверка узла против ontology/schema.json (ajv в проекте не установлен,
// поэтому проверяются required-поля, дополнительные ключи, enum и pattern — то,
// что реально может заблокировать публикацию). Артефакт не изменяется.
import { readFileSync, writeFileSync } from 'node:fs';
import { loadYaml } from '../../../tools/build/yaml.mjs';

const schema = JSON.parse(readFileSync('ontology/schema.json', 'utf8'));
const node = await loadYaml(readFileSync('ontology/nodes/sudebnyj-prikaz-otmena.yaml', 'utf8'));
const problems = [];
const topKeys = Object.keys(schema.properties);
for (const k of schema.required) if (!(k in node)) problems.push(`нет обязательного ключа: ${k}`);
for (const k of Object.keys(node)) if (!topKeys.includes(k)) problems.push(`лишний ключ верхнего уровня: ${k}`);
if (!new RegExp(schema.properties.id.pattern).test(node.id)) problems.push('id не соответствует pattern');
if (!schema.properties.status.enum.includes(node.status)) problems.push('status вне enum');
const lbKeys = Object.keys(schema.properties.legal_basis.items.properties);
for (const [i, l] of node.legal_basis.entries()) {
  for (const r of schema.properties.legal_basis.items.required) if (!(l[r] ?? null)) problems.push(`legal_basis[${i}]: нет ${r}`);
  for (const k of Object.keys(l)) if (!lbKeys.includes(k)) problems.push(`legal_basis[${i}]: лишний ключ ${k}`);
}
for (const [i, f] of node.field_defs.entries()) {
  if (!schema.properties.field_defs.items.properties.type.enum.includes(f.type)) problems.push(`field_defs[${i}]: type=${f.type} вне enum`);
}
const ids = new Set(node.field_defs.map((f) => f.id));
for (const d of node.documents) for (const f of d.fields) if (!ids.has(f)) problems.push(`documents: поле ${f} не объявлено в field_defs`);
const tmpl = readFileSync(node.documents[0].template, 'utf8');
const placeholders = new Set([...tmpl.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]));
for (const p of placeholders) if (!ids.has(p)) problems.push(`шаблон: {{${p}}} не объявлено в field_defs`);
for (const f of ids) if (!placeholders.has(f)) problems.push(`field_defs: ${f} не используется в шаблоне`);

writeFileSync(
  'ontology/audit/refetch/schema-check.txt',
  `узел: ${node.id}\nпроверено полей field_defs: ${node.field_defs.length}, записей legal_basis: ${node.legal_basis.length}\n` +
    (problems.length ? 'ПРОБЛЕМЫ:\n' + problems.map((p) => ' - ' + p).join('\n') : 'структурных проблем не найдено') + '\n',
  'utf8',
);
