// Создание счётчика Яндекс.Метрики для pravoponyatno.ru.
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
    const sites = document.querySelector('[data-testid="specified-sites-only"]');
    const wv = document.querySelector('[data-testid="web-visor"]');
    if (wv && wv.checked) wv.click();
    const ua = document.querySelector('[data-testid="user-agreement"]');
    if (ua && !ua.checked) ua.click();
    const btn = [...document.querySelectorAll('button')].find(b => /^Продолжить$/i.test(b.innerText.trim()));
    if (!btn) return { ok: false, reason: 'нет кнопки Продолжить' };
    btn.click();
    return { ok: true, name: name.value, url: url.value, sitesChecked: sites ? sites.checked : null, wvChecked: wv ? wv.checked : null, uaChecked: ua ? ua.checked : null };
  })()`);
  process.stdout.write('заполнение: ' + JSON.stringify(filled) + '\n');
  await new Promise((r) => setTimeout(r, 8000));
  const state = await page.evalJs(`(() => ({
    url: location.href,
    title: document.title,
    text: document.body.innerText.replace(/\\n{2,}/g, '\\n').slice(0, 2200),
    fields: [...document.querySelectorAll('input,textarea')].map(i => ({ name: i.name, type: i.type, value: i.value, testid: i.getAttribute('data-testid') })).slice(0, 20),
    buttons: [...document.querySelectorAll('button')].map(b => b.innerText.replace(/\\s+/g, ' ').trim()).filter(Boolean).slice(0, 20),
    codes: [...document.querySelectorAll('pre, code, textarea')].map(e => e.innerText || e.value).filter(Boolean).map(s => s.slice(0, 500)).slice(0, 8),
  }))()`);
  process.stdout.write(`\nURL: ${state.url}\nTITLE: ${state.title}\n${state.text}\n\n--- поля ---\n${JSON.stringify(state.fields, null, 1)}\n\n--- кнопки ---\n${state.buttons.join(' | ')}\n\n--- коды ---\n${state.codes.join('\n---\n')}\n`);
} finally {
  await page.close();
  cdp.close();
}
