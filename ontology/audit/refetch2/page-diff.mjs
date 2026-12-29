// Ревизия 2: сборка из текущего yaml vs поставляемая страница — что именно разошлось.
// Поставляемый файл восстанавливается после проверки.
import { readFileSync, writeFileSync, copyFileSync } from 'node:fs';

const SHIPPED = 'build/sudebnyj-prikaz-otmena/index.html';
const BK = 'ontology/audit/refetch2/index.shipped.html';
copyFileSync(SHIPPED, BK);
const shipped = readFileSync(SHIPPED, 'utf8');

const { execFileSync } = await import('node:child_process');
execFileSync(process.execPath, ['tools/build/build-node.mjs'], { stdio: 'ignore' });
const rebuilt = readFileSync(SHIPPED, 'utf8');
writeFileSync('ontology/audit/refetch2/index.rebuilt.html', rebuilt, 'utf8');
copyFileSync(BK, SHIPPED); // возвращаем поставляемую страницу как была

const a = shipped.split('\n');
const b = rebuilt.split('\n');
const out = [];
out.push(`строк: поставляемая ${a.length}, собранная ${b.length}`);
let diffs = 0;
const max = Math.max(a.length, b.length);
for (let i = 0; i < max; i++) {
  if (a[i] !== b[i]) {
    diffs++;
    if (diffs <= 25) {
      out.push(`\n--- строка ${i + 1} ---`);
      out.push(`  поставляемая: ${String(a[i] ?? '(нет)').slice(0, 200)}`);
      out.push(`  из yaml:      ${String(b[i] ?? '(нет)').slice(0, 200)}`);
    }
  }
}
out.push(`\nвсего различающихся строк: ${diffs}`);
writeFileSync('ontology/audit/refetch2/page-diff.txt', out.join('\n') + '\n', 'utf8');
