// Поиск ссылки/кнопки управления конкретным доменом в панели Beget.
import { panelPage, ensureLogin } from './beget.mjs';

const DOMAIN = process.argv[2] ?? 'pravoponyatno.ru';
const { cdp, page } = await panelPage();
try {
  await ensureLogin(page);
  await page.navigate('https://cp.beget.com/domains', 6000);
  const found = await page.evalJs(`(() => {
    const needles = ${JSON.stringify(DOMAIN)};
    const anchors = [...document.querySelectorAll('a')].map(a => ({ href: a.getAttribute('href'), text: (a.innerText || '').trim().slice(0, 40) })).filter(a => a.href);
    const near = [...document.querySelectorAll('*')].filter(e => (e.innerText || '').includes(needles) && e.children.length < 6 && e.innerText.length < 200)
      .map(e => ({ tag: e.tagName, cls: String(e.className).slice(0, 50), text: e.innerText.replace(/\\s+/g, ' ').trim().slice(0, 80) })).slice(0, 10);
    const clickable = [...document.querySelectorAll('a,button,[onclick],[role="button"]')]
      .filter(e => (e.closest('*')?.innerText || '').includes(needles) || (e.innerText || '').includes(needles))
      .map(e => ({ tag: e.tagName, text: (e.innerText || '').trim().slice(0, 30), href: e.getAttribute('href') })).slice(0, 10);
    return { anchorsWithDomain: anchors.filter(a => a.href.includes('pravoponyatno') || a.text.includes('pravoponyatno')), near, clickable };
  })()`);
  process.stdout.write(JSON.stringify(found, null, 1).slice(0, 2500) + '\n');
} finally {
  await page.close();
  cdp.close();
}
