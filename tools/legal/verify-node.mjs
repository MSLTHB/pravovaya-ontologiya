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
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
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
    .replace(/\s+([.,;:!?])/g, '$1')
    .replace(/\s+/g, ' ')
    .replace(/\s*"\s*/g, '"')
    .trim();
}

/** Тело артефакта без шапки метаданных (каноническая форма: LF, без крайних пробелов). */
function artifactBody(relPath) {
  const abs = join(ROOT, relPath);
  if (!existsSync(abs)) return null;
  const raw = readFileSync(abs, 'utf8');
  const m = raw.match(/^---\r?\n[\s\S]*?\r?\n---\r?\n([\s\S]*)$/);
  return (m ? m[1] : raw).replace(/\r\n/g, '\n').trim();
}

/** Сверка зафиксированного sha256 с каноническим телом артефакта. */
function artifactHash(relPath) {
  const body = artifactBody(relPath);
  if (body === null) return null;
  return createHash('sha256').update(body, 'utf8').digest('hex');
}

/** Чтение JS-страницы (SPA) через свой браузер: обычный HTTP такие страницы отдаёт пустыми. */
async function liveTextViaBrowser(url) {
  const { launch, Cdp } = await import('../recon/browser.mjs');
  await launch({});
  const cdp = await new Cdp().connect();
  const page = await cdp.newPage();
  try {
    await page.navigate(url, 7000);
    return (await page.evalJs('document.body ? document.body.innerText : ""')) ?? '';
  } finally {
    await page.close();
    cdp.close();
  }
}

/** Полная проверка одной цитаты. Никаких поблажек: совпадение только по голове — это провал. */
function verdictFor(quote, text) {
  const q = norm(quote);
  const t = norm(text);
  // Цитата с многоточием не проверяема дословно: её нужно разбить на непрерывные фрагменты.
  if (/…|\.\.\./.test(q)) return { status: 'ellipsis', exact: false };
  const endsProperly = /[.!?);:]$/.test(q);
  if (t.includes(q)) return { status: endsProperly ? 'ok' : 'truncated', exact: true };
  const head = q.slice(0, 60);
  const tail = q.slice(-60);
  if (q.length > 120 && t.includes(head) && t.includes(tail)) return { status: 'partial', exact: false };
  return { status: 'missing', exact: false, foundHead: t.includes(head) };
}

const args = process.argv.slice(2);
const hashIdx = args.indexOf('--hash');
if (hashIdx >= 0) {
  // Служебный режим: посчитать канонический sha256 тела артефакта для занесения в узел.
  for (const f of args.slice(hashIdx + 1)) process.stdout.write(`${f} → ${artifactHash(f)}\n`);
  process.exit(0);
}
const fileArgs = args.filter((a) => !a.startsWith('--'));
// По умолчанию проверяем ВСЕ узлы: иначе новый узел публикуется без проверки (замечание аудита).
const files = fileArgs.length
  ? fileArgs
  : readdirSync(join(ROOT, 'ontology/nodes')).filter((f) => f.endsWith('.yaml')).map((f) => join('ontology/nodes', f));
// Офлайн-режим: проверяем только сохранённые артефакты и их хеши (для CI, где внешние сайты
// недоступны). Онлайн-проверка нужна для вычитки правовой точности и запускается локально.
const OFFLINE = args.includes('--offline');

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
    const label = basis.label ?? `${basis.act} ${basis.part ? `ст. ${basis.article} ч. ${basis.part}` : `ст./п. ${basis.article}`}`;
    checks++;
    const sources = OFFLINE
      ? []
      : [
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
    const artifact = basis.source_artifact ? artifactBody(basis.source_artifact) : null;
    if (artifact) {
      results.push({ kind: 'артефакт', url: basis.source_artifact, ...verdictFor(basis.quote, artifact) });
    }

    // Официальная публикация: проверяем доступность (текст статьи порталы отдают не всегда).
    let official = null;
    if (basis.official_url && !OFFLINE) {
      try {
        const { status } = await get(basis.official_url, { timeout: 25000 });
        official = { url: basis.official_url, http: status };
      } catch (e) {
        official = { url: basis.official_url, http: 'ошибка: ' + e.message };
      }
    }

    const primary = results.find((r) => r.kind === 'основной') ?? results.find((r) => r.kind === 'артефакт');
    const ok = primary?.status === 'ok';
    // Никаких поблажек: частичное совпадение и усечённая цитата — это провал проверки.
    if (!ok) failures++;

    const mark = ok ? 'ПОДТВЕРЖДЕНА'
      : primary?.status === 'partial' ? 'ЧАСТИЧНО'
      : primary?.status === 'truncated' ? 'УСЕЧЕНА'
      : primary?.status === 'ellipsis' ? 'НЕПРОВЕРЯЕМА (многоточие)'
      : 'НЕ ПОДТВЕРЖДЕНА';
    lines.push(`### ${label} — ${mark}`, '');
    for (const r of results) {
      const text = r.status === 'ok' ? 'дословное совпадение'
        : r.status === 'partial' ? 'совпали начало и конец, середина отличается'
        : r.status === 'truncated' ? 'найдена, но цитата не заканчивается концом предложения'
        : r.status === 'ellipsis' ? 'цитата содержит многоточие — разбейте на непрерывные фрагменты'
        : 'НЕ НАЙДЕНА';
      lines.push(`- ${r.kind}: ${text}${r.note ? ' (' + r.note + ')' : ''} · ${r.url}`);
    }
    if (official) lines.push(`- официальная публикация: HTTP ${official.http} · ${official.url}`);
    if (basis.source_artifact && basis.source_sha256) {
      const actual = artifactHash(basis.source_artifact);
      const match = actual === basis.source_sha256;
      checks++;
      if (!match) failures++;
      lines.push(
        `- хеш артефакта: ${match ? 'совпадает' : 'НЕ СОВПАДАЕТ (в узле ' + basis.source_sha256.slice(0, 16) + '…, фактически ' + String(actual).slice(0, 16) + '…)'} · ${basis.source_artifact}`,
      );
    }
    lines.push(`- редакция по данным узла: ${basis.edition ?? 'не указана'} · сверено: ${basis.checked_at ?? '—'}`, '');
  }

  for (const p of OFFLINE ? [] : node.procedural_sources ?? []) {
    checks++;
    try {
      const { status, body } = await get(p.url, { timeout: 30000 });
      let text = norm(htmlToText(body)).toLowerCase();
      let via = 'HTTP';
      if (text.length < 400) {
        // JS-страница (SPA): читаем её настоящим браузером.
        text = norm(await liveTextViaBrowser(p.url)).toLowerCase();
        via = 'браузер';
      }
      const words = norm(p.claim).toLowerCase().replace(/[^a-zа-яё0-9\s]/gi, ' ').split(/\s+/).filter((w) => w.length >= 6);
      const found = words.some((w) => text.includes(w.slice(0, 6)));
      if (!found || status !== 200) failures++;
      lines.push(
        `- процедурный источник ${p.id}: HTTP ${status}, прочитано через ${via} (${text.length} симв.), утверждение ${found ? 'согласуется с живой страницей' : 'НЕ подтверждено живой страницей'} · ${p.url}`,
      );
    } catch (e) {
      failures++;
      lines.push(`- процедурный источник ${p.id}: ОШИБКА ${e.message} · ${p.url}`);
    }
    if (p.artifact && p.source_sha256) {
      const actual = artifactHash(p.artifact);
      const match = actual === p.source_sha256;
      if (!match) failures++;
      lines.push(
        `- хеш артефакта ${p.id}: ${match ? 'совпадает' : 'НЕ СОВПАДАЕТ (в узле ' + p.source_sha256.slice(0, 16) + '…, фактически ' + String(actual).slice(0, 16) + '…)'} · ${p.artifact}`,
      );
    }
  }
  lines.push('');
}

const outDir = join(ROOT, 'ontology/audit');
mkdirSync(outDir, { recursive: true });
const outFile = join(outDir, 'link-check.md');
writeFileSync(outFile, lines.join('\n'), 'utf8');

process.stdout.write(process.argv.includes('--quiet') ? '' : lines.slice(2).join('\n') + '\n');
process.stdout.write(`\nпроверок: ${checks}, не подтверждено: ${failures}, предупреждений: ${warnings}\nотчёт: ${outFile}\n`);
process.exit(failures ? 1 : 0);
