// Обход сайтов конкурентов: карта сайта → страницы → структура, формы, инструменты, монетизация.
//
//   node tools/recon/crawl.mjs <domainsFile.txt> <out.jsonl> [--max 40] [--filter prikaz,dolg]
import { readFileSync, writeFileSync, appendFileSync, mkdirSync, rmSync } from 'node:fs';
import { dirname } from 'node:path';
import { get, pool, extractPage, sitemapUrls, internalLinks } from './lib.mjs';

const [domainsFile, outPath, ...rest] = process.argv.slice(2);
const arg = (name, dflt) => {
  const i = rest.indexOf(name);
  return i >= 0 ? rest[i + 1] : dflt;
};
const maxPages = Number(arg('--max', 40));
const filter = (arg('--filter', '') || '').split(',').map((s) => s.trim()).filter(Boolean);

const domains = readFileSync(domainsFile, 'utf8')
  .split(/\r?\n/)
  .map((s) => s.trim())
  .filter((s) => s && !s.startsWith('#'))
  .map((s) => (/^https?:/i.test(s) ? s : 'https://' + s));

mkdirSync(dirname(outPath), { recursive: true });
rmSync(outPath, { force: true });

const summary = [];

for (const origin of domains) {
  let urls = [];
  let via = 'sitemap';
  try {
    urls = await sitemapUrls(origin, { maxUrls: 600 });
  } catch { /* карты может не быть */ }

  if (urls.length < 5) {
    via = 'links';
    try {
      const { body } = await get(origin);
      urls = internalLinks(body, origin);
    } catch { /* сайт может не отвечать */ }
  }

  let chosen = filter.length
    ? urls.filter((u) => filter.some((f) => u.toLowerCase().includes(f)))
    : [];
  if (chosen.length < 8) chosen = [...chosen, ...urls];
  chosen = [...new Set(chosen)].slice(0, maxPages);

  const pages = await pool(chosen, 3, async (u) => {
    try {
      const { status, body } = await get(u, { timeout: 20000 });
      if (status !== 200 || body.length < 500) return { url: u, error: 'status ' + status };
      return { domain: new URL(u).hostname.replace(/^www\./, ''), ...extractPage(body, u) };
    } catch (e) {
      return { url: u, error: e.message };
    }
  });

  for (const p of pages) {
    if (p && !p.error) appendFileSync(outPath, JSON.stringify(p) + '\n', 'utf8');
  }
  const ok = pages.filter((p) => p && !p.error).length;
  summary.push(`${origin}: страниц ${ok}/${chosen.length} (источник ссылок: ${via}, всего в карте ${urls.length})`);
}

writeFileSync(outPath + '.summary.txt', summary.join('\n'), 'utf8');
process.stdout.write(summary.join('\n') + '\n');
