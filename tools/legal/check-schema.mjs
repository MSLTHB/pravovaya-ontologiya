// Проверка узлов онтологии по ontology/schema.json без внешних зависимостей.
// Поддерживает используемые схемой ключевые слова: type, required, properties,
// additionalProperties, items, enum, minItems, minimum, pattern.
//   node tools/legal/check-schema.mjs
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { loadYaml } from '../build/yaml.mjs';

const ROOT = process.cwd();
const schema = JSON.parse(readFileSync(join(ROOT, 'ontology/schema.json'), 'utf8'));

function typeOk(value, type) {
  if (type === 'null') return value === null;
  if (Array.isArray(type)) return type.some((t) => typeOk(value, t));
  if (type === 'array') return Array.isArray(value);
  if (type === 'object') return value !== null && typeof value === 'object' && !Array.isArray(value);
  if (type === 'integer') return Number.isInteger(value);
  if (type === 'number') return typeof value === 'number' && Number.isFinite(value);
  return typeof value === type;
}

function validate(value, sch, path, errors) {
  if (!sch || typeof sch !== 'object') return;
  if (sch.type && !typeOk(value, sch.type)) {
    const actual = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
    errors.push(`${path}: ожидается тип ${JSON.stringify(sch.type)}, получено ${actual}`);
    return;
  }
  if (sch.enum && !sch.enum.includes(value)) {
    errors.push(`${path}: значение ${JSON.stringify(value)} не из ${JSON.stringify(sch.enum)}`);
  }
  if (sch.pattern && typeof value === 'string' && !new RegExp(sch.pattern).test(value)) {
    errors.push(`${path}: строка не соответствует шаблону ${sch.pattern}`);
  }
  if (typeof sch.minimum === 'number' && typeof value === 'number' && value < sch.minimum) {
    errors.push(`${path}: значение меньше ${sch.minimum}`);
  }
  if (Array.isArray(value)) {
    if (typeof sch.minItems === 'number' && value.length < sch.minItems) {
      errors.push(`${path}: элементов ${value.length}, нужно не меньше ${sch.minItems}`);
    }
    if (sch.items) value.forEach((item, i) => validate(item, sch.items, `${path}[${i}]`, errors));
  }
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    for (const key of sch.required ?? []) {
      if (!(key in value)) errors.push(`${path}: отсутствует обязательное поле «${key}»`);
    }
    for (const [key, v] of Object.entries(value)) {
      if (sch.properties && key in sch.properties) validate(v, sch.properties[key], `${path}.${key}`, errors);
      else if (sch.additionalProperties === false) errors.push(`${path}: лишнее поле «${key}»`);
    }
  }
}

const dir = join(ROOT, 'ontology/nodes');
const files = readdirSync(dir).filter((f) => f.endsWith('.yaml')).sort();
// Сначала загружаем все узлы: цели веток проверяются на существование среди id узлов.
const loaded = [];
for (const f of files) {
  const node = await loadYaml(readFileSync(join(dir, f), 'utf8'));
  const errors = [];
  validate(node, schema, f.replace(/\.yaml$/, ''), errors);
  const expected = f.replace(/\.yaml$/, '');
  if (node.id && node.id !== expected) errors.push(`id «${node.id}» не совпадает с именем файла «${f}»`);
  loaded.push({ f, node, errors });
}

const ids = new Set(loaded.map(({ node, f }) => node.id ?? f.replace(/\.yaml$/, '')));
for (const { f, node, errors } of loaded) {
  for (const [i, branch] of (node.branches ?? []).entries()) {
    if (branch?.to && !ids.has(branch.to)) {
      errors.push(`branches[${i}]: цель «${branch.to}» не найдена среди узлов (висячая ветка)`);
    }
  }
  for (const [i, dl] of (node.deadlines ?? []).entries()) {
    if (dl?.branch && !ids.has(dl.branch)) {
      errors.push(`deadlines[${i}]: ветка «${dl.branch}» не найдена среди узлов (висячая ветка)`);
    }
  }
}

let total = 0;
let bad = 0;
for (const { f, node, errors } of loaded) {
  total++;
  if (errors.length) {
    bad++;
    process.stdout.write(`\nФЕЙЛ ${f}\n` + errors.map((e) => `  - ${e}`).join('\n') + '\n');
  } else {
    process.stdout.write(`OK   ${f} · норм ${(node.legal_basis ?? []).length} · статус ${node.audit?.status}\n`);
  }
}
process.stdout.write(`\nсхема: узлов ${total}, ошибок ${bad} (проверены цели веток и сроков)\n`);
process.exit(bad ? 1 : 0);
