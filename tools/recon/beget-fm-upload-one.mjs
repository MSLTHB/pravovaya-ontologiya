// Заливка одного файла через файловый менеджер Beget (Sprutio): build/o-proekte/index.html.
import { panelPage, ensureLogin } from './beget.mjs';

const LOCAL = 'C:\\Users\\Rus1Lik\\Desktop\\Создание Онтологической Платформы\\build\\o-proekte\\index.html';
const { cdp, page } = await panelPage();
try {
  await ensureLogin(page);
  await page.navigate('https://cp.beget.com/fm', 5000);
  await new Promise((r) => setTimeout(r, 8000));

  async function dbl(text) {
    return await page.evalJs(`(() => {
      const els = [...document.querySelectorAll('*')].filter(e => e.children.length === 0 && (e.textContent || '').trim() === ${JSON.stringify(text)});
      if (!els.length) return { ok: false };
      els[0].dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, view: window }));
      return { ok: true };
    })()`);
  }

  for (const name of ['pravoponyatno.ru', 'public_html', 'o-proekte']) {
    const r = await dbl(name);
    process.stdout.write(`dbl ${name}: ${JSON.stringify(r)}\n`);
    await new Promise((x) => setTimeout(x, 3500));
  }
  const where = await page.evalJs(`(() => ({ url: location.href, path: (document.body.innerText.match(/\\.\\.\\/[^\\n]*/) || [''])[0], text: document.body.innerText.replace(/\\n{2,}/g, '\\n').slice(0, 500) }))()`);
  process.stdout.write(`\nПУТЬ: ${where.path}\n${where.text}\n`);
  if (!where.path.includes('public_html/o-proekte')) {
    process.stdout.write('НЕ ТА ПАПКА — останов\n');
  } else {
    const clicked = await page.evalJs(`(() => {
      const btn = [...document.querySelectorAll('button,a,div')].find(b => (b.innerText || '').trim() === 'Загрузить Файлы' && b.children.length < 3);
      if (!btn) return { ok: false };
      btn.click();
      return { ok: true, tag: btn.tagName };
    })()`);
    process.stdout.write('клик «Загрузить Файлы»: ' + JSON.stringify(clicked) + '\n');
    await new Promise((r) => setTimeout(r, 2500));
    const panelState = await page.evalJs(`(() => ({
      fileInput: !!document.querySelector('input[type=file]'),
      buttons: [...document.querySelectorAll('button,a,div')].filter(b => b.children.length === 0).map(b => (b.innerText || '').trim()).filter(t => /загруз|отмен|обзор|файл/i.test(t)).slice(0, 20),
      text: document.body.innerText.replace(/\\n{2,}/g, '\\n').slice(-800),
    }))()`);
    process.stdout.write('\nПанель загрузки: ' + JSON.stringify(panelState) + '\n');

    const ev = await cdp.send('Runtime.evaluate', { expression: 'document.querySelector("input[type=file]")', returnByValue: false }, page.sessionId);
    const objectId = ev.result?.objectId;
    process.stdout.write('objectId file input: ' + objectId + '\n');
    if (objectId) {
      await cdp.send('DOM.setFileInputFiles', { files: [LOCAL], objectId }, page.sessionId);
      process.stdout.write('файл передан в input\n');
      await new Promise((r) => setTimeout(r, 3000));
      const after = await page.evalJs(`(() => ({
        text: document.body.innerText.replace(/\\n{2,}/g, '\\n').slice(-900),
        file: [...document.querySelectorAll('input[type=file]')].map(i => i.value || i.files?.length),
        buttons: [...document.querySelectorAll('button,a,div')].filter(b => b.children.length === 0).map(b => (b.innerText || '').trim()).filter(t => /загруз|отмен|обзор|файл|ок/i.test(t)).slice(0, 20),
      }))()`);
      process.stdout.write('\nПОСЛЕ ВЫБОРА: ' + JSON.stringify(after) + '\n');
    }
  }
} finally {
  await page.close();
  cdp.close();
}
