// Открытие файлового менеджера в панели Beget: находим плитку по тексту и смотрим, что открылось.
import { panelPage, ensureLogin } from './beget.mjs';

const { cdp, page } = await panelPage();
try {
  await ensureLogin(page);
  await page.navigate('https://cp.beget.com/main', 4000);
  const clicked = await page.evalJs(`(() => {
    const el = [...document.querySelectorAll('a,button,div')].find(e => (e.innerText || '').trim().startsWith('Файловый менеджер') && e.innerText.length < 40);
    if (!el) return { ok: false };
    const target = el.closest('a') || el;
    const href = target.getAttribute && target.getAttribute('href');
    target.click();
    return { ok: true, tag: target.tagName, href, text: el.innerText.trim().slice(0, 40) };
  })()`);
  process.stdout.write('клик: ' + JSON.stringify(clicked) + '\n');
  await new Promise((r) => setTimeout(r, 5000));

  // возможен переход в новой вкладке — смотрим все открытые цели
  const list = await (await fetch('http://127.0.0.1:9333/json/list')).json();
  const pages = list.filter((t) => t.type === 'page').map((t) => ({ url: t.url, title: t.title }));
  process.stdout.write('открытые вкладки:\n');
  for (const p of pages) process.stdout.write(`  ${p.url}  · ${p.title}\n`);

  const state = await page.evalJs('({ url: location.href, text: document.body.innerText.slice(0, 400) })');
  process.stdout.write(`текущая: ${state.url}\n${state.text}\n`);
} finally {
  await page.close();
  cdp.close();
}
