// Карточка домена в панели Beget: NS-серверы, привязка к сайту, состояние.
import { panelPage, ensureLogin } from './beget.mjs';

const DOMAIN = process.argv[2] ?? 'pravoponyatno.ru';
const { cdp, page } = await panelPage();
try {
  await ensureLogin(page);
  await page.navigate('https://cp.beget.com/domains', 5000);

  const clicked = await page.evalJs(`(() => {
    const el = [...document.querySelectorAll('a,div,td,span')]
      .filter(e => (e.innerText || '').trim().startsWith(${JSON.stringify(DOMAIN)}))
      .sort((a, b) => a.innerText.length - b.innerText.length)[0];
    if (!el) return { ok: false };
    const target = el.closest('a') || el;
    const href = target.getAttribute && target.getAttribute('href');
    target.click();
    return { ok: true, tag: target.tagName, href, text: el.innerText.trim().slice(0, 60) };
  })()`);
  process.stdout.write('клик по домену: ' + JSON.stringify(clicked) + '\n');
  await new Promise((r) => setTimeout(r, 5000));

  const state = await page.evalJs(`(() => ({
    url: location.href,
    text: document.body.innerText.replace(/\\n{2,}/g, '\\n').slice(0, 2600),
    ns: [...new Set((document.body.innerText.match(/ns\\d?\\.beget\\.(com|pro|ru)/gi) || []))],
  }))()`);
  process.stdout.write(`URL: ${state.url}\nNS найдены на странице: ${JSON.stringify(state.ns)}\n\n${state.text}\n`);
} finally {
  await page.close();
  cdp.close();
}
