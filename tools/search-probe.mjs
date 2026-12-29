// Сравнение поисковых бэкендов, доступных без ключа, на русском юридическом запросе.
// Запуск: node tools/search-probe.mjs <outPath>
import { writeFileSync } from 'node:fs';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
const query = 'отмена судебного приказа ст 129 ГПК РФ образец возражения';

const engines = [
  ['bing-html', (q) => `https://www.bing.com/search?setlang=ru&cc=RU&q=${encodeURIComponent(q)}`],
  ['ddg-lite', (q) => `https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(q)}`],
  ['ddg-html', (q) => `https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}`],
  ['mailru', (q) => `https://go.mail.ru/search?q=${encodeURIComponent(q)}`],
  ['mojeek', (q) => `https://www.mojeek.com/search?q=${encodeURIComponent(q)}`],
  ['searx-be', (q) => `https://searx.be/search?q=${encodeURIComponent(q)}&language=ru`],
  ['startpage', (q) => `https://www.startpage.com/sp/search?query=${encodeURIComponent(q)}`],
];

const out = [];
for (const [name, build] of engines) {
  const url = build(query);
  try {
    const res = await fetch(url, {
      headers: { 'user-agent': UA, 'accept-language': 'ru-RU,ru;q=0.9', accept: 'text/html,*/*;q=0.8' },
      signal: AbortSignal.timeout(25000),
      redirect: 'follow',
    });
    const body = await res.text();
    const links = [...body.matchAll(/href="(https?:\/\/[^"]+)"/gi)]
      .map((m) => m[1])
      .filter((u) => !/bing\.com|duckduckgo\.com|microsoft|mojeek\.com|searx|startpage\.com|w3\.org|gstatic/.test(u));
    const hostCounts = new Map();
    for (const u of links) {
      try {
        const h = new URL(u).hostname.replace(/^www\./, '');
        hostCounts.set(h, (hostCounts.get(h) ?? 0) + 1);
      } catch { /* skip */ }
    }
    const top = [...hostCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
    out.push(`## ${name} — HTTP ${res.status}, ${body.length} байт, ссылок ${links.length}`);
    out.push(top.map(([h, c]) => `   ${h} (${c})`).join('\n') || '   (ссылок нет)');
    out.push(`   признак капчи/блока: ${/captcha|are you a robot|Подтвердите|не робот/i.test(body) ? 'ДА' : 'нет'}`);
    out.push('');
  } catch (e) {
    out.push(`## ${name} — ОШИБКА: ${e.message}\n`);
  }
}

const p = process.argv[2];
if (p) writeFileSync(p, out.join('\n'), 'utf8');
else process.stdout.write(out.join('\n'));
