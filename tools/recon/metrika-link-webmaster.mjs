// Привязка счётчика 116326037 к Яндекс.Вебмастеру из настроек Метрики.
import { launch, Cdp } from './browser.mjs';

const ID = 116326037;
await launch({});
const cdp = await new Cdp().connect();
const page = await cdp.newPage();
try {
  await page.navigate(`https://metrika.yandex.ru/settings?id=${ID}&tab=common`, 7000);
  await new Promise((r) => setTimeout(r, 2500));
  const before = await page.evalJs(`(() => ({
    text: document.body.innerText.slice(0, 400),
    buttons: [...document.querySelectorAll('button')].filter(b => b.offsetParent !== null).map(b => ({ text: b.innerText.replace(/\\s+/g, ' ').trim().slice(0, 40), disabled: b.disabled })),
  }))()`);
  process.stdout.write('КНОПКИ: ' + JSON.stringify(before.buttons) + '\n');
  const clicked = await page.evalJs(`(() => {
    const btn = [...document.querySelectorAll('button')].find(b => /Привязать к Вебмастеру/i.test(b.innerText) && b.offsetParent !== null);
    if (!btn) return { ok: false };
    btn.click();
    return { ok: true };
  })()`);
  process.stdout.write('клик: ' + JSON.stringify(clicked) + '\n');
  await new Promise((r) => setTimeout(r, 5000));
  const after = await page.evalJs(`(() => ({
    url: location.href,
    text: document.body.innerText.replace(/\\n{2,}/g, '\\n').slice(0, 1600),
    buttons: [...document.querySelectorAll('button')].filter(b => b.offsetParent !== null).map(b => b.innerText.replace(/\\s+/g, ' ').trim().slice(0, 40)).filter(Boolean),
    dialogs: [...document.querySelectorAll('[role=dialog]')].map(d => d.innerText.slice(0, 800)),
  }))()`);
  process.stdout.write(`\nURL: ${after.url}\nТЕКСТ:\n${after.text}\n\nДИАЛОГИ: ${JSON.stringify(after.dialogs)}\nКНОПКИ: ${JSON.stringify(after.buttons)}\n`);
} finally {
  await page.close();
  cdp.close();
}
