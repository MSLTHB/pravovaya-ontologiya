// Заливка build/o-proekte/index.html через Sprutio: дойти до папки, выбрать файл, нажать «Загрузка».
import { panelPage, ensureLogin } from './beget.mjs';

const LOCAL = 'C:\\Users\\Rus1Lik\\Desktop\\Создание Онтологической Платформы\\build\\o-proekte\\index.html';
const { cdp, page } = await panelPage();
try {
  await ensureLogin(page);
  await page.navigate('https://cp.beget.com/fm', 5000);
  await new Promise((r) => setTimeout(r, 8000));

  async function dbl(text) {
    const res = await page.evalJs(`(() => {
      const els = [...document.querySelectorAll('*')].filter(e => e.children.length === 0 && (e.textContent || '').trim() === ${JSON.stringify(text)});
      if (!els.length) return { ok: false };
      els[0].dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, view: window }));
      return { ok: true };
    })()`);
    await new Promise((r) => setTimeout(r, 3500));
    return res;
  }
  for (const name of ['pravoponyatno.ru', 'public_html', 'o-proekte']) {
    const r = await dbl(name);
    process.stdout.write(`dbl ${name}: ${JSON.stringify(r)}\n`);
  }
  const where = await page.evalJs(`(document.body.innerText.match(/\\.\\.\\/[^\\n]*/) || [''])[0]`);
  process.stdout.write('путь: ' + where + '\n');
  if (!where.includes('public_html/o-proekte')) throw new Error('не та папка: ' + where);

  await page.evalJs(`(() => {
    const btn = [...document.querySelectorAll('button,a,div')].find(b => (b.innerText || '').trim() === 'Загрузить Файлы' && b.children.length < 3);
    if (btn) btn.click();
    return true;
  })()`);
  await new Promise((r) => setTimeout(r, 2500));
  const ev = await cdp.send('Runtime.evaluate', { expression: 'document.querySelector("input[type=file]")', returnByValue: false }, page.sessionId);
  const objectId = ev.result?.objectId;
  if (!objectId) throw new Error('не найден input[type=file]');
  await cdp.send('DOM.setFileInputFiles', { files: [LOCAL], objectId }, page.sessionId);
  process.stdout.write('файл выбран\n');
  await new Promise((r) => setTimeout(r, 2500));

  const clicked = await page.evalJs(`(() => {
    const cands = [...document.querySelectorAll('button, a, [role=button], .x-btn')].filter(e => e.offsetParent !== null && (e.innerText || '').trim() === 'Загрузка');
    if (cands.length) { const el = cands[cands.length - 1]; el.click(); return { ok: true, by: 'button', tag: el.tagName, cls: String(el.className).slice(0, 80), n: cands.length }; }
    const all = [...document.querySelectorAll('*')].filter(e => e.offsetParent !== null && (e.innerText || '').trim() === 'Загрузка');
    if (all.length) { const el = all[all.length - 1]; el.click(); return { ok: true, by: 'any', tag: el.tagName, cls: String(el.className).slice(0, 80), n: all.length }; }
    return { ok: false };
  })()`);
  process.stdout.write('клик «Загрузка»: ' + JSON.stringify(clicked) + '\n');
  await new Promise((r) => setTimeout(r, 10000));

  const after = await page.evalJs(`(() => ({
    text: document.body.innerText.replace(/\\n{2,}/g, '\\n').slice(-1200),
    rows: [...document.querySelectorAll('*')].filter(e => e.children.length === 0 && /index/.test(e.innerText || '')).map(e => e.innerText.trim()).slice(0, 10),
  }))()`);
  process.stdout.write('\nПОСЛЕ ЗАГРУЗКИ:\n' + after.text + '\nСТРОКИ index: ' + JSON.stringify(after.rows) + '\n');
} finally {
  await page.close();
  cdp.close();
}
