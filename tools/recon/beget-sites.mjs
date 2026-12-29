// Чтение раздела «Сайты» панели Beget: какие домены привязаны и к каким каталогам.
import { panelPage, ensureLogin } from './beget.mjs';

const { cdp, page } = await panelPage();
try {
  await ensureLogin(page);
  await page.navigate('https://cp.beget.com/sites', 6000);
  const info = await page.evalJs(`(() => {
    const text = document.body.innerText;
    const links = [...document.querySelectorAll('a[href]')].map(a => a.getAttribute('href'))
      .filter(h => h && (h.includes('file') || h.includes('site') || h.includes('pravoponyatno')))
      .slice(0, 30);
    return { url: location.href, text: text.slice(0, 3000), links: [...new Set(links)] };
  })()`);
  process.stdout.write(`URL: ${info.url}\n\n${info.text}\n\n--- ссылки ---\n`);
  for (const l of info.links) process.stdout.write(`  ${l}\n`);
  const paths = await page.evalJs(`(() => {
    // пути каталогов часто зашиты в data-атрибутах или в тексте
    const m = document.body.innerHTML.match(/\\/home\\/[a-z]\\/[a-z0-9_]+[^"'<> ]{0,60}/gi) || [];
    return [...new Set(m)].slice(0, 20);
  })()`);
  process.stdout.write('\n--- найденные пути ---\n');
  for (const p of paths) process.stdout.write(`  ${p}\n`);
} finally {
  await page.close();
  cdp.close();
}
