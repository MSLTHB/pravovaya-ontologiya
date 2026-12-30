// Что попало в статистику счётчика 116326037: обзор и страницы входа.
import { launch, Cdp } from './browser.mjs';

const ID = 116326037;
await launch({});
const cdp = await new Cdp().connect();
const page = await cdp.newPage();
try {
  for (const [label, url] of [
    ['обзор', `https://metrika.yandex.ru/overview?id=${ID}`],
    ['отчёты', `https://metrika.yandex.ru/stat/visits?id=${ID}`],
  ]) {
    await page.navigate(url, 7000);
    await new Promise((r) => setTimeout(r, 2500));
    const info = await page.evalJs(`(() => ({
      url: location.href,
      title: document.title,
      text: document.body.innerText.replace(/\\n{2,}/g, '\\n').slice(0, 2200),
      links: [...document.querySelectorAll('a')].map(a => ({ text: a.innerText.replace(/\\s+/g, ' ').trim().slice(0, 45), href: a.getAttribute('href') })).filter(l => l.text && l.href).slice(0, 60),
    }))()`);
    process.stdout.write(`\n===== ${label} =====\nURL: ${info.url}\nTITLE: ${info.title}\n${info.text}\n--- ссылки ---\n`);
    for (const l of info.links) process.stdout.write(`${l.text} → ${l.href}\n`);
  }
} finally {
  await page.close();
  cdp.close();
}
