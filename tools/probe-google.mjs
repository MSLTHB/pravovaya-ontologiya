// Проверка: можно ли вытащить выдачу Google без JS (ссылки вида /url?q=).
// Запуск: node tools/probe-google.mjs <outPath>
import { writeFileSync } from 'node:fs';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
const q = 'отмена судебного приказа 129 ГПК РФ образец возражения';
const url = `https://www.google.com/search?hl=ru&gl=ru&num=20&q=${encodeURIComponent(q)}`;

const r = await fetch(url, {
  headers: { 'user-agent': UA, 'accept-language': 'ru-RU,ru;q=0.9', accept: 'text/html,application/xhtml+xml,*/*;q=0.8' },
  signal: AbortSignal.timeout(25000),
  redirect: 'follow',
});
const b = await r.text();

const out = [];
out.push(`HTTP ${r.status}, len=${b.length}`);

const urlQ = [...b.matchAll(/\/url\?q=([^&"']+)/g)].map((m) => decodeURIComponent(m[1]));
out.push(`ссылок /url?q= : ${urlQ.length}`);
for (const u of urlQ.slice(0, 12)) out.push('  ' + u.slice(0, 140));

const h3 = [...b.matchAll(/<h3[^>]*>([\s\S]*?)<\/h3>/gi)].map((m) => m[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
out.push(`заголовков <h3>: ${h3.length}`);
for (const t of h3.slice(0, 12)) out.push('  ' + t.slice(0, 120));

const anchors = [...b.matchAll(/href="(https?:\/\/[^"]+)"/gi)].map((m) => m[1]);
const hosts = new Map();
for (const a of anchors) { try { const h = new URL(a).hostname.replace(/^www\./, ''); hosts.set(h, (hosts.get(h) ?? 0) + 1); } catch {} }
out.push('хосты абсолютных ссылок: ' + ([...hosts.entries()].sort((x, y) => y[1] - x[1]).slice(0, 10).map(([h, c]) => `${h}(${c})`).join(', ') || '(нет)'));

writeFileSync(process.argv[2], out.join('\n'), 'utf8');
