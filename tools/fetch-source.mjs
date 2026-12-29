// Забирает первоисточник и сохраняет его как проверяемый артефакт:
//   <outBase>.html — сырой ответ (для разбора ссылок и цитат)
//   <outBase>.md   — извлечённый текст + метаданные (url, HTTP-код, дата, sha256 текста)
//
//   node tools/fetch-source.mjs <url> <outBase> [--selector "подстрока для обрезки текста"]
import { writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname } from 'node:path';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';

function decodeEntities(s) {
  return s
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&laquo;|&raquo;/gi, '"')
    .replace(/&mdash;/gi, '—')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(Number.parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number.parseInt(d, 10)));
}

export function htmlToText(html) {
  return decodeEntities(
    html
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<(script|style|noscript|svg|head)[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<\/(p|div|li|tr|h[1-6]|section|article)>/gi, '\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/\n\s*\n\s*\n+/g, '\n\n')
    .trim();
}

const [url, outBase, ...rest] = process.argv.slice(2);
if (!url || !outBase) {
  process.stderr.write('usage: node tools/fetch-source.mjs <url> <outBase> [--selector "подстрока"]');
  process.exit(2);
}
const selIdx = rest.indexOf('--selector');
const selector = selIdx >= 0 ? rest[selIdx + 1] : null;

const res = await fetch(url, {
  headers: { 'user-agent': UA, 'accept-language': 'ru-RU,ru;q=0.9', accept: 'text/html,application/xhtml+xml,*/*;q=0.8' },
  signal: AbortSignal.timeout(30000),
  redirect: 'follow',
});

// Госсайты часто отдают windows-1251: определяем кодировку по заголовку и <meta charset>,
// иначе русский текст превращается в мусор.
const bytes = Buffer.from(await res.arrayBuffer());
const headerCharset = (res.headers.get('content-type') ?? '').match(/charset=([\w-]+)/i)?.[1];
const headAscii = bytes.subarray(0, 4096).toString('latin1');
const metaCharset =
  headAscii.match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1] ??
  headAscii.match(/<meta[^>]+content=["'][^"']*charset=([\w-]+)/i)?.[1];
const charset = (headerCharset ?? metaCharset ?? 'utf-8').toLowerCase();
let html;
try {
  html = new TextDecoder(charset === 'windows-1251' ? 'windows-1251' : charset).decode(bytes);
} catch {
  html = bytes.toString('utf8');
}
if (charset !== 'utf-8' && /[ÐÑ][\u0080-\u00bf]/.test(html.slice(0, 2000))) html = bytes.toString('utf8');
let text = htmlToText(html);

if (selector) {
  const i = text.indexOf(selector);
  if (i >= 0) text = text.slice(i);
}

const sha = createHash('sha256').update(text).digest('hex');
mkdirSync(dirname(outBase), { recursive: true });
writeFileSync(outBase + '.html', html, 'utf8');
writeFileSync(
  outBase + '.md',
  [
    '---',
    `url: ${url}`,
    `final_url: ${res.url}`,
    `http_status: ${res.status}`,
    `fetched_at: ${new Date().toISOString()}`,
    `raw_bytes: ${html.length}`,
    `text_chars: ${text.length}`,
    `text_sha256: ${sha}`,
    selector ? `selector: ${selector}` : '',
    '---',
    '',
    text,
  ].filter((l) => l !== '').join('\n'),
  'utf8',
);

process.stdout.write(`saved ${outBase}.md (${text.length} chars) http=${res.status}\n`);
