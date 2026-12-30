// Проверка счётчика Метрики: открыть живой сайт в браузере (счётчик должен отправить визит)
// и через небольшой пауза показать статистику счётчика 116326037.
import { launch, Cdp } from './browser.mjs';

await launch({});
const cdp = await new Cdp().connect();
const page = await cdp.newPage();
try {
  await page.navigate('https://pravoponyatno.ru/', 6000);
  const info = await page.evalJs(`(() => ({
    url: location.href,
    title: document.title,
    ym: typeof window.ym,
    hasTag: !!document.querySelector('script[src*="mc.yandex.ru/metrika/tag.js"]'),
    text: document.body.innerText.slice(0, 120),
  }))()`);
  process.stdout.write(`визит: ${JSON.stringify(info)}\n`);
  await new Promise((r) => setTimeout(r, 4000));
  await page.navigate('https://metrika.yandex.ru/list', 5000);
  const list = await page.evalJs(`(() => ({
    text: document.body.innerText.replace(/\\n{2,}/g, '\\n').slice(0, 1200),
  }))()`);
  process.stdout.write(`\nсписок счётчиков:\n${list.text}\n`);
} finally {
  await page.close();
  cdp.close();
}
