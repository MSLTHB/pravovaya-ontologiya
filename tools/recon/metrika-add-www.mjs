// Добавить второй адрес (www.pravoponyatno.ru) в счётчик 116326037.
import { launch, Cdp } from './browser.mjs';

const ID = 116326037;
await launch({});
const cdp = await new Cdp().connect();
const page = await cdp.newPage();
try {
  await page.navigate(`https://metrika.yandex.ru/settings?id=${ID}&tab=common`, 7000);
  const add = await page.evalJs(`(() => {
    const btn = [...document.querySelectorAll('button')].find(b => /Добавить адрес/i.test(b.innerText) && b.offsetParent !== null);
    if (!btn) return { ok: false };
    btn.click();
    return { ok: true };
  })()`);
  process.stdout.write('клик «Добавить адрес»: ' + JSON.stringify(add) + '\n');
  await new Promise((r) => setTimeout(r, 1500));
  const inputs = await page.evalJs(`[...document.querySelectorAll('input[type=text]')].map(i => ({ name: i.name, testid: i.getAttribute('data-testid'), value: i.value }))`);
  process.stdout.write('поля после добавления: ' + JSON.stringify(inputs) + '\n');
  const filled = await page.evalJs(`(() => {
    function setVal(el, v){ const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set; setter.call(el, v); el.dispatchEvent(new Event('input', {bubbles:true})); el.dispatchEvent(new Event('change', {bubbles:true})); el.blur(); }
    const el = [...document.querySelectorAll('input[type=text]')].find(i => (i.name || '').startsWith('Urls.') && !String(i.value || '').trim());
    if (!el) return { ok: false };
    setVal(el, 'www.pravoponyatno.ru');
    return { ok: true, name: el.name, value: el.value };
  })()`);
  process.stdout.write('заполнение второго адреса: ' + JSON.stringify(filled) + '\n');
  await new Promise((r) => setTimeout(r, 1500));
  const saved = await page.evalJs(`(() => {
    const btn = [...document.querySelectorAll('button')].find(b => /^Сохранить$/i.test(b.innerText.trim()) && b.offsetParent !== null && !b.disabled);
    if (!btn) return { ok: false, buttons: [...document.querySelectorAll('button')].filter(b => b.offsetParent !== null).map(b => b.innerText.trim()).slice(0, 20) };
    btn.click();
    return { ok: true };
  })()`);
  process.stdout.write('клик «Сохранить»: ' + JSON.stringify(saved) + '\n');
  await new Promise((r) => setTimeout(r, 6000));
  const after = await page.evalJs(`(() => ({
    url: location.href,
    text: document.body.innerText.slice(0, 800),
    urls: [...document.querySelectorAll('input[type=text]')].map(i => ({ name: i.name, value: i.value })).filter(i => (i.name||'').startsWith('Urls.') || /pravoponyatno/.test(i.value)),
  }))()`);
  process.stdout.write(`\nURL: ${after.url}\nАДРЕСА: ${JSON.stringify(after.urls)}\n${after.text}\n`);
} finally {
  await page.close();
  cdp.close();
}
