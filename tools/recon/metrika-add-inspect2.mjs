// Детальный разбор флажков формы добавления счётчика Метрики.
import { launch, Cdp } from './browser.mjs';

await launch({});
const cdp = await new Cdp().connect();
const page = await cdp.newPage();
try {
  await page.navigate('https://metrika.yandex.ru/add', 7000);
  const info = await page.evalJs(`(() => ({
    url: location.href,
    boxes: [...document.querySelectorAll('input[type=checkbox]')].map(i => ({
      checked: i.checked,
      name: i.name,
      id: i.id,
      value: i.value,
      outer: i.outerHTML.slice(0, 300),
      parentText: (i.closest('label')?.innerText || i.parentElement?.parentElement?.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 200),
    })),
    selects: [...document.querySelectorAll('select')].map(s => ({ name: s.name, value: s.value, options: [...s.options].map(o => o.text).slice(0, 30) })),
    inputs2: [...document.querySelectorAll('input')].map(i => i.outerHTML.slice(0, 260)),
  }))()`);
  process.stdout.write(`URL: ${info.url}\n\n--- ФЛАЖКИ ---\n`);
  for (const b of info.boxes) process.stdout.write(`${JSON.stringify(b)}\n`);
  process.stdout.write(`\n--- INPUTS ---\n${info.inputs2.join('\n')}\n`);
  process.stdout.write(`\n--- SELECT ---\n${JSON.stringify(info.selects)}\n`);
} finally {
  await page.close();
  cdp.close();
}
