// Сборка главной страницы платформы, sitemap и robots.
//   node tools/build/build-index.mjs
// Главная собирается из данных узлов: статус аудита, категория, что человек получает.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { loadYaml } from './yaml.mjs';

const ROOT = process.cwd();
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const SITE = process.env.SITE_URL ?? 'https://mslthb.github.io/pravovaya-ontologiya';

const nodesDir = join(ROOT, 'ontology/nodes');
const files = readdirSync(nodesDir).filter((f) => f.endsWith('.yaml'));
const nodes = [];
for (const f of files) {
  const node = await loadYaml(readFileSync(join(nodesDir, f), 'utf8'));
  nodes.push(node);
}
nodes.sort((a, b) => (a.category === b.category ? a.title.localeCompare(b.title) : a.category.localeCompare(b.category)));

const byCategory = new Map();
for (const n of nodes) {
  if (!byCategory.has(n.category)) byCategory.set(n.category, []);
  byCategory.get(n.category).push(n);
}

const card = (n) => {
  const audited = n.audit?.status === 'approved';
  const badge = audited
    ? '<span class="badge ok">аудит пройден</span>'
    : '<span class="badge warn">ждёт аудита</span>';
  return `      <a class="card" href="./${esc(n.id)}/index.html">
        <div class="title">${esc(n.title)}</div>
        <div class="situation">${esc(n.situation)}</div>
        <div class="meta">${badge}<span class="norm">норм: ${(n.legal_basis ?? []).length}</span></div>
      </a>`;
};

const sections = [...byCategory.entries()]
  .map(([cat, list]) => `    <section>
      <h2>${esc(cat)}</h2>
      <div class="grid">
${list.map(card).join('\n')}
      </div>
    </section>`)
  .join('\n');

const totalNorms = nodes.reduce((s, n) => s + (n.legal_basis ?? []).length, 0);

const html = `<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Онтологическая платформа — правовые алгоритмы и готовые документы</title>
<meta name="description" content="Бесплатные пошаговые алгоритмы действий по закону и готовые документы. Каждое утверждение со ссылкой на первоисточник. Данные не покидают ваш браузер.">
<style>
  :root{--bg:#f4f6f8;--panel:#fff;--ink:#12181f;--muted:#5b6673;--line:#dbe1e8;--accent:#1a4f9c;--accent-soft:#e8eef8;--ok:#1c7a4b;--ok-soft:#e6f4ec;--warn:#8a5a00;--warn-soft:#fdf3e0}
  @media (prefers-color-scheme:dark){:root{--bg:#0f1419;--panel:#161d25;--ink:#e8edf2;--muted:#9aa7b4;--line:#2a3542;--accent:#6aa2ee;--accent-soft:#1b2836;--ok:#5fd79b;--ok-soft:#12291f;--warn:#e2b464;--warn-soft:#2a2314}}
  *{box-sizing:border-box}
  body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif}
  .wrap{max-width:1040px;margin:0 auto;padding:0 20px 70px}
  header{padding:54px 0 26px;border-bottom:1px solid var(--line)}
  h1{font-size:clamp(28px,4vw,42px);line-height:1.15;margin:10px 0 10px;letter-spacing:-.02em}
  h2{font-size:20px;margin:0 0 12px}
  .kicker{font-size:12.5px;letter-spacing:.14em;text-transform:uppercase;color:var(--accent);font-weight:700}
  .lead{font-size:18px;color:var(--muted);max-width:70ch}
  section{padding:28px 0;border-bottom:1px solid var(--line)}
  .grid{display:grid;gap:14px}
  @media(min-width:760px){.grid{grid-template-columns:1fr 1fr}}
  .card{display:block;text-decoration:none;color:inherit;background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:16px;transition:.15s}
  .card:hover{border-color:var(--accent);box-shadow:0 0 0 3px var(--accent-soft)}
  .card .title{font-weight:700;font-size:17px;margin-bottom:6px}
  .card .situation{color:var(--muted);font-size:14.5px}
  .card .meta{margin-top:10px;display:flex;gap:8px;align-items:center}
  .badge{font-size:11.5px;font-weight:700;padding:3px 9px;border-radius:999px}
  .badge.ok{background:var(--ok-soft);color:var(--ok)}
  .badge.warn{background:var(--warn-soft);color:var(--warn)}
  .norm{font-size:12.5px;color:var(--muted)}
  .stats{display:flex;gap:22px;flex-wrap:wrap;margin-top:18px;color:var(--muted);font-size:14.5px}
  .stats b{color:var(--ink)}
  footer{padding:26px 0;color:var(--muted);font-size:13.5px}
  .principles{margin:8px 0 0;padding-left:20px;color:var(--muted);font-size:15px}
</style>
</head>
<body>
<div class="wrap">
<header>
  <div class="kicker">Открытая база правовых алгоритмов</div>
  <h1>Ситуация → порядок действий → готовый документ</h1>
  <p class="lead">Каждый узел — одна жизненная ситуация: что сделать, в какой срок и что подать.
  Никаких «полезных статей»: только проверенный алгоритм, дословные нормы со ссылками и документ,
  который формируется прямо в браузере.</p>
  <div class="stats">
    <div>узлов: <b>${nodes.length}</b></div>
    <div>дословных норм: <b>${totalNorms}</b></div>
    <div>проверено по первоисточникам: <b>${nodes.filter((n) => n.status !== 'draft').length} из ${nodes.length}</b></div>
  </div>
  <ul class="principles">
    <li>Модель не пишет юридический текст: шаблон утверждён и версионируется, программа только подставляет данные.</li>
    <li>Персональные данные не отправляются на сервер — документ формируется на вашем устройстве.</li>
    <li>Срок считается по производственному календарю, а не «на глазок».</li>
  </ul>
</header>

${sections}

<footer>
  Это не юридическая услуга: сервис автоматизирует оформление документов по открытому закону
  и утверждённым шаблонам и не отвечает за исход дела. Узлы без пройденного аудита помечены отдельно.
  <br>Собрано ${new Date().toISOString().slice(0, 10)} · репозиторий: <a href="https://github.com/MSLTHB/pravovaya-ontologiya">github.com/MSLTHB/pravovaya-ontologiya</a>
</footer>
</div>
</body>
</html>
`;

mkdirSync(join(ROOT, 'build'), { recursive: true });
writeFileSync(join(ROOT, 'build/index.html'), html, 'utf8');

const urls = [
  { loc: `${SITE}/`, prio: '1.0' },
  // В sitemap попадают только узлы, прошедшие независимый аудит: остальные закрыты noindex.
  ...nodes
    .filter((n) => n.audit?.status === 'approved')
    .map((n) => ({ loc: `${SITE}/${n.id}/`, prio: '0.8' })),
];
writeFileSync(
  join(ROOT, 'build/sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    urls.map((u) => `  <url><loc>${u.loc}</loc><priority>${u.prio}</priority></url>`).join('\n') +
    `\n</urlset>\n`,
  'utf8',
);
writeFileSync(
  join(ROOT, 'build/robots.txt'),
  `User-agent: *\nAllow: /\nSitemap: ${SITE}/sitemap.xml\n`,
  'utf8',
);

process.stdout.write(`главная: ${nodes.length} узлов, ${totalNorms} норм → build/index.html\n`);
process.stdout.write(`sitemap.xml и robots.txt собраны (домен для ссылок: ${SITE})\n`);
