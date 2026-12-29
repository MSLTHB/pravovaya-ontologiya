// Вход в панель Beget и чтение состояния (для размещения сайта).
// Учётные данные передаются переменными окружения BEGET_LOGIN и BEGET_PASSWORD:
//   $env:BEGET_LOGIN="..."; $env:BEGET_PASSWORD="..."; node tools/recon/beget.mjs <команда> [аргумент]
// Команды: login | text [url] | dump [url] (сохраняет HTML в _inbox/beget-dump.html)
import { writeFileSync, mkdirSync } from 'node:fs';
import { launch, Cdp } from './browser.mjs';

const LOGIN = process.env.BEGET_LOGIN;
const PASSWORD = process.env.BEGET_PASSWORD;
const PANEL = 'https://cp.beget.com';

export async function panelPage() {
  await launch({});
  const cdp = await new Cdp().connect();
  const page = await cdp.newPage();
  return { cdp, page };
}

export async function ensureLogin(page) {
  await page.navigate(`${PANEL}/login`, 2500);
  const state = await page.evalJs(`(() => ({
    url: location.href,
    title: document.title,
    loggedIn: !location.href.includes('/login'),
    hasForm: !!document.querySelector('input[type="password"]'),
  }))()`);
  if (state.loggedIn && !state.hasForm) return state;
  if (!LOGIN || !PASSWORD) throw new Error('нет BEGET_LOGIN/BEGET_PASSWORD');
  const filled = await page.evalJs(`(() => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    const fire = (el, type) => el.dispatchEvent(new Event(type, { bubbles: true }));
    const set = (el, v) => {
      el.focus();
      setter.call(el, v);
      fire(el, 'input'); fire(el, 'change');
      el.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'a' }));
      el.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: 'a' }));
      fire(el, 'blur');
    };
    const login = document.querySelector('#login') || document.querySelector('input[type="text"]');
    const pass = document.querySelector('#password') || document.querySelector('input[type="password"]');
    if (!login || !pass) return { ok: false, inputs: [...document.querySelectorAll('input')].map(i => i.id + ':' + i.type) };
    set(login, ${JSON.stringify(LOGIN)});
    set(pass, ${JSON.stringify(PASSWORD)});
    return { ok: true, loginValue: login.value.length, passValue: pass.value.length };
  })()`);
  if (!filled.ok) throw new Error('не нашёл поля входа: ' + JSON.stringify(filled.inputs));
  await new Promise((r) => setTimeout(r, 800));
  await page.evalJs(`(() => {
    const btn = [...document.querySelectorAll('button')].find(b => /Войти/i.test(b.innerText) && b.type === 'submit')
      || document.querySelector('button[type="submit"]');
    if (btn) btn.click();
    return true;
  })()`);
  await new Promise((r) => setTimeout(r, 5000));
  const after = await page.evalJs(`(() => ({ url: location.href, title: document.title, text: document.body.innerText.slice(0, 600) }))()`);
  return after;
}

const isMain = process.argv[1]?.endsWith('beget.mjs');
if (isMain) {
  const [cmd, arg] = process.argv.slice(2);
  const { cdp, page } = await panelPage();
  try {
    if (cmd === 'login') {
      const state = await ensureLogin(page);
      process.stdout.write(`после входа: ${state.url}\n${(state.text ?? '').replace(/\n{2,}/g, '\n').slice(0, 800)}\n`);
    } else if (cmd === 'text' || cmd === 'dump') {
      await ensureLogin(page);
      if (arg) await page.navigate(arg, 4000);
      const url = await page.evalJs('location.href');
      const text = await page.evalJs('document.body.innerText');
      process.stdout.write(`URL: ${url}\n\n${text.slice(0, 4000)}\n`);
      if (cmd === 'dump') {
        mkdirSync('_inbox', { recursive: true });
        writeFileSync('_inbox/beget-dump.html', await page.content(), 'utf8');
        process.stdout.write('\nHTML сохранён: _inbox/beget-dump.html\n');
      }
    } else {
      process.stdout.write('команды: login | text [url] | dump [url]\n');
    }
  } finally {
    await page.close();
    cdp.close();
  }
}
