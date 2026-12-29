// Перебор возможных адресов карточки домена в панели Beget.
import { panelPage, ensureLogin } from './beget.mjs';

const DOMAIN = process.argv[2] ?? 'pravoponyatno.ru';
const urls = [
  `https://cp.beget.com/domains/${DOMAIN}`,
  `https://cp.beget.com/domains?search=${DOMAIN}`,
  'https://cp.beget.com/domains/list',
  'https://cp.beget.com/domains/my',
];

const { cdp, page } = await panelPage();
try {
  await ensureLogin(page);
  for (const url of urls) {
    await page.navigate(url, 4500);
    const info = await page.evalJs(`(() => {
      const text = document.body.innerText.replace(/\\n{2,}/g, '\\n');
      return {
        url: location.href,
        is404: /Ошибка 404/.test(text),
        hasDomain: text.includes(${JSON.stringify(DOMAIN)}),
        snippet: text.slice(0, 400),
      };
    })()`);
    process.stdout.write(`\n=== ${url}\n  → ${info.url} | 404: ${info.is404} | домен на странице: ${info.hasDomain}\n${info.snippet.split('\n').slice(0, 8).join('\n')}\n`);
  }
} finally {
  await page.close();
  cdp.close();
}
