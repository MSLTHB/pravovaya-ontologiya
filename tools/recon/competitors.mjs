// Отчёт по конкурентам: фильтрует выдачу Яндекса, убирает государство и справочники,
// оставляет коммерческих конкурентов и показывает, какие запросы они держат.
//
//   node tools/recon/competitors.mjs [reconDir]
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2] ?? 'recon/out/full';
const scan = JSON.parse(readFileSync(join(dir, 'yandex-scan.json'), 'utf8'));
const hostHits = new Map(scan.hostHits ?? []);

const isGov = (h) => /\.gov\.ru$|^gosuslugi\.ru$|sudrf\.ru$|^mos-sud\.ru$|sudact\.ru$|consultant\.ru$|garant\.ru$|^vsrf\.ru$|genproc\.gov|rospotrebnadzor|^nalog\.|^minjust\.|fedresurs|^минюст/.test(h);
const isReference = (h) => /wikipedia|wiktionary|kartaslov|gramota|thefreedictionary|translate|baike|dzen\.ru$|^rbc\.ru$|^ria\.ru$|lenta\.ru$|lifehacker|rutube|kinopoisk|youtube|vk\.com$|ok\.ru$/.test(h);
const isMarketplace = (h) => /sravni|banki\.ru|brobank|finance\.|^vtb\.|sberbank|tinkoff|ozon|^hh\.|avito|cian|realty|domclick|mirkvartir|arenda\./.test(h);
const isYandex = (h) => /yandex|yabs/.test(h);

const rows = [];
for (const q of scan.queries ?? []) {
  for (const h of q.hosts ?? []) {
    rows.push({ host: h, query: q.query, ads: q.ads, quick: q.quickAnswer });
  }
}

const byHost = new Map();
for (const r of rows) {
  if (isYandex(r.host)) continue;
  if (!byHost.has(r.host)) byHost.set(r.host, { host: r.host, queries: [], ads: [] });
  const rec = byHost.get(r.host);
  rec.queries.push(r.query);
  rec.ads.push(r.ads);
}

const tier = (h) => (isGov(h) ? 'государство' : isReference(h) ? 'справочник/медиа' : isMarketplace(h) ? 'маркетплейс/банк' : 'коммерческий');

const competitors = [...byHost.values()]
  .filter((c) => tier(c.host) === 'коммерческий')
  .sort((a, b) => b.queries.length - a.queries.length);
const govs = [...byHost.values()].filter((c) => tier(c.host) === 'государство').sort((a, b) => b.queries.length - a.queries.length);
const refs = [...byHost.values()].filter((c) => tier(c.host) === 'справочник/медиа').sort((a, b) => b.queries.length - a.queries.length);
const markets = [...byHost.values()].filter((c) => tier(c.host) === 'маркетплейс/банк').sort((a, b) => b.queries.length - a.queries.length);

// данные обхода сайтов, если домен уже разбирали
const crawled = new Map();
for (const pagesFile of ['recon/out/pages.jsonl', 'recon/out/pages-yandex.jsonl']) {
  if (!existsSync(pagesFile)) continue;
  for (const line of readFileSync(pagesFile, 'utf8').split(/\r?\n/).filter(Boolean)) {
    const p = JSON.parse(line);
    if (!p.domain) continue;
    if (!crawled.has(p.domain)) crawled.set(p.domain, []);
    crawled.get(p.domain).push(p);
  }
}

const crawlLine = (host) => {
  const list = crawled.get(host.replace(/^www\./, ''));
  if (!list) return '—';
  const forms = list.filter((p) => p.forms > 0).length;
  const gen = list.filter((p) => p.has_generator).length;
  const pay = list.filter((p) => p.has_payment).length;
  const dl = list.filter((p) => p.has_download).length;
  const cpa = [...new Set(list.flatMap((p) => p.cpa_markers ?? []))].join(', ');
  return `страниц ${list.length}, форм ${forms}, генератор ${gen}, оплата/заявка ${pay}, скачать ${dl}${cpa ? ', реклама: ' + cpa : ''}`;
};

const table = (list, n = 15) =>
  list
    .slice(0, n)
    .map((c) => `| ${c.host} | ${c.queries.length} | ${crawlLine(c.host)} | ${c.queries.slice(0, 3).join(' · ')} |`)
    .join('\n');

const out = `# Конкуренты по настоящей выдаче Яндекса

Дата: ${new Date().toISOString().slice(0, 10)} · регион lr=${scan.lr} · запросов в скане: ${(scan.queries ?? []).length} · доменов в органике: ${hostHits.size}

## Топ коммерческих конкурентов

| Домен | Запросов в топе | Что на сайте | Примеры запросов |
|---|---|---|---|
${table(competitors, 20)}

## Кто ещё в выдаче (не конкуренты, но важны)

**Государство** — с ним конкурировать нельзя и не нужно; это источник истины и эталон доверия:

| Домен | Запросов в топе |
|---|---|
${govs.slice(0, 10).map((c) => `| ${c.host} | ${c.queries.length} |`).join('\n')}

**Справочники и медиа** — забирают верх по информационным запросам:

| Домен | Запросов в топе |
|---|---|
${refs.slice(0, 10).map((c) => `| ${c.host} | ${c.queries.length} |`).join('\n')}

**Маркетплейсы и банки** — потенциальные партнёры по монетизации, а не соперники:

| Домен | Запросов в топе |
|---|---|
${markets.slice(0, 10).map((c) => `| ${c.host} | ${c.queries.length} |`).join('\n')}

## Что из этого следует

1. Верх выдачи по нашим запросам занят государством и справочниками — значит, «ещё одна статья» не
   выиграет. Выигрывает инструмент, которого у них нет: генератор документа и посчитанный срок.
2. Коммерческие конкуренты — это в основном банки шаблонов и юридические порталы. Их сила —
   количество страниц; слабость — нет проверяемых ссылок на закон, нет «документ за 2 минуты»,
   нет прозрачной истории правок.
3. Реклама: ${(scan.queries ?? []).filter((q) => q.ads > 0).length} из ${(scan.queries ?? []).length} запросов содержат блоки Яндекс.Директа — ниша платёжеспособна.
4. «Быстрый ответ» ИИ показан в ${(scan.queries ?? []).filter((q) => q.quickAnswer).length} запросах — страница должна быть устроена так, чтобы её было чем процитировать.
`;

writeFileSync(join(dir, 'COMPETITORS.md'), out, 'utf8');
process.stdout.write(`коммерческих конкурентов: ${competitors.length}, государство: ${govs.length}, справочники: ${refs.length}\n`);
process.stdout.write('топ-10 коммерческих:\n');
for (const c of competitors.slice(0, 10)) process.stdout.write(`  ${c.queries.length} × ${c.host}\n`);
