// Рабочий SERP-пробник для проекта: Bing HTML (единственный доступный без ключа в этой сети),
// с разбором блоков b_algo и распаковкой редиректных ссылок.
//
//   node tools/serp.mjs "запрос" [outPath] [--limit 10]
import { writeFileSync } from 'node:fs';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';

function decodeBingLink(href) {
  try {
    const u = new URL(href, 'https://www.bing.com');
    const raw = u.searchParams.get('u');
    if (raw && raw.startsWith('a1')) return Buffer.from(raw.slice(2), 'base64url').toString('utf8');
    if (/^https?:\/\//i.test(href)) return href;
    return u.href;
  } catch {
    return href;
  }
}

function text(s) {
  return s
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&laquo;|&raquo;/gi, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

const args = process.argv.slice(2);
const query = args[0];
const outPath = args.find((a) => a.endsWith('.txt'));
const limitIdx = args.indexOf('--limit');
const limit = limitIdx >= 0 ? Number(args[limitIdx + 1]) : 10;

if (!query) {
  process.stdout.write('usage: node tools/serp.mjs "<query>" [out.txt] [--limit N]');
  process.exit(2);
}

const url = `https://www.bing.com/search?setlang=ru&cc=RU&count=30&q=${encodeURIComponent(query)}`;
const res = await fetch(url, {
  headers: { 'user-agent': UA, 'accept-language': 'ru-RU,ru;q=0.9', accept: 'text/html,application/xhtml+xml,*/*;q=0.8' },
  signal: AbortSignal.timeout(30000),
  redirect: 'follow',
});
const html = await res.text();

const blocks = html.split(/<li class="b_algo"/i).slice(1);
const rows = [];
for (const block of blocks) {
  const m = block.match(/<h2[^>]*>\s*<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
  if (!m) continue;
  const link = decodeBingLink(m[1].replace(/&amp;/g, '&'));
  const title = text(m[2]);
  const bodyMatch = block.match(/<p[^>]*>([\s\S]*?)<\/p>/i);
  const snippet = bodyMatch ? text(bodyMatch[1]).slice(0, 320) : '';
  const cite = block.match(/<cite[^>]*>([\s\S]*?)<\/cite>/i);
  if (!title || !link) continue;
  rows.push({ title, link, cite: cite ? text(cite[1]) : '', snippet });
}

const out = [
  `# SERP (Bing, ru): ${query}`,
  `HTTP ${res.status}, html ${html.length} байт, найдено результатов: ${rows.length}`,
  '',
  ...rows.slice(0, limit).flatMap((r, i) => [
    `${i + 1}. ${r.title}`,
    `   ${r.link}`,
    r.cite && r.cite !== r.link ? `   cite: ${r.cite}` : '',
    r.snippet ? `   ${r.snippet}` : '',
  ].filter(Boolean)),
];

if (outPath) writeFileSync(outPath, out.join('\n'), 'utf8');
else process.stdout.write(out.join('\n'));
