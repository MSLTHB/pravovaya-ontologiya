// Разбор файлового менеджера Sprutio (Beget): кадры, поля, кнопки, скриншот.
import { writeFileSync } from 'node:fs';
import { panelPage, ensureLogin } from './beget.mjs';

const { cdp, page } = await panelPage();
try {
  await ensureLogin(page);
  await page.navigate('https://cp.beget.com/fm', 5000);
  await new Promise((r) => setTimeout(r, 8000));
  const info = await page.evalJs(`(() => ({
    url: location.href,
    title: document.title,
    text: document.body.innerText.replace(/\\n{2,}/g, '\\n').slice(0, 2500),
    iframes: [...document.querySelectorAll('iframe')].map(f => f.src),
    inputs: [...document.querySelectorAll('input,textarea,select')].map(i => ({ tag: i.tagName, type: i.type, id: i.id, name: i.name, placeholder: i.placeholder, value: i.value })).slice(0, 30),
    buttons: [...document.querySelectorAll('button,[role=button],a')].map(b => (b.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 40)).filter(Boolean).slice(0, 50),
  }))()`);
  process.stdout.write(`URL: ${info.url}\nTITLE: ${info.title}\nIFRAMES: ${JSON.stringify(info.iframes)}\n\n${info.text}\n\nINPUTS: ${JSON.stringify(info.inputs)}\n\nBUTTONS: ${JSON.stringify(info.buttons)}\n`);
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' }, page.sessionId);
  writeFileSync('_inbox/fm.png', Buffer.from(data, 'base64'));
  process.stdout.write('\nскриншот: _inbox/fm.png\n');
} finally {
  await page.close();
  cdp.close();
}
