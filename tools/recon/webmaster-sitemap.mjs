// Добавление карты сайта в Яндекс.Вебмастер.
import { launch, Cdp } from './browser.mjs';

const SITE = 'pravoponyatno.ru';
const SITEMAP = `https://${SITE}/sitemap.xml`;

await launch({});
const cdp = await new Cdp().connect();
const page = await cdp.newPage();
try {
  await page.navigate(`https://webmaster.yandex.ru/site/https:${SITE}:443/indexing/sitemap/`, 6000);
  const state = await page.evalJs(`(() => ({
    url: location.href,
    text: document.body.innerText.replace(/\\n{2,}/g, '\\n').slice(0, 900),
    inputs: [...document.querySelectorAll('input')].map(i => ({ type: i.type, placeholder: i.placeholder, id: i.id })).filter(i => i.type === 'text'),
    buttons: [...document.querySelectorAll('button')].map(b => b.innerText.replace(/\\s+/g, ' ').trim()).filter(Boolean).slice(0, 12),
  }))()`);
  process.stdout.write(`URL: ${state.url}\n${state.text}\nполя: ${JSON.stringify(state.inputs)}\nкнопки: ${state.buttons.join(' | ')}\n`);

  const added = await page.evalJs(`(() => {
    const el = [...document.querySelectorAll('input')].find(i => i.type === 'text' && !i.disabled);
    if (!el) return { ok: false };
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    el.focus();
    setter.call(el, ${JSON.stringify(SITEMAP)});
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.blur();
    const btn = [...document.querySelectorAll('button')].find(b => /Добавить|Отправить|Проверить/i.test(b.innerText));
    if (btn) btn.click();
    return { ok: true, value: el.value, button: btn ? btn.innerText.trim() : null };
  })()`);
  process.stdout.write('\nотправка: ' + JSON.stringify(added) + '\n');
  await new Promise((r) => setTimeout(r, 8000));
  const after = await page.evalJs(`(() => ({
    url: location.href,
    text: document.body.innerText.replace(/\\n{2,}/g, '\\n').slice(0, 1200),
  }))()`);
  process.stdout.write(`\nпосле: ${after.url}\n${after.text}\n`);
} finally {
  await page.close();
  cdp.close();
}
