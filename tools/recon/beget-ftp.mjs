// Чтение раздела FTP панели Beget: сервер, логин, пароль (если показан).
import { panelPage, ensureLogin } from './beget.mjs';

const { cdp, page } = await panelPage();
try {
  await ensureLogin(page);
  for (const url of ['https://cp.beget.com/ftp', 'https://cp.beget.com/hosting/ssh']) {
    await page.navigate(url, 5000);
    const info = await page.evalJs(`(() => ({
      url: location.href,
      text: document.body.innerText.replace(/\\n{2,}/g, '\\n').slice(0, 2500),
      inputs: [...document.querySelectorAll('input')].map(i => ({ type: i.type, id: i.id, value: i.type === 'password' ? '***' : (i.value || '').slice(0, 40), placeholder: i.placeholder })).slice(0, 15),
      buttons: [...document.querySelectorAll('button')].map(b => b.innerText.replace(/\\s+/g, ' ').trim().slice(0, 40)).filter(Boolean).slice(0, 20),
    }))()`);
    process.stdout.write(`\n===== ${info.url} =====\n${info.text}\n--- поля ---\n${JSON.stringify(info.inputs)}\n--- кнопки ---\n${info.buttons.join(' | ')}\n`);
  }
} finally {
  await page.close();
  cdp.close();
}
