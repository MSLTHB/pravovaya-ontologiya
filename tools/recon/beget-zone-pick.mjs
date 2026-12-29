// Выбор домена в кастомном списке раздела DNS панели Beget и чтение зоны.
import { panelPage, ensureLogin } from './beget.mjs';

const DOMAIN = process.argv[2] ?? 'pravoponyatno.ru';
const { cdp, page } = await panelPage();
try {
  await ensureLogin(page);
  await page.navigate('https://cp.beget.com/dns', 6000);

  // 1. Открываем выпадающий список (клик по элементу, который показывает текущий домен)
  const opened = await page.evalJs(`(() => {
    const trigger = [...document.querySelectorAll('*')].find(e =>
      e.children.length === 0 && /beget\\.(tech|com|ru|pro)$/i.test((e.innerText || '').trim()) && e.offsetParent);
    if (!trigger) return { ok: false };
    const box = trigger.closest('div');
    (box || trigger).click();
    return { ok: true, text: trigger.innerText.trim() };
  })()`);
  process.stdout.write('открытие списка: ' + JSON.stringify(opened) + '\n');
  await new Promise((r) => setTimeout(r, 1500));

  // 2. Кликаем по нужному домену в списке
  const picked = await page.evalJs(`(() => {
    const items = [...document.querySelectorAll('*')].filter(e =>
      e.children.length === 0 && (e.innerText || '').trim() === ${JSON.stringify(DOMAIN)} && e.offsetParent);
    if (!items.length) return { ok: false, candidates: [...document.querySelectorAll('*')].filter(e => e.children.length === 0 && (e.innerText || '').includes('pravoponyatno')).map(e => e.innerText.trim()).slice(0, 5) };
    items[0].click();
    return { ok: true, count: items.length };
  })()`);
  process.stdout.write('выбор домена: ' + JSON.stringify(picked) + '\n');
  await new Promise((r) => setTimeout(r, 5000));

  const zone = await page.evalJs(`(() => ({
    url: location.href,
    text: document.body.innerText.replace(/\\n{2,}/g, '\\n').slice(0, 2800),
  }))()`);
  process.stdout.write(`\nURL: ${zone.url}\n${zone.text}\n`);
} finally {
  await page.close();
  cdp.close();
}
