// DNS-зона конкретного домена в панели Beget: выбираем домен в списке и читаем записи.
import { panelPage, ensureLogin } from './beget.mjs';

const DOMAIN = process.argv[2] ?? 'pravoponyatno.ru';
const { cdp, page } = await panelPage();
try {
  await ensureLogin(page);
  await page.navigate('https://cp.beget.com/dns', 5000);

  const picked = await page.evalJs(`(() => {
    const sel = document.querySelector('select');
    if (!sel) return { ok: false, reason: 'нет select', html: document.body.innerText.slice(0, 300) };
    const opt = [...sel.options].find(o => o.text.includes(${JSON.stringify(DOMAIN)}));
    if (!opt) return { ok: false, reason: 'нет опции', options: [...sel.options].map(o => o.text).slice(0, 20) };
    sel.value = opt.value;
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    return { ok: true, value: opt.value, text: opt.text };
  })()`);
  process.stdout.write('выбор домена: ' + JSON.stringify(picked) + '\n');
  await new Promise((r) => setTimeout(r, 5000));

  const zone = await page.evalJs(`(() => ({
    url: location.href,
    text: document.body.innerText.replace(/\\n{2,}/g, '\\n').slice(0, 3000),
    rows: [...document.querySelectorAll('tr')].map(tr => tr.innerText.replace(/\\s+/g, ' ').trim()).filter(Boolean).slice(0, 40),
  }))()`);
  process.stdout.write(`\nURL: ${zone.url}\n${zone.text}\n\n--- записи ---\n${zone.rows.join('\n')}\n`);
} finally {
  await page.close();
  cdp.close();
}
