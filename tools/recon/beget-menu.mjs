// Список разделов панели Beget: ссылки меню после входа.
import { panelPage, ensureLogin } from './beget.mjs';

const { cdp, page } = await panelPage();
try {
  await ensureLogin(page);
  await page.navigate('https://cp.beget.com/main', 5000);
  const links = await page.evalJs(`(() => {
    const out = [];
    for (const a of document.querySelectorAll('a[href]')) {
      const href = a.getAttribute('href');
      const text = (a.innerText || '').replace(/\\s+/g, ' ').trim();
      if (!href || href.startsWith('http') || href === '#') continue;
      if (!/^\\/(site|hosting|domains|files|file|mail|ftp|ssh|ssl|dns|main|beget|account|money|support)/i.test(href)) continue;
      out.push({ href, text: text.slice(0, 45) });
    }
    const uniq = [];
    for (const l of out) if (!uniq.some(u => u.href === l.href)) uniq.push(l);
    return { url: location.href, text: document.body.innerText.slice(0, 700), links: uniq.slice(0, 40) };
  })()`);
  process.stdout.write(`URL: ${links.url}\n\n--- текст главной ---\n${links.text}\n\n--- разделы ---\n`);
  for (const l of links.links) process.stdout.write(`  ${l.href}  ${l.text}\n`);
} finally {
  await page.close();
  cdp.close();
}
