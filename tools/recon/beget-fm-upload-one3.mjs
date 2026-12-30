// Заливка build/o-proekte/index.html через Sprutio с подтверждением перезаписи.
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
    await dbl(name);
    process.stdout.write(`dbl ${name}\n`);
  }
  const where = await page.evalJs(`(document.body.innerText.match(/\\.\\.\\/[^\\n]*/) || [''])[0]`);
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
  await new Promise((r) => setTimeout(r, 2500));

  const clicked = await page.evalJs(`(() => {
    const cands = [...document.querySelectorAll('button, a, [role=button], .x-btn')].filter(e => e.offsetParent !== null && (e.innerText || '').trim() === 'Загрузка');
    if (!cands.length) return { ok: false };
    const el = cands[cands.length - 1]; el.click();
    return { ok: true, tag: el.tagName, n: cands.length };
  })()`);
  process.stdout.write('клик «Загрузка»: ' + JSON.stringify(clicked) + '\n');
  await new Promise((r) => setTimeout(r, 2500));

  const yes = await page.evalJs(`(() => {
    const cands = [...document.querySelectorAll('button, a, [role=button], .x-btn')].filter(e => e.offsetParent !== null && (e.innerText || '').trim() === 'Да');
    if (!cands.length) return { ok: false };
    const el = cands[cands.length - 1]; el.click();
    return { ok: true, tag: el.tagName, cls: String(el.className).slice(0, 70), n: cands.length };
  })()`);
  process.stdout.write('клик «Да» (перезаписать): ' + JSON.stringify(yes) + '\n');
  await new Promise((r) => setTimeout(r, 12000));

  const after = await page.evalJs(`(() => {
    const text = document.body.innerText.replace(/\\n{2,}/g, '\\n');
    return { tail: text.slice(-550), has100: /100%/.test(text), hasDone: /готово|завершен|успешн|перезапис/i.test(text) };
  })()`);
  process.stdout.write('\nХВОСТ:\n' + after.tail + '\n100%: ' + after.has100 + ' done: ' + after.hasDone + '\n');
} finally {
  await page.close();
  cdp.close();
}
