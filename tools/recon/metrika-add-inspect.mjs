// Форма добавления счётчика Яндекс.Метрики: разбор полей и кнопок.
import { launch, Cdp } from './browser.mjs';

await launch({});
const cdp = await new Cdp().connect();
const page = await cdp.newPage();
try {
  await page.navigate('https://metrika.yandex.ru/add', 7000);
  const info = await page.evalJs(`(() => ({
    url: location.href,
    title: document.title,
    text: document.body.innerText.replace(/\\n{2,}/g, '\\n').slice(0, 3000),
    inputs: [...document.querySelectorAll('input,textarea,select')].map(i => ({ tag: i.tagName, type: i.type, id: i.id, name: i.name, placeholder: i.placeholder, value: i.value })).slice(0, 40),
    buttons: [...document.querySelectorAll('button')].map(b => b.innerText.replace(/\\s+/g, ' ').trim().slice(0, 50)).filter(Boolean).slice(0, 20),
    labels: [...document.querySelectorAll('label')].map(l => l.innerText.replace(/\\s+/g, ' ').trim().slice(0, 70)).filter(Boolean).slice(0, 30),
  }))()`);
  process.stdout.write(`URL: ${info.url}\nTITLE: ${info.title}\n${info.text}\n\n--- поля ---\n`);
  for (const i of info.inputs) process.stdout.write(`${JSON.stringify(i)}\n`);
  process.stdout.write(`\n--- кнопки ---\n${info.buttons.join(' | ')}\n\n--- подписи ---\n${info.labels.join('\n')}\n`);
} finally {
  await page.close();
  cdp.close();
}
