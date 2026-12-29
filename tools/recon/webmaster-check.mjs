// Состояние сайта в Вебмастере: подтверждение прав и список карт сайта.
import { launch, Cdp } from './browser.mjs';

const SITE = 'pravoponyatno.ru';
await launch({});
const cdp = await new Cdp().connect();
const page = await cdp.newPage();
try {
  for (const [label, url] of [
    ['сводка', `https://webmaster.yandex.ru/site/https:${SITE}:443/dashboard/`],
    ['карты сайта', `https://webmaster.yandex.ru/site/https:${SITE}:443/indexing/sitemap/`],
  ]) {
    await page.navigate(url, 6000);
    const info = await page.evalJs(`(() => ({
      url: location.href,
      text: document.body.innerText.replace(/\\n{2,}/g, '\\n').slice(0, 1100),
    }))()`);
    process.stdout.write(`\n===== ${label} =====\n${info.text}\n`);
  }
} finally {
  await page.close();
  cdp.close();
}
