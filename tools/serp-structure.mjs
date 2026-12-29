// Разбор разметки SERP: какие селекторы реально содержат результаты.
// Запуск: node tools/serp-structure.mjs <outPath>
import { writeFileSync } from 'node:fs';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
const q = 'отмена судебного приказа 129 ГПК РФ';
const targets = [
  ['bing', `https://www.bing.com/search?setlang=ru&cc=RU&q=${encodeURIComponent(q)}`],
  ['ddg-lite', `https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(q)}`],
  ['yandex', `https://yandex.ru/search/?text=${encodeURIComponent(q)}`],
];

const out = [];
for (const [name, url] of targets) {
  try {
    const res = await fetch(url, {
      headers: { 'user-agent': UA, 'accept-language': 'ru-RU,ru;q=0.9', accept: 'text/html,application/xhtml+xml,*/*;q=0.8' },
      signal: AbortSignal.timeout(25000),
      redirect: 'follow',
    });
    const body = await res.text();
    const hrefs = [...body.matchAll(/href=["']([^"']+)["']/gi)].map((m) => m[1]);
    const absolute = hrefs.filter((h) => /^https?:\/\//i.test(h));
    const external = absolute.filter((h) => !new RegExp(name === 'bing' ? 'bing\\.com' : name === 'yandex' ? 'yandex\\.' : 'duckduckgo\\.com', 'i').test(h));
    out.push(`## ${name} — HTTP ${res.status}, ${body.length} байт`);
    out.push(`   href всего ${hrefs.length}, абсолютных ${absolute.length}, внешних ${external.length}`);
    out.push(`   маркеры: b_algo=${body.includes('b_algo')} result__a=${body.includes('result__a')} serp-item=${body.includes('serp-item')} organic=${body.includes('organic')}`);
    out.push('   внешние примеры:');
    for (const h of external.slice(0, 8)) out.push('     ' + h.slice(0, 160));
    out.push('   первые href:');
    for (const h of hrefs.slice(0, 6)) out.push('     ' + h.slice(0, 160));
    out.push('');
  } catch (e) {
    out.push(`## ${name} — ОШИБКА ${e.message}\n`);
  }
}

const p = process.argv[2];
if (p) writeFileSync(p, out.join('\n'), 'utf8');
else process.stdout.write(out.join('\n'));
