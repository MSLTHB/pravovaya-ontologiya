// Проверка доступности первоисточников ГПК РФ (ст. 128, 129) из этой сети.
// Запуск: node tools/probe-law-sources.mjs <outPath>
import { writeFileSync } from 'node:fs';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
const candidates = [
  ['pravo.gov.ru-ips', 'http://pravo.gov.ru/proxy/ips/?docbody=&nd=102074724'],
  ['publication-pravo-root', 'http://publication.pravo.gov.ru/'],
  ['consultant-gpk', 'https://www.consultant.ru/document/cons_doc_LAW_39570/'],
  ['garant-gpk', 'https://base.garant.ru/12128809/'],
  ['sudact-gpk', 'https://sudact.ru/law/gpk-rf/'],
];

const out = [];
for (const [name, url] of candidates) {
  try {
    const r = await fetch(url, {
      headers: { 'user-agent': UA, 'accept-language': 'ru-RU,ru;q=0.9', accept: 'text/html,*/*;q=0.8' },
      signal: AbortSignal.timeout(20000),
      redirect: 'follow',
    });
    const body = await r.text();
    const plain = body.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    const has129 = /Статья\s*129/.test(plain) || /судебного приказа/i.test(plain);
    const hasFrame = /Статья\s*128/.test(plain);
    out.push(`## ${name} — HTTP ${r.status}, ${body.length} байт, final=${r.url}`);
    out.push(`   упоминает «судебный приказ»/ст.129: ${has129 ? 'ДА' : 'нет'}; ст.128: ${hasFrame ? 'ДА' : 'нет'}`);
    const i = plain.search(/Статья\s*129|судебного приказа/i);
    if (i >= 0) out.push('   фрагмент: ' + plain.slice(Math.max(0, i - 120), i + 400));
    out.push('');
  } catch (e) {
    out.push(`## ${name} — ОШИБКА: ${e.message}\n`);
  }
}

writeFileSync(process.argv[2], out.join('\n'), 'utf8');
