// Состояние домена и DNS в панели Beget: привязка, NS-серверы, A-записи.
import { panelPage, ensureLogin } from './beget.mjs';

const { cdp, page } = await panelPage();
try {
  await ensureLogin(page);
  for (const url of ['https://cp.beget.com/domains', 'https://cp.beget.com/dns']) {
    await page.navigate(url, 5000);
    const info = await page.evalJs(`(() => ({
      url: location.href,
      text: document.body.innerText.replace(/\\n{2,}/g, '\\n').slice(0, 2200),
      rows: [...document.querySelectorAll('tr')].map(tr => tr.innerText.replace(/\\s+/g, ' ').trim()).filter(Boolean).slice(0, 20),
    }))()`);
    process.stdout.write(`\n===== ${info.url} =====\n${info.text}\n--- строки таблиц ---\n${info.rows.join('\n')}\n`);
  }
} finally {
  await page.close();
  cdp.close();
}
