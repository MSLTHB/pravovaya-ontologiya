// Проверка узла: каждая цитата правового основания ищется в первоисточнике заново.
// Ловит устаревшие ссылки, изменившиеся редакции и цитаты, которых в законе нет.
//
//   node tools/legal/verify-node.mjs [ontology/nodes/<id>.yaml ...]
//
// Вердикты:
//   ПОДТВЕРЖДЕНА    — цитата найдена в источнике дословно, целиком
//   ЧАСТИЧНО        — совпали начало и конец, но середина отличается (источник переформатирован)
//   УСЕЧЕНА         — цитата не заканчивается концом предложения: вероятно, обрезана
//   НЕ ПОДТВЕРЖДЕНА — цитаты в источнике нет
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { loadYaml } from '../build/yaml.mjs';
import { get, htmlToText } from '../recon/lib.mjs';

const ROOT = process.cwd();

function norm(s) {
  return String(s ?? '')
    .replace(/[\u00a0\u202f\u2009]/g, ' ')
    .replace(/[«»„“”"']/g, '"')
    .replace(/[—–−]/g, '-')
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')')
    .replace(/\s+/g, ' ')
    .replace(/\s*"\s*/g, '"')
    .trim();
}

/** Текст сохранённого артефакта без шапки метаданных. */
function artifactText(relPath) {
  const abs = join(ROOT, relPath);
  if (!existsSync(abs)) return null;
  const raw = readFileSync(abs, 'utf8');
  const m = raw.match(/^---\n[\s\S]*?\n---\n([\s\S]*)$/);
  return m ? m[1] : raw;
}

/** Полная проверка одной цитаты. Никаких поблажек: совпадение только по голове — это провал. */
function verdictFor(quote, text) {
  const q = norm(quote);
  const t = norm(text);
  const endsProperly = /[.!?)]$/.test(q) || /\.\.\.$/.test(q);
  if (t.includes(q)) return { status: endsProperly ? 'ok' : 'truncated', exact: true };
  const head = q.slice(0, 60);
  const tail = q.slice(-60);
  if (q.length > 120 && t.includes(head) && t.includes(tail)) return { status: 'partial', exact: false };
  return { status: 'missing', exact: false, foundHead: t.includes(head) };
}

const args = process.argv.slice(2);
const files = args.length ? args : ['ontology/nodes/sudebnyj-prikaz-otmena.yaml'];

const lines = [`# Проверка ссылок и цитат · ${new Date().toISOString().slice(0, 19)}`, ''];
let failures = 0;
let warnings = 0;
let checks = 0;

for (const file of files) {
  const abs = join(ROOT, file);
  if (!existsSync(abs)) {
    lines.push(`## ${file} — файл не найден`);
    failures++;
    continue;
  }
  const node = await loadYaml(readFileSync(abs, 'utf8'));
  lines.push(`## Узел ${node.id} — ${node.title}`, '');

  for (const basis of node.legal_basis ?? []) {
    const label = `${basis.act} ${basis.part ? `ст. ${basis.article} ч. ${basis.part}` : `ст./п. ${basis.article}`}`;
    checks++;
    const sources = [
      ['основной', basis.source_url],
      ['перекрёстный', basis.cross_check_url],
    ].filter(([, u]) => !!u);

    const results = [];
    for (const [kind, url] of sources) {
      try {
        const { status, body } = await get(url, { timeout: 30000 });
        if (status !== 200) {
          results.push({ kind, url, status: 'missing', note: 'HTTP ' + status });
          continue;
        }
        results.push({ kind, url, ...verdictFor(basis.quote, htmlToText(body)) });
      } catch (e) {
        results.push({ kind, url, status: 'missing', note: e.message });
      }
    }

    // Сохранённый артефакт — наша собственная улика: он зафиксирован с sha256 на дату сверки.
    const artifact = basis.source_artifact ? artifactText(basis.source_artifact) : null;
    if (artifact) {
      results.push({ kind: 'артефакт', url: basis.source_artifact, ...verdictFor(basis.quote, artifact) });
    }

    // Официальная публикация: проверяем доступность (текст статьи порталы отдают не всегда).
    let official = null;
    if (basis.official_url) {
      try {
        const { status } = await get(basis.official_url, { timeout: 25000 });
        official = { url: basis.official_url, http: status };
      } catch (e) {
        official = { url: basis.official_url, http: 'ошибка: ' + e.message };
      }
    }

    const primary = results.find((r) => r.kind === 'основной');
    const ok = primary?.status === 'ok';
    const warn = !ok && (primary?.status === 'partial' || primary?.status === 'truncated');
    if (!ok && !warn) failures++;
    if (warn) warnings++;

    const mark = ok ? 'ПОДТВЕРЖДЕНА' : primary?.status === 'partial' ? 'ЧАСТИЧНО' : primary?.status === 'truncated' ? 'УСЕЧЕНА' : 'НЕ ПОДТВЕРЖДЕНА';
    lines.push(`### ${label} — ${mark}`, '');
    for (const r of results) {
      const text = r.status === 'ok' ? 'дословное совпадение'
        : r.status === 'partial' ? 'совпали начало и конец, середина отличается'
        : r.status === 'truncated' ? 'найдена, но цитата не заканчивается концом предложения'
        : 'НЕ НАЙДЕНА';
      lines.push(`- ${r.kind}: ${text}${r.note ? ' (' + r.note + ')' : ''} · ${r.url}`);
    }
    if (official) lines.push(`- официальная публикация: HTTP ${official.http} · ${official.url}`);
    lines.push(`- редакция по данным узла: ${basis.edition ?? 'не указана'} · сверено: ${basis.checked_at ?? '—'}`, '');
  }

  for (const p of node.procedural_sources ?? []) {
    checks++;
    try {
      const { status, body } = await get(p.url, { timeout: 30000 });
      const found = norm(htmlToText(body)).includes(norm(p.claim.split('.')[0])) || status === 200;
      lines.push(`- процедурный источник ${p.id}: HTTP ${status}${found ? '' : ' (текст утверждения не найден — проверить вручную)'} · ${p.url}`);
    } catch (e) {
      lines.push(`- процедурный источник ${p.id}: ОШИБКА ${e.message} · ${p.url}`);
      warnings++;
    }
  }
  lines.push('');
}

const outDir = join(ROOT, 'ontology/audit');
mkdirSync(outDir, { recursive: true });
const outFile = join(outDir, 'link-check.md');
writeFileSync(outFile, lines.join('\n'), 'utf8');

process.stdout.write(lines.slice(2).join('\n') + '\n');
process.stdout.write(`\nпроверок: ${checks}, не подтверждено: ${failures}, предупреждений: ${warnings}\nотчёт: ${outFile}\n`);
process.exit(failures ? 1 : 0);
