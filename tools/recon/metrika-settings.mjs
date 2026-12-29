// Настройки счётчика 116326037: состояния флажков и полный код установки.
import { launch, Cdp } from './browser.mjs';

const ID = 116326037;
await launch({});
const cdp = await new Cdp().connect();
const page = await cdp.newPage();
try {
  await page.navigate(`https://metrika.yandex.ru/settings?id=${ID}&tab=common`, 7000);
  const info = await page.evalJs(`(() => {
    const text = document.body.innerText;
    const start = text.indexOf('Yandex.Metrika counter');
    const endMarker = 'Yandex.Metrika counter';
    const end = text.indexOf(endMarker, start + 1);
    const code = start >= 0 ? text.slice(Math.max(0, start - 10), end >= 0 ? end + 40 : start + 1800) : '';
    return {
      url: location.href,
      title: document.title,
      boxes: [...document.querySelectorAll('input[type=checkbox]')].map(i => ({
        testid: i.getAttribute('data-testid'),
        checked: i.checked,
        text: (i.closest('label')?.innerText || i.parentElement?.parentElement?.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 120),
      })),
      fields: [...document.querySelectorAll('input[type=text]')].map(i => ({ testid: i.getAttribute('data-testid'), name: i.name, value: i.value })).slice(0, 12),
      buttons: [...document.querySelectorAll('button')].map(b => b.innerText.replace(/\\s+/g, ' ').trim()).filter(Boolean).slice(0, 20),
      code,
    };
  })()`);
  process.stdout.write(`URL: ${info.url}\nTITLE: ${info.title}\n\n--- ФЛАЖКИ ---\n`);
  for (const b of info.boxes) process.stdout.write(`${JSON.stringify(b)}\n`);
  process.stdout.write(`\n--- ПОЛЯ ---\n${JSON.stringify(info.fields)}\n\n--- КНОПКИ ---\n${info.buttons.join(' | ')}\n\n--- КОД ---\n${info.code}\n`);
} finally {
  await page.close();
  cdp.close();
}
