// Перейти в файловом менеджере Beget в pravoponyatno.ru/public_html и изучить загрузку файлов.
import { panelPage, ensureLogin } from './beget.mjs';

const { cdp, page } = await panelPage();
try {
  await ensureLogin(page);
  await page.navigate('https://cp.beget.com/fm', 5000);
  await new Promise((r) => setTimeout(r, 8000));

  async function dbl(text) {
    const res = await page.evalJs(`(() => {
      const els = [...document.querySelectorAll('*')].filter(e => e.children.length === 0 && (e.textContent || '').trim() === ${JSON.stringify(text)});
      if (!els.length) return { ok: false, found: 0 };
      const el = els[0];
      el.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, view: window }));
      return { ok: true, found: els.length, tag: el.tagName, cls: String(el.className).slice(0, 80) };
    })()`);
    return res;
  }

  const r1 = await dbl('pravoponyatno.ru');
  process.stdout.write('dbl pravoponyatno.ru: ' + JSON.stringify(r1) + '\n');
  await new Promise((r) => setTimeout(r, 4000));
  let t = await page.evalJs('document.body.innerText');
  process.stdout.write('после перехода: ' + t.replace(/\n{2,}/g, '\n').slice(0, 450) + '\n');

  const r2 = await dbl('public_html');
  process.stdout.write('dbl public_html: ' + JSON.stringify(r2) + '\n');
  await new Promise((r) => setTimeout(r, 4000));
  t = await page.evalJs('document.body.innerText');
  process.stdout.write('после перехода: ' + t.replace(/\n{2,}/g, '\n').slice(0, 700) + '\n');

  const click = await page.evalJs(`(() => {
    const btn = [...document.querySelectorAll('button,a,div')].find(b => (b.innerText || '').trim() === 'Загрузить Файлы' && b.children.length < 3);
    if (!btn) return { ok: false };
    btn.click();
    return { ok: true, tag: btn.tagName };
  })()`);
  process.stdout.write('клик «Загрузить Файлы»: ' + JSON.stringify(click) + '\n');
  await new Promise((r) => setTimeout(r, 3000));
  const state = await page.evalJs(`(() => ({
    url: location.href,
    text: document.body.innerText.replace(/\\n{2,}/g, '\\n').slice(0, 500),
    fileInputs: [...document.querySelectorAll('input[type=file]')].map(i => ({ multiple: i.multiple, accept: i.accept, hidden: i.offsetParent === null, outer: i.outerHTML.slice(0, 200) })),
    inputs: [...document.querySelectorAll('input')].map(i => ({ type: i.type, name: i.name, id: i.id })).slice(0, 20),
  }))()`);
  process.stdout.write('\nПОСЛЕ КЛИКА:\nURL: ' + state.url + '\n' + state.text + '\nФАЙЛОВЫЕ INPUT: ' + JSON.stringify(state.fileInputs) + '\nINPUTS: ' + JSON.stringify(state.inputs) + '\n');
} finally {
  await page.close();
  cdp.close();
}
