// Подтверждение прав на сайт в Яндекс.Вебмастере (кнопка «Подтвердить»).
import { launch, Cdp } from './browser.mjs';

const SITE = process.argv[2] ?? 'pravoponyatno.ru';
await launch({});
const cdp = await new Cdp().connect();
const page = await cdp.newPage();
try {
  const url = `https://webmaster.yandex.ru/site/https:${SITE}:443/settings/access/`;
  await page.navigate(url, 6000);
  const before = await page.evalJs(`(() => ({
    url: location.href,
    text: document.body.innerText.replace(/\\n{2,}/g, '\\n').slice(0, 400),
    buttons: [...document.querySelectorAll('button')].map(b => b.innerText.replace(/\\s+/g, ' ').trim()).filter(Boolean).slice(0, 12),
  }))()`);
  process.stdout.write(`страница: ${before.url}\nкнопки: ${before.buttons.join(' | ')}\n${before.text}\n`);

  const clicked = await page.evalJs(`(() => {
    const btn = [...document.querySelectorAll('button')].find(b => /^Подтвердить$/i.test(b.innerText.trim()));
    if (!btn) return { ok: false, buttons: [...document.querySelectorAll('button')].map(b => b.innerText.trim()).slice(0, 12) };
    btn.click();
    return { ok: true };
  })()`);
  process.stdout.write('\nклик: ' + JSON.stringify(clicked) + '\n');
  await new Promise((r) => setTimeout(r, 8000));
  const after = await page.evalJs(`(() => ({
    url: location.href,
    text: document.body.innerText.replace(/\\n{2,}/g, '\\n').slice(0, 900),
  }))()`);
  process.stdout.write(`\nпосле подтверждения: ${after.url}\n${after.text}\n`);
} finally {
  await page.close();
  cdp.close();
}
