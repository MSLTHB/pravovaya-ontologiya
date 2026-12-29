// Создание счётчика Метрики, шаг 1: заполнить, подождать, затем нажать «Продолжить».
import { launch, Cdp } from './browser.mjs';

await launch({});
const cdp = await new Cdp().connect();
const page = await cdp.newPage();
try {
  await page.navigate('https://metrika.yandex.ru/add', 7000);
  const filled = await page.evalJs(`(() => {
    function setVal(el, v){
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(el, v);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      el.blur();
    }
    const name = document.querySelector('[data-testid="counter-name"]');
    const url = document.querySelector('[data-testid="counter-url-0"]');
    if (!name || !url) return { ok: false, reason: 'нет полей' };
    setVal(name, 'Правопонятно');
    setVal(url, 'pravoponyatno.ru');
    const wv = document.querySelector('[data-testid="web-visor"]');
    if (wv && wv.checked) wv.click();
    const ua = document.querySelector('[data-testid="user-agreement"]');
    if (ua && !ua.checked) ua.click();
    return { ok: true, name: name.value, url: url.value, wvChecked: wv ? wv.checked : null, uaChecked: ua ? ua.checked : null };
  })()`);
  process.stdout.write('после заполнения: ' + JSON.stringify(filled) + '\n');
  await new Promise((r) => setTimeout(r, 2000));
  const pre = await page.evalJs(`(() => {
    const btn = [...document.querySelectorAll('button')].find(b => /^Продолжить$/i.test(b.innerText.trim()));
    return {
      btnFound: !!btn,
      btnDisabled: btn ? btn.disabled : null,
      btnOuter: btn ? btn.outerHTML.slice(0, 400) : null,
      name: document.querySelector('[data-testid="counter-name"]')?.value,
      url: document.querySelector('[data-testid="counter-url-0"]')?.value,
    };
  })()`);
  process.stdout.write('перед кликом: ' + JSON.stringify(pre) + '\n');
  const clicked = await page.evalJs(`(() => {
    const btn = [...document.querySelectorAll('button')].find(b => /^Продолжить$/i.test(b.innerText.trim()));
    if (!btn) return { ok: false };
    btn.click();
    return { ok: true };
  })()`);
  process.stdout.write('клик: ' + JSON.stringify(clicked) + '\n');
  await new Promise((r) => setTimeout(r, 8000));
  const state = await page.evalJs(`(() => ({
    url: location.href,
    title: document.title,
    text: document.body.innerText.replace(/\\n{2,}/g, '\\n').slice(0, 2500),
    buttons: [...document.querySelectorAll('button')].map(b => b.innerText.replace(/\\s+/g, ' ').trim()).filter(Boolean).slice(0, 20),
    errors: [...document.querySelectorAll('[role=alert], .error, [data-testid*=error], .MessageBox, [class*=error]')].map(e => e.innerText.trim()).filter(Boolean).slice(0, 10),
  }))()`);
  process.stdout.write(`\nURL: ${state.url}\nTITLE: ${state.title}\nОШИБКИ: ${JSON.stringify(state.errors)}\n${state.text}\n\nКнопки: ${state.buttons.join(' | ')}\n`);
} finally {
  await page.close();
  cdp.close();
}
