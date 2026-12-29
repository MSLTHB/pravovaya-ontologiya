// Разведка доступности поисковых бэкендов (Google / Bing с локалью / Яндекс XML).
// Запуск: node tools/probe-engines.mjs <outPath>
import { writeFileSync } from 'node:fs';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
const q = 'отмена судебного приказа 129 ГПК';
const tests = [
  ['bing-mkt-ru', `https://www.bing.com/search?mkt=ru-RU&setlang=ru&cc=RU&q=${encodeURIComponent(q)}`],
  ['google-com', `https://www.google.com/search?hl=ru&num=20&q=${encodeURIComponent(q)}`],
  ['google-ru', `https://www.google.ru/search?hl=ru&q=${encodeURIComponent(q)}`],
  ['yandex-html', `https://yandex.ru/search/?text=${encodeURIComponent(q)}`],
];

const out = [];
for (const [name, url] of tests) {
  try {
    const r = await fetch(url, {
      headers: { 'user-agent': UA, 'accept-language': 'ru-RU,ru;q=0.9', accept: 'text/html,application/xhtml+xml,*/*;q=0.8' },
      signal: AbortSignal.timeout(25000),
      redirect: 'follow',
    });
    const b = await r.text();
    const hostCounts = new Map();
    for (const m of b.matchAll(/href=["'](https?:\/\/[^"']+)["']/gi)) {
      try {
        const h = new URL(m[1]).hostname.replace(/^www\./, '');
        if (/bing\.com|google\.com|google\.ru|gstatic|yandex|schema\.org|w3\.org/.test(h)) continue;
        hostCounts.set(h, (hostCounts.get(h) ?? 0) + 1);
      } catch { /* skip */ }
    }
    out.push(`## ${name} — HTTP ${r.status}, ${b.length} байт, final=${r.url}`);
    out.push(`   капча/блок: ${/smart-captcha|captcha|не робот|unusual traffic|enable-javascript/i.test(b) ? 'ДА' : 'нет'}`);
    out.push(`   хосты: ${[...hostCounts.entries()].sort((a, b2) => b2[1] - a[1]).slice(0, 10).map(([h, c]) => `${h}(${c})`).join(', ') || '(нет)'}`);
    out.push('');
  } catch (e) {
    out.push(`## ${name} — ОШИБКА: ${e.message}\n`);
  }
}

writeFileSync(process.argv[2], out.join('\n'), 'utf8');
