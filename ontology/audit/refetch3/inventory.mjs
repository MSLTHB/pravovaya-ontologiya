// Ревизия 3: инвентаризация текущего узла — все нормы, поля и шаги (для привязки выводов к версии).
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { loadYaml } from '../../../tools/build/yaml.mjs';

const rel = 'ontology/nodes/sudebnyj-prikaz-otmena.yaml';
const node = await loadYaml(readFileSync(rel, 'utf8'));
const page = readFileSync('build/sudebnyj-prikaz-otmena/index.html', 'utf8');
const rebuilt = readFileSync('ontology/audit/refetch3/index.rebuilt.html', 'utf8');

const out = [];
out.push(`yaml sha256: ${createHash('sha256').update(readFileSync(rel)).digest('hex')}`);
out.push(`поставляемая страница sha256: ${createHash('sha256').update(readFileSync('build/sudebnyj-prikaz-otmena/index.html')).digest('hex')}`);
out.push(`сборка из yaml sha256: ${createHash('sha256').update(readFileSync('ontology/audit/refetch3/index.rebuilt.html')).digest('hex')}`);
out.push('');
out.push(`норм в узле: ${node.legal_basis.length}`);
node.legal_basis.forEach((l, i) => {
  const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return String(u); } };
  const inPage = page.includes(l.quote.slice(0, 60).replace(/\s+/g, ' ')) || page.replace(/\s+/g, ' ').includes(l.quote.replace(/\s+/g, ' ').slice(0, 60));
  out.push(` [${String(i).padStart(2)}] ${/N 62/.test(l.act) ? 'ППВС п.' : 'ГПК ст.'} ${l.article}${l.part ? ' ч.' + l.part : ''} · ${l.edition ?? '—'} · ${host(l.source_url)}${l.cross_check_url ? ' + ' + host(l.cross_check_url) : ''}${l.official_url ? ' + официальная' : ''} · в поставляемой странице: ${inPage ? 'есть' : 'НЕТ'}`);
});
out.push('');
out.push(`полей формы: ${node.field_defs.length} → ${node.field_defs.map((f) => f.id + (f.required === false ? '(необяз)' : '')).join(', ')}`);
out.push(`шагов: ${node.steps.length}, веток: ${node.branches.length}, процедурных источников: ${(node.procedural_sources ?? []).length}`);
out.push(`календарь: source=${node.calendar?.source}, years=${JSON.stringify(node.calendar?.years)}, holidays=${JSON.stringify(node.calendar?.holidays)}`);
out.push(`статус аудита: ${node.audit?.status}`);
out.push('');
out.push('== ветки ==');
for (const b of node.branches) out.push(` · ${b.when} → ${b.to}${b.basis ? ' (' + b.basis + ')' : ' — БЕЗ ОСНОВАНИЯ'}`);

writeFileSync('ontology/audit/refetch3/inventory.txt', out.join('\n') + '\n', 'utf8');
