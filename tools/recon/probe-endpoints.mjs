// Проверка бесплатных эндпоинтов автодополнения и выдачи (замена Wordstat без ключа).
// Запуск: node tools/recon/probe-endpoints.mjs <outPath>
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
const seed = 'отмена судебного приказа';

const endpoints = [
  ['yandex-suggest', `https://suggest.yandex.ru/suggest-ff.cgi?part=${encodeURIComponent(seed)}&n=10`],
  ['yandex-suggest2', `https://suggest.yandex.ru/suggest-ff.cgi?srv=morda_ru_desktop&part=${encodeURIComponent(seed)}&n=10&uil=ru`],
  ['google-suggest', `https://suggestqueries.google.com/complete/search?client=firefox&hl=ru&q=${encodeURIComponent(seed)}`],
  ['google-suggest2', `https://www.google.com/complete/search?client=chrome&hl=ru&q=${encodeURIComponent(seed)}`],
  ['bing-osjson', `https://api.bing.com/osjson.aspx?query=${encodeURIComponent(seed)}&market=ru-RU`],
  ['bing-as', `https://www.bing.com/AS/Suggestions?qry=${encodeURIComponent(seed)}&csr=1&format=json&mkt=ru-RU`],
  ['ddg-ac', `https://duckduckgo.com/ac/?q=${encodeURIComponent(seed)}&type=list`],
  ['mailru-suggest', `https://suggest.mail.ru/suggest?q=${encodeURIComponent(seed)}&count=10`],
];

const out = [];
for (const [name, url] of endpoints) {
  try {
    const r = await fetch(url, {
      headers: { 'user-agent': UA, 'accept-language': 'ru-RU,ru;q=0.9', accept: '*/*' },
      signal: AbortSignal.timeout(20000),
      redirect: 'follow',
    });
    const b = await r.text();
    out.push(`## ${name} — HTTP ${r.status}, ${b.length} байт`);
    out.push('   ' + b.replace(/\s+/g, ' ').slice(0, 400));
    out.push('');
  } catch (e) {
    out.push(`## ${name} — ОШИБКА: ${e.message}\n`);
  }
}

mkdirSync(dirname(process.argv[2]), { recursive: true });
writeFileSync(process.argv[2], out.join('\n'), 'utf8');
