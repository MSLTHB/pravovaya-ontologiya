// Страница Вебмастера «Метрика» для pravoponyatno.ru: состояние привязки и обход по счётчикам.
import { launch, Cdp } from './browser.mjs';

await launch({});
const cdp = await new Cdp().connect();
const page = await cdp.newPage();
try {
  await page.navigate('https://webmaster.yandex.ru/site/https:pravoponyatno.ru:443/settings/metrika/', 7000);
  await new Promise((r) => setTimeout(r, 2500));
  const info = await page.evalJs(`(() => ({
    url: location.href,
    text: document.body.innerText.replace(/\\n{2,}/g, '\\n').slice(0, 2200),
    boxes: [...document.querySelectorAll('input[type=checkbox]')].map(i => ({ checked: i.checked, testid: i.getAttribute('data-testid'), text: (i.closest('label')?.innerText || i.parentElement?.parentElement?.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 120) })),
    buttons: [...document.querySelectorAll('button')].filter(b => b.offsetParent !== null).map(b => ({ text: b.innerText.replace(/\\s+/g, ' ').trim().slice(0, 40), disabled: b.disabled })).slice(0, 20),
  }))()`);
  process.stdout.write(`URL: ${info.url}\n${info.text}\n\nФЛАЖКИ: ${JSON.stringify(info.boxes)}\nКНОПКИ: ${JSON.stringify(info.buttons)}\n`);
} finally {
  await page.close();
  cdp.close();
}
