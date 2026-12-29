// Проверка бесплатных поисковых бэкендов вместо Bing:
// публичные SearXNG-инстансы (JSON) + Mojeek + Marginalia + Yep.
//   node tools/recon/probe-engines2.mjs <outPath>
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
const query = 'отмена судебного приказа 129 ГПК РФ образец';

function hostsOf(html) {
  const counts = new Map();
  for (const m of html.matchAll(/href=["'](https?:\/\/[^"']+)["']/gi)) {
    try {
      const h = new URL(m[1]).hostname.replace(/^www\./, '');
      counts.set(h, (counts.get(h) ?? 0) + 1);
    } catch { /* skip */ }
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([h, c]) => `${h}(${c})`);
}

const out = [];

// 1. Список живых публичных инстансов SearXNG
let instances = [];
try {
  const r = await fetch('https://searx.space/data/instances.json', {
    headers: { 'user-agent': UA },
    signal: AbortSignal.timeout(40000),
  });
  const data = await r.json();
  instances = Object.entries(data.instances ?? {})
    .map(([url, info]) => ({
      url: url.replace(/\/$/, ''),
      ok: info?.http?.status_code === 200,
      version: info?.version ?? '',
      net: info?.network_type ?? '',
      uptime: info?.timing?.uptime?.uptimeMonth ?? 0,
    }))
    .filter((i) => i.ok && i.net === 'normal')
    .sort((a, b) => b.uptime - a.uptime);
  out.push(`# Инстансы SearXNG: живых ${instances.length} (источник searx.space)`);
  out.push('');
} catch (e) {
  out.push(`# searx.space недоступен: ${e.message}`);
  out.push('');
}

// 2. Проверка JSON-выдачи на лучших инстансах
let tested = 0;
for (const inst of instances.slice(0, 12)) {
  if (tested >= 6) break;
  const url = `${inst.url}/search?q=${encodeURIComponent(query)}&format=json&language=ru`;
  try {
    const r = await fetch(url, {
      headers: { 'user-agent': UA, accept: 'application/json,text/html;q=0.8,*/*;q=0.5', 'accept-language': 'ru-RU,ru;q=0.9' },
      signal: AbortSignal.timeout(20000),
      redirect: 'follow',
    });
    if (r.status !== 200) {
      out.push(`## ${inst.url} — HTTP ${r.status}`);
      continue;
    }
    const text = await r.text();
    let parsed = null;
    try { parsed = JSON.parse(text); } catch { /* не JSON */ }
    if (!parsed?.results) {
      out.push(`## ${inst.url} — JSON недоступен (${text.slice(0, 60).replace(/\s+/g, ' ')}…)`);
      continue;
    }
    tested++;
    const hosts = [...new Set(parsed.results.map((x) => {
      try { return new URL(x.url).hostname.replace(/^www\./, ''); } catch { return ''; }
    }).filter(Boolean))].slice(0, 10);
    out.push(`## ${inst.url} — JSON OK, результатов ${parsed.results.length}, версия ${inst.version}`);
    out.push('   хосты: ' + hosts.join(', '));
    out.push('   примеры:');
    for (const x of parsed.results.slice(0, 5)) out.push(`     - ${x.title?.slice(0, 90)} — ${x.url?.slice(0, 90)}`);
    out.push('');
  } catch (e) {
    out.push(`## ${inst.url} — ОШИБКА ${e.message}`);
  }
}
if (tested === 0) {
  out.push('Итог: ни один инстанс не отдал JSON — публичный метапоиск как источник не годится, нужен свой браузер/инстанс.');
  out.push('');
}

// 3. Прочие бесплатные бэкенды
const others = [
  ['mojeek-html', `https://www.mojeek.com/search?q=${encodeURIComponent(query)}`],
  ['marginalia-api', `https://api.marginalia.nu/public/search/${encodeURIComponent(query)}?index=0`],
  ['yep-html', `https://yep.com/web?q=${encodeURIComponent(query)}`],
];
for (const [name, url] of others) {
  try {
    const r = await fetch(url, {
      headers: { 'user-agent': UA, 'accept-language': 'ru-RU,ru;q=0.9' },
      signal: AbortSignal.timeout(20000),
    });
    const body = await r.text();
    out.push(`## ${name} — HTTP ${r.status}, ${body.length} байт`);
    out.push('   хосты: ' + (hostsOf(body).join(', ') || '(нет)' ));
    out.push('');
  } catch (e) {
    out.push(`## ${name} — ОШИБКА ${e.message}\n`);
  }
}

mkdirSync(dirname(process.argv[2]), { recursive: true });
writeFileSync(process.argv[2], out.join('\n'), 'utf8');
