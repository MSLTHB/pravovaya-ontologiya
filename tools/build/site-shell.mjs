// Общая оболочка сайта: стили, шапка с меню, подвал, хлебные крошки, карточки узлов.
// Используется сборкой главной, каталога, служебных страниц и страниц узлов — чтобы сайт был
// одним целым, а не набором отдельных файлов.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

// Адрес сайта: переменная окружения SITE_URL, иначе site.config.json.
// Молчаливой подстановки нет — без адреса сборка падает, чтобы canonical и sitemap
// не оказались случайно на чужом домене.
function resolveSiteUrl() {
  if (process.env.SITE_URL) return process.env.SITE_URL.replace(/\/+$/, '');
  const cfg = join(process.cwd(), 'site.config.json');
  if (existsSync(cfg)) {
    const value = JSON.parse(readFileSync(cfg, 'utf8')).siteUrl;
    if (value) return String(value).replace(/\/+$/, '');
  }
  throw new Error('не задан адрес сайта: укажите SITE_URL или siteUrl в site.config.json');
}

export const SITE = resolveSiteUrl();
export const REPO = 'https://github.com/MSLTHB/pravovaya-ontologiya';
export const METRIKA_ID = '116326037';

// Счётчик Яндекс.Метрики: обезличенная статистика посещений. Вебвизор, карта скроллинга и
// аналитика форм отключены в настройках счётчика; содержимое полей форм в Метрику не попадает.
const METRIKA = `<!-- Yandex.Metrika counter -->
<script type="text/javascript">
    (function(m,e,t,r,i,k,a){
        m[i]=m[i]||function(){(m[i].a=m[i].a||[]).push(arguments)};
        m[i].l=1*new Date();
        for (var j = 0; j < document.scripts.length; j++) {if (document.scripts[j].src === r) { return; }}
        k=e.createElement(t),a=e.getElementsByTagName(t)[0],k.async=1,k.src=r,a.parentNode.insertBefore(k,a)
    })(window, document,'script','https://mc.yandex.ru/metrika/tag.js?id=${METRIKA_ID}', 'ym');
    ym(${METRIKA_ID}, 'init', {ssr:true, clickmap:true, ecommerce:"dataLayer", referrer: document.referrer, url: location.href, accurateTrackBounce:true, trackLinks:true});
</script>
<noscript><div><img src="https://mc.yandex.ru/watch/${METRIKA_ID}" style="position:absolute; left:-9999px;" alt="" /></div></noscript>
<!-- /Yandex.Metrika counter -->`;

export const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export const NAV = [
  { href: '/', label: 'Главная', key: 'home' },
  { href: '/situacii/', label: 'Все ситуации', key: 'catalog' },
  { href: '/kak-eto-rabotaet/', label: 'Как это работает', key: 'how' },
  { href: '/o-proekte/', label: 'О проекте', key: 'about' },
];

export const SITE_CSS = `
  :root{--bg:#f4f6f8;--panel:#fff;--ink:#12181f;--muted:#5b6673;--line:#dbe1e8;--accent:#1a4f9c;--accent-soft:#e8eef8;--ok:#1c7a4b;--ok-soft:#e6f4ec;--warn:#8a5a00;--warn-soft:#fdf3e0;--stop:#a3231f;--stop-soft:#fbeceb}
  @media (prefers-color-scheme:dark){:root{--bg:#0f1419;--panel:#161d25;--ink:#e8edf2;--muted:#9aa7b4;--line:#2a3542;--accent:#6aa2ee;--accent-soft:#1b2836;--ok:#5fd79b;--ok-soft:#12291f;--warn:#e2b464;--warn-soft:#2a2314;--stop:#f08a85;--stop-soft:#2b1a1a}}
  *{box-sizing:border-box}
  body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif}
  .wrap{max-width:1040px;margin:0 auto;padding:0 20px 70px}
  a{color:var(--accent)}
  h1{font-size:clamp(26px,3.6vw,38px);line-height:1.15;margin:10px 0 8px;letter-spacing:-.02em}
  h2{font-size:22px;margin:0 0 10px}
  h3{font-size:17px;margin:22px 0 8px}
  .kicker{font-size:12.5px;letter-spacing:.14em;text-transform:uppercase;color:var(--accent);font-weight:700}
  .lead{font-size:18px;color:var(--muted);max-width:70ch}
  .muted{color:var(--muted);font-size:14px}
  section{padding:28px 0;border-bottom:1px solid var(--line)}
  .site-head{background:var(--panel);border-bottom:1px solid var(--line)}
  .site-head .row{max-width:1040px;margin:0 auto;padding:10px 20px;display:flex;align-items:center;gap:18px;flex-wrap:wrap}
  .brand{font-weight:800;text-decoration:none;color:var(--ink);font-size:15.5px;letter-spacing:-.01em;white-space:nowrap}
  .brand span{color:var(--accent)}
  .nav{display:flex;gap:4px;flex-wrap:wrap;margin-left:auto}
  .nav a{text-decoration:none;color:var(--muted);font-size:14.5px;font-weight:600;padding:7px 11px;border-radius:8px}
  .nav a:hover{background:var(--accent-soft);color:var(--accent)}
  .nav a.active{background:var(--accent-soft);color:var(--accent)}
  .wrap-head{max-width:1040px;margin:0 auto;padding:0 20px}
  .crumbs{font-size:13px;color:var(--muted);padding:14px 0 0}
  .crumbs a{color:var(--muted);text-decoration:none}
  .crumbs a:hover{color:var(--accent)}
  .crumbs span{margin:0 6px;opacity:.6}
  .hero{padding:36px 0 26px}
  .hero h1{max-width:24ch}
  .hero .lead{margin-bottom:16px}
  .search{display:flex;gap:10px;flex-wrap:wrap;align-items:center;background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:14px}
  .search input{flex:1 1 260px;padding:12px 14px;border:1px solid var(--line);border-radius:9px;background:var(--bg);color:var(--ink);font:15px inherit}
  .search button{padding:12px 18px;border:0;border-radius:9px;background:var(--accent);color:#fff;font-weight:700;font-size:15px;cursor:pointer}
  .hint{font-size:13.5px;color:var(--muted);margin-top:8px}
  .chips{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}
  .chip{font-size:13.5px;padding:6px 11px;border:1px solid var(--line);border-radius:999px;text-decoration:none;color:var(--ink);background:var(--panel)}
  .chip:hover{border-color:var(--accent);color:var(--accent)}
  .grid{display:grid;gap:14px}
  @media(min-width:760px){.grid.g2{grid-template-columns:1fr 1fr}.grid.g3{grid-template-columns:repeat(3,1fr)}}
  .card{display:block;text-decoration:none;color:inherit;background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:16px;transition:.15s}
  a.card:hover{border-color:var(--accent);box-shadow:0 0 0 3px var(--accent-soft)}
  .card .title{font-weight:700;font-size:17px;margin-bottom:6px}
  .card .situation{color:var(--muted);font-size:14.5px}
  .card .meta{margin-top:10px;display:flex;gap:8px;align-items:center;flex-wrap:wrap}
  .badge{font-size:11.5px;font-weight:700;padding:3px 9px;border-radius:999px}
  .badge.ok{background:var(--ok-soft);color:var(--ok)}
  .badge.warn{background:var(--warn-soft);color:var(--warn)}
  .badge.info{background:var(--accent-soft);color:var(--accent)}
  .norm{font-size:12.5px;color:var(--muted)}
  .steps{counter-reset:s;display:grid;gap:12px}
  .step{display:flex;gap:14px;align-items:flex-start;background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:15px}
  .step:before{counter-increment:s;content:counter(s);flex:none;width:30px;height:30px;border-radius:9px;background:var(--accent);color:#fff;font-weight:800;display:flex;align-items:center;justify-content:center;font-size:14px}
  .step b{display:block;margin-bottom:3px}
  details{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:12px 15px;margin-bottom:9px}
  summary{cursor:pointer;font-weight:600}
  details[open] summary{margin-bottom:8px}
  .legal-card{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:16px;margin-bottom:12px}
  .legal-card h4{margin:0 0 6px;font-size:16px}
  blockquote{margin:10px 0;padding:10px 14px;border-left:3px solid var(--accent);background:var(--accent-soft);border-radius:0 8px 8px 0;font-size:15px}
  .src{font-size:13px;color:var(--muted);margin-top:8px}
  ol,ul{padding-left:22px}
  li{margin:8px 0}
  form.docform{display:grid;gap:12px}
  label{display:grid;gap:5px;font-size:14px;font-weight:600}
  label.check{grid-template-columns:auto 1fr;align-items:center;gap:8px}
  label.check small{grid-column:2}
  label small{font-weight:400;color:var(--muted);font-size:12.5px}
  input,textarea{padding:10px 12px;border:1px solid var(--line);border-radius:8px;background:var(--panel);color:var(--ink);font:15px inherit;width:100%}
  button{padding:11px 18px;border:0;border-radius:8px;background:var(--accent);color:#fff;font-weight:700;font-size:15px;cursor:pointer}
  button.ghost{background:transparent;color:var(--accent);border:1px solid var(--accent)}
  button:disabled{opacity:.5;cursor:default}
  .doc{background:#fff;color:#111;border:1px solid var(--line);border-radius:10px;padding:26px;font-family:"Times New Roman",Times,serif;font-size:15px;line-height:1.5;white-space:pre-wrap}
  .privacy{background:var(--ok-soft);color:var(--ok);border-radius:8px;padding:10px 14px;font-size:14px;font-weight:600}
  .cta{border:1px dashed var(--line);border-radius:10px;padding:14px;background:var(--panel)}
  .cta .label{font-size:12px;font-weight:700;color:var(--muted);letter-spacing:.08em;text-transform:uppercase}
  footer.site-foot{background:var(--panel);border-top:1px solid var(--line);margin-top:20px}
  footer.site-foot .cols{max-width:1040px;margin:0 auto;padding:26px 20px;display:grid;gap:22px}
  @media(min-width:760px){footer.site-foot .cols{grid-template-columns:repeat(3,1fr)}}
  footer.site-foot h4{margin:0 0 8px;font-size:14px}
  footer.site-foot a{display:block;color:var(--muted);text-decoration:none;font-size:14px;margin-bottom:6px}
  footer.site-foot a:hover{color:var(--accent)}
  footer.site-foot .fine{max-width:1040px;margin:0 auto;padding:0 20px 26px;color:var(--muted);font-size:13px}
  footer.site-foot .fine a{display:inline;font-size:inherit;margin:0}
  @media print{
    .site-head,footer.site-foot,form.docform,.cta,.privacy,.term-card,.badge-row,.branches,.steps-sec,.legal-sec,.check-sec,#doc-sec > h2,.crumbs,.related{display:none!important}
    body{background:#fff;color:#000}
    section{border:0;padding:0}
    #doc-sec{padding:0}
    .grid{display:block}
    .doc{border:0;padding:0;font-size:12.5pt;line-height:1.45}
  }
`;

export function page({ title, description, active = '', body, canonical = '' }) {
  const nav = NAV.map(
    (n) => `<a href="${n.href}"${n.key === active ? ' class="active"' : ''}>${esc(n.label)}</a>`,
  ).join('');
  const pageUrl = canonical || SITE + '/';
  const ogImage = `${SITE}/og-image.png`;
  return `<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
${canonical ? `<link rel="canonical" href="${esc(canonical)}">` : ''}
<link rel="icon" href="/favicon.ico" sizes="32x32">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/favicon-192.png" type="image/png" sizes="192x192">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<meta name="theme-color" content="#1a4f9c">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Правопонятно">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(pageUrl)}">
<meta property="og:image" content="${esc(ogImage)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:locale" content="ru_RU">
<meta name="twitter:card" content="summary_large_image">
<style>${SITE_CSS}</style>
</head>
<body>
<header class="site-head">
  <div class="row">
    <a class="brand" href="/">Право<span>понятно</span></a>
    <nav class="nav">${nav}</nav>
  </div>
</header>
<div class="wrap">
${body}
</div>
<footer class="site-foot">
  <div class="cols">
    <div>
      <h4>Ситуации</h4>
      <a href="/situacii/">Все ситуации</a>
      <a href="/situacii/#ispolnitelnoe-proizvodstvo">Исполнительное производство</a>
      <a href="/kak-eto-rabotaet/">Как это работает</a>
    </div>
    <div>
      <h4>Проект</h4>
      <a href="/o-proekte/">О проекте и как мы зарабатываем</a>
      <a href="/otkrytaya-baza/">Открытая база шаблонов</a>
      <a href="${REPO}" rel="noopener">Исходный код на GitHub</a>
    </div>
    <div>
      <h4>Важное</h4>
      <a href="/o-proekte/#disclaimer">Это не юридическая услуга</a>
      <a href="/o-proekte/#data">Данные и статистика</a>
      <a href="/otkrytaya-baza/#verify">Как мы проверяем нормы</a>
    </div>
  </div>
  <div class="fine">
    Документы формируются в вашем браузере: данные форм никуда не отправляются. Для обезличенной статистики
    посещений используется Яндекс.Метрика (cookie; Вебвизор и аналитика форм отключены) —
    <a href="/o-proekte/#data">подробнее</a>. Сервис автоматизирует оформление документов по открытому
    закону и утверждённым шаблонам и не отвечает за исход дела.
  </div>
</footer>
${METRIKA}
</body>
</html>
`;
}

export const crumbs = (items) =>
  `<div class="crumbs">${items
    .map((i, idx) => (idx === items.length - 1 ? `<b>${esc(i.label)}</b>` : `<a href="${i.href}">${esc(i.label)}</a>`))
    .join('<span>/</span>')}</div>`;

export function nodeCard(node) {
  const audited = node.audit?.status === 'approved';
  return `        <a class="card" href="/${esc(node.id)}/">
          <div class="title">${esc(node.title)}</div>
          <div class="situation">${esc(node.situation)}</div>
          <div class="meta">
            <span class="badge ${audited ? 'ok' : 'warn'}">${audited ? 'аудит пройден' : 'ждёт аудита'}</span>
            <span class="norm">норм: ${(node.legal_basis ?? []).length}</span>
            <span class="norm">полей в документе: ${(node.field_defs ?? []).length}</span>
          </div>
        </a>`;
}

export function related(nodes, currentId) {
  const others = nodes.filter((n) => n.id !== currentId);
  if (!others.length) return '';
  return `  <section class="related">
    <h2>Другие ситуации</h2>
    <div class="grid g2">
${others.map(nodeCard).join('\n')}
    </div>
    <p class="hint">Все ситуации — в <a href="/situacii/">каталоге</a>.</p>
  </section>`;
}
