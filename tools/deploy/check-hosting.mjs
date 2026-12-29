// Проверка, что виртуальный хостинг отдаёт сайт для домена (до делегирования DNS):
// запрос идёт на IP хостинга с заголовком Host: pravoponyatno.ru.
import http from 'node:http';

const IP = process.env.CHECK_IP ?? '45.130.41.113';
const HOST = process.env.CHECK_HOST ?? 'pravoponyatno.ru';
const paths = ['/', '/situacii/', '/kak-eto-rabotaet/', '/sudebnyj-prikaz-otmena/', '/robots.txt', '/sitemap.xml', '/no-such-page/'];

function head(path) {
  return new Promise((resolve) => {
    const req = http.request({ host: IP, port: 80, path, headers: { Host: HOST }, timeout: 15000 }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { body += c; });
      res.on('end', () => {
        const title = (body.match(/<title[^>]*>([\s\S]*?)<\/title>/i) ?? [])[1] ?? '';
        resolve({ path, status: res.statusCode, len: body.length, title: title.trim().slice(0, 70) });
      });
    });
    req.on('timeout', () => { req.destroy(); resolve({ path, status: 'таймаут' }); });
    req.on('error', (e) => resolve({ path, status: 'ошибка: ' + e.message }));
    req.end();
  });
}

for (const p of paths) {
  const r = await head(p);
  process.stdout.write(`${String(r.status).padEnd(10)} ${String(r.len ?? '').padEnd(8)} ${r.path}  ${r.title ?? ''}\n`);
}
