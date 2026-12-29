// Состояние Яндекс.Вебмастера: залогинены ли, какие сайты добавлены.
import { launch, Cdp } from './browser.mjs';

const { cdp, page } = await (async () => {
  await launch({});
  const c = await new Cdp().connect();
  return { cdp: c, page: await c.newPage() };
})();

try {
  await page.navigate('https://webmaster.yandex.ru/sites/', 7000);
  const state = await page.evalJs(`(() => ({
    url: location.href,
    title: document.title,
    needLogin: /passport\\.yandex|Войти/i.test(document.body.innerText) || /passport/.test(location.href),
    text: document.body.innerText.replace(/\\n{2,}/g, '\\n').slice(0, 1500),
    links: [...document.querySelectorAll('a[href]')].map(a => a.getAttribute('href')).filter(h => h && /site|add|verif/i.test(h)).slice(0, 15),
    buttons: [...document.querySelectorAll('button,a[role="button"]')].map(b => (b.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 40)).filter(Boolean).slice(0, 20),
  }))()`);
  process.stdout.write(`URL: ${state.url}\nТИТУЛ: ${state.title}\nНУЖЕН ВХОД: ${state.needLogin}\n\n${state.text}\n\n--- ссылки ---\n${state.links.join('\n')}\n--- кнопки ---\n${state.buttons.join(' | ')}\n`);
} finally {
  await page.close();
  cdp.close();
}
