// Отчёт «Просмотры URL» и «Страницы входа» счётчика 116326037 — проверить, нет ли file:// и мусора.
import { launch, Cdp } from './browser.mjs';

const ID = 116326037;
await launch({});
const cdp = await new Cdp().connect();
const page = await cdp.newPage();
try {
  await page.navigate(`https://metrika.yandex.ru/overview?id=${ID}`, 7000);
  await new Promise((r) => setTimeout(r, 2500));
  const hrefs = await page.evalJs(`(() => {
    const out = {};
    for (const a of document.querySelectorAll('a')) {
      const t = a.innerText.replace(/\\s+/g, ' ').trim();
      if (t === 'Просмотры URL' || t === 'Страницы входа' || t === 'Заголовки страниц') out[t] = a.getAttribute('href');
    }
    return out;
  })()`);
  process.stdout.write('ссылки: ' + JSON.stringify(Object.keys(hrefs)) + '\n');
  for (const [name, href] of Object.entries(hrefs)) {
    await page.navigate('https://metrika.yandex.ru' + href, 7000);
    await new Promise((r) => setTimeout(r, 4000));
    const info = await page.evalJs(`(() => ({
      url: location.href,
      title: document.title,
      text: document.body.innerText.replace(/\\n{2,}/g, '\\n').slice(0, 1800),
    }))()`);
    process.stdout.write(`\n===== ${name} =====\n${info.title}\n${info.text}\n`);
  }
} finally {
  await page.close();
  cdp.close();
}
