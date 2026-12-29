// Добавление сайта в Яндекс.Вебмастер: разбор формы и вывод вариантов подтверждения.
import { launch, Cdp } from './browser.mjs';

const SITE = process.argv[2] ?? 'https://pravoponyatno.ru';

await launch({});
const cdp = await new Cdp().connect();
const page = await cdp.newPage();
try {
  await page.navigate('https://webmaster.yandex.ru/sites/add/', 6000);
  const form = await page.evalJs(`(() => ({
    url: location.href,
    text: document.body.innerText.replace(/\\n{2,}/g, '\\n').slice(0, 1200),
    inputs: [...document.querySelectorAll('input,textarea')].map(i => ({ type: i.type, id: i.id, name: i.name, placeholder: i.placeholder })).slice(0, 10),
    buttons: [...document.querySelectorAll('button')].map(b => b.innerText.replace(/\\s+/g, ' ').trim().slice(0, 40)).filter(Boolean).slice(0, 10),
  }))()`);
  process.stdout.write(`URL: ${form.url}\n${form.text}\n\nполя: ${JSON.stringify(form.inputs)}\nкнопки: ${form.buttons.join(' | ')}\n`);

  const filled = await page.evalJs(`(() => {
    const el = [...document.querySelectorAll('input')].find(i => (i.placeholder || '').includes('адрес сайта'));
    if (!el) return { ok: false, placeholders: [...document.querySelectorAll('input')].map(i => i.placeholder) };
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    el.focus();
    setter.call(el, ${JSON.stringify(SITE)});
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.blur();
    const btn = [...document.querySelectorAll('button')].find(b => /^Добавить$/i.test(b.innerText.trim()));
    if (btn) btn.click();
    return { ok: true, value: el.value, button: btn ? btn.innerText.trim() : null };
  })()`);
  process.stdout.write('\nотправка формы: ' + JSON.stringify(filled) + '\n');
  await new Promise((r) => setTimeout(r, 6000));
  const after = await page.evalJs(`(() => ({
    url: location.href,
    text: document.body.innerText.replace(/\\n{2,}/g, '\\n').slice(0, 2000),
  }))()`);
  process.stdout.write(`\nпосле отправки: ${after.url}\n${after.text}\n`);
} finally {
  await page.close();
  cdp.close();
}
