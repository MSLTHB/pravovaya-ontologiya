// Шаг «Профиль» мастера счётчика 116326037: пропустить и получить код установки.
import { launch, Cdp } from './browser.mjs';

const ID = 116326037;
await launch({});
const cdp = await new Cdp().connect();
const page = await cdp.newPage();
try {
  await page.navigate(`https://metrika.yandex.ru/add?id=${ID}`, 7000);
  const info = await page.evalJs(`(() => ({
    url: location.href,
    text: document.body.innerText.replace(/\\n{2,}/g, '\\n').slice(0, 1200),
    buttons: [...document.querySelectorAll('button')].map(b => b.innerText.replace(/\\s+/g, ' ').trim()).filter(Boolean).slice(0, 20),
  }))()`);
  process.stdout.write(`URL: ${info.url}\n${info.text}\nКнопки: ${info.buttons.join(' | ')}\n`);
  await new Promise((r) => setTimeout(r, 1500));
  const clicked = await page.evalJs(`(() => {
    const btn = [...document.querySelectorAll('button')].find(b => /^Продолжить$/i.test(b.innerText.trim()) && !b.disabled);
    if (!btn) return { ok: false };
    btn.click();
    return { ok: true };
  })()`);
  process.stdout.write('\nклик «Продолжить»: ' + JSON.stringify(clicked) + '\n');
  await new Promise((r) => setTimeout(r, 8000));
  const state = await page.evalJs(`(() => ({
    url: location.href,
    title: document.title,
    text: document.body.innerText.replace(/\\n{2,}/g, '\\n').slice(0, 3000),
    buttons: [...document.querySelectorAll('button')].map(b => b.innerText.replace(/\\s+/g, ' ').trim()).filter(Boolean).slice(0, 25),
    codes: [...document.querySelectorAll('pre, code, textarea')].map(e => e.innerText || e.value).filter(Boolean).map(s => s.slice(0, 800)).slice(0, 10),
  }))()`);
  process.stdout.write(`\nURL: ${state.url}\nTITLE: ${state.title}\n${state.text}\n\nКнопки: ${state.buttons.join(' | ')}\n\n--- коды ---\n${state.codes.join('\n---\n')}\n`);
} finally {
  await page.close();
  cdp.close();
}
