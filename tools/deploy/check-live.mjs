// Проверка живого сайта по домену: HTTPS, сертификат, коды ответов, наличие noindex.
//   node tools/deploy/check-live.mjs [https://pravoponyatno.ru]
const base = (process.argv[2] ?? 'https://pravoponyatno.ru').replace(/\/$/, '');
const paths = process.argv.length > 3
  ? process.argv.slice(3)
  : [
      '/',
      '/situacii/',
      '/kak-eto-rabotaet/',
      '/otkrytaya-baza/',
      '/o-proekte/',
      '/sudebnyj-prikaz-otmena/',
      '/sudebnyj-prikaz-vosstanovlenie-sroka/',
      '/povorot-ispolneniya-i-vozvrat/',
      '/zhaloba-na-sudebnogo-pristava/',
      '/ispolnitelskij-sbor-vozvrat/',
      '/sudebnyj-prikaz-umershij-dolzhnik/',
      '/osparivanie-postanovleniya-o-vzyskanii-sbora/',
      '/umenshenie-ili-osvobozhdenie-ot-sbora/',
      '/obzhalovanie-prikaza-v-kassacii/',
      '/otmena-prikaza-v-arbitrazhnom-sude/',
      '/obzhalovanie-prikaza-arbitrazhnogo-suda-v-kassacii/',
      '/favicon.ico',
      '/favicon.svg',
      '/apple-touch-icon.png',
      '/og-image.png',
      '/robots.txt',
      '/sitemap.xml',
      '/net-takoy-stranicy/',
    ];

let failures = 0;
for (const p of paths) {
  const url = base + p;
  try {
    const r = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(20000) });
    const body = await r.text();
    const title = (body.match(/<title[^>]*>([\s\S]*?)<\/title>/i) ?? [])[1] ?? '';
    const noindex = /name="robots"[^>]*noindex/.test(body);
    const canonical = (body.match(/rel="canonical" href="([^"]+)"/i) ?? [])[1] ?? '';
    const expect404 = p === '/net-takoy-stranicy/';
    const ok = expect404 ? r.status === 404 : r.status === 200;
    if (!ok) failures++;
    process.stdout.write(
      `${ok ? 'OK  ' : 'ФЕЙЛ'} ${String(r.status).padEnd(4)} ${p.padEnd(38)} ${noindex ? '[noindex] ' : ''}${canonical ? 'canonical: ' + canonical : ''} ${title.trim().slice(0, 45)}\n`,
    );
  } catch (e) {
    failures++;
    process.stdout.write(`ФЕЙЛ ${url} — ${e.message}\n`);
  }
}
process.stdout.write(failures ? `\nпровалов: ${failures}\n` : '\nвсе страницы отвечают как ожидается\n');
process.exit(failures ? 1 : 0);
