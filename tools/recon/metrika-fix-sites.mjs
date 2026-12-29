// Исправить адреса счётчика: убрать неверный www-адрес, включить «Включая поддомены», сохранить.
import { launch, Cdp } from './browser.mjs';

const ID = 116326037;
await launch({});
const cdp = await new Cdp().connect();
const page = await cdp.newPage();
try {
  await page.navigate(`https://metrika.yandex.ru/settings?id=${ID}&tab=common`, 7000);
  const prep = await page.evalJs(`(() => {
    function setVal(el, v){ const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set; setter.call(el, v); el.dispatchEvent(new Event('input', {bubbles:true})); el.dispatchEvent(new Event('change', {bubbles:true})); el.blur(); }
    const sub = document.querySelector('[data-testid="subdomains-included"]');
    if (sub && !sub.checked) sub.click();
    const bad = document.querySelector('[name="Urls.1.Value"]');
    if (bad) setVal(bad, '');
    return { subChecked: sub ? sub.checked : null, badValue: bad ? bad.value : null };
  })()`);
  process.stdout.write('подготовка: ' + JSON.stringify(prep) + '\n');
  await new Promise((r) => setTimeout(r, 2000));
  const pre = await page.evalJs(`(() => {
    const btn = [...document.querySelectorAll('button')].find(b => /^Сохранить$/i.test(b.innerText.trim()));
    return { saveFound: !!btn, saveDisabled: btn ? btn.disabled : null, saveVisible: btn ? btn.offsetParent !== null : null, urls: [...document.querySelectorAll('input[type=text]')].map(i => ({ name: i.name, value: i.value })).filter(i => (i.name||'').startsWith('Urls.')) };
  })()`);
  process.stdout.write('перед сохранением: ' + JSON.stringify(pre) + '\n');
  const clicked = await page.evalJs(`(() => {
    const btn = [...document.querySelectorAll('button')].find(b => /^Сохранить$/i.test(b.innerText.trim()) && b.offsetParent !== null && !b.disabled);
    if (!btn) return { ok: false };
    btn.click();
    return { ok: true };
  })()`);
  process.stdout.write('клик «Сохранить»: ' + JSON.stringify(clicked) + '\n');
  await new Promise((r) => setTimeout(r, 6000));
  const after = await page.evalJs(`(() => ({
    url: location.href,
    text: document.body.innerText.slice(0, 600),
    boxes: [...document.querySelectorAll('input[type=checkbox]')].map(i => ({ testid: i.getAttribute('data-testid'), checked: i.checked })).slice(0, 10),
    urls: [...document.querySelectorAll('input[type=text]')].map(i => ({ name: i.name, value: i.value })).filter(i => (i.name||'').startsWith('Urls.')),
    buttons: [...document.querySelectorAll('button')].filter(b => b.offsetParent !== null).map(b => ({ text: b.innerText.trim().slice(0, 30), disabled: b.disabled })).slice(0, 20),
  }))()`);
  process.stdout.write(`\nURL: ${after.url}\nФЛАЖКИ: ${JSON.stringify(after.boxes)}\nАДРЕСА: ${JSON.stringify(after.urls)}\nКНОПКИ: ${JSON.stringify(after.buttons)}\n${after.text}\n`);
} finally {
  await page.close();
  cdp.close();
}
