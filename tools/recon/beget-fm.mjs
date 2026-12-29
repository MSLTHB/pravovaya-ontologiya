// Поиск файлового менеджера в панели Beget и разбор его интерфейса загрузки.
import { panelPage, ensureLogin } from './beget.mjs';

const { cdp, page } = await panelPage();
try {
  await ensureLogin(page);
  for (const url of ['https://cp.beget.com/file-manager', 'https://cp.beget.com/files', 'https://cp.beget.com/main']) {
    await page.navigate(url, 4000);
    const info = await page.evalJs(`(() => {
      const inputs = [...document.querySelectorAll('input')].map(i => ({
        type: i.type, id: i.id, accept: i.accept, multiple: i.multiple, webkitdirectory: !!i.webkitdirectory,
        hidden: i.offsetParent === null, cls: String(i.className).slice(0, 40),
      })).filter(i => i.type === 'file' || i.type === 'hidden' && i.cls.includes('file'));
      return {
        url: location.href,
        title: document.title,
        heading: (document.querySelector('h1,h2')?.innerText || '').slice(0, 60),
        text: document.body.innerText.replace(/\\n{2,}/g, '\\n').slice(0, 500),
        fileInputs: inputs,
      };
    })()`);
    process.stdout.write(`\n=== ${url} → ${info.url} ===\n${info.heading}\n${info.text}\nфайловые input: ${JSON.stringify(info.fileInputs)}\n`);
  }
} finally {
  await page.close();
  cdp.close();
}
