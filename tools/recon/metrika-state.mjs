// Состояние Яндекс.Метрики: список счётчиков и данные аккаунта.
import { launch, Cdp } from './browser.mjs';

await launch({});
const cdp = await new Cdp().connect();
const page = await cdp.newPage();
try {
  for (const [label, url] of [
    ['главная Метрики', 'https://metrika.yandex.ru/dashboard'],
    ['список счётчиков', 'https://metrika.yandex.ru/list'],
  ]) {
    await page.navigate(url, 7000);
    const info = await page.evalJs(`(() => ({
      url: location.href,
      title: document.title,
      text: document.body.innerText.replace(/\\n{2,}/g, '\\n').slice(0, 1800),
      links: [...document.querySelectorAll('a')].map(a => ({ text: a.innerText.replace(/\\s+/g, ' ').trim().slice(0, 60), href: a.getAttribute('href') })).filter(l => l.text).slice(0, 40),
    }))()`);
    process.stdout.write(`\n===== ${label} =====\nURL: ${info.url}\nTITLE: ${info.title}\n${info.text}\n--- ссылки ---\n`);
    for (const l of info.links) process.stdout.write(`${l.text} → ${l.href}\n`);
  }
} finally {
  await page.close();
  cdp.close();
}
