// Ревизия 3: воспроизводимость сборки — поставляемая страница против сборки из текущего yaml.
// Поставляемый файл восстанавливается; снимок хешей до/после пишется рядом.
import { readFileSync, writeFileSync, copyFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';

const SHIPPED = 'build/sudebnyj-prikaz-otmena/index.html';
const BK = 'ontology/audit/refetch3/index.shipped.html';
const WATCH = [
  'ontology/nodes/sudebnyj-prikaz-otmena.yaml',
  'ontology/templates/vozrazhenie-sudebnyj-prikaz.md',
  'tools/build/build-node.mjs',
  'tools/build/smoke-test.mjs',
  'tools/legal/verify-node.mjs',
  'tools/legal/parse-calendar.mjs',
  'ontology/calendar/ru-nonworking.json',
  'ontology/schema.json',
  'build/sudebnyj-prikaz-otmena/index.html',
];
const sha = (rel) => createHash('sha256').update(readFileSync(rel)).digest('hex');
const snap = () => WATCH.map((f) => `${sha(f).slice(0, 16)}  ${new Date(statSync(f).mtimeMs).toISOString().slice(11, 19)}  ${f}`);

const before = snap();
copyFileSync(SHIPPED, BK);
const shipped = readFileSync(SHIPPED, 'utf8');
execFileSync(process.execPath, ['tools/build/build-node.mjs'], { stdio: 'ignore' });
const rebuilt = readFileSync(SHIPPED, 'utf8');
writeFileSync('ontology/audit/refetch3/index.rebuilt.html', rebuilt, 'utf8');
copyFileSync(BK, SHIPPED); // возвращаем как было
const after = snap();

const a = shipped.split('\n');
const b = rebuilt.split('\n');
const diffLines = [];
for (let i = 0; i < Math.max(a.length, b.length); i++) if (a[i] !== b[i]) diffLines.push(i + 1);
const detail = diffLines.slice(0, 12).map((n) => `  строка ${n}:\n    поставляемая: ${String(a[n - 1] ?? '(нет)').slice(0, 220)}\n    из yaml:      ${String(b[n - 1] ?? '(нет)').slice(0, 220)}`);

writeFileSync(
  'ontology/audit/refetch3/page-diff.txt',
  [
    '== снимок до проверки ==',
    ...before,
    '',
    '== снимок после проверки ==',
    ...after,
    '',
    `== сравнение ==`,
    `поставляемая: ${sha(BK).slice(0, 16)}, сборка из текущего yaml: ${sha('ontology/audit/refetch3/index.rebuilt.html').slice(0, 16)}`,
    `воспроизводится побайтово: ${shipped === rebuilt ? 'ДА' : 'НЕТ'}, различающихся строк: ${diffLines.length}`,
    ...detail,
  ].join('\n') + '\n',
  'utf8',
);
