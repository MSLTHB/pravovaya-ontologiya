// Wordstat через свой браузер: частотность запросов.
// Новый интерфейс Wordstat — SPA: параметр words= в URL игнорируется, поэтому запрос вводится
// в поле поиска и отправляется, после чего со страницы забирается таблица.
//
//   node tools/recon/wordstat.mjs "<фраза>" <out.json>
//   node tools/recon/wordstat.mjs --file <phrases.txt> <outDir>
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { launch, Cdp } from './browser.mjs';

const TYPE_JS = (phrase) => `(() => {
  const q = ${JSON.stringify(phrase)};
  const inputs = [...document.querySelectorAll('input')].filter((i) => i.offsetParent !== null);
  const el = inputs.find((i) => /слово|запрос|word/i.test(i.placeholder || '')) || inputs[0];
  if (!el) return { ok: false, reason: 'поле ввода не найдено' };
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  el.focus();
  setter.call(el, q);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  const form = el.closest('form');
  const btn = (form && form.querySelector('button[type="submit"], button')) || document.querySelector('button[type="submit"]');
  if (btn) { btn.click(); return { ok: true, via: 'button' }; }
  for (const type of ['keydown', 'keypress', 'keyup']) {
    el.dispatchEvent(new KeyboardEvent(type, { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }));
  }
  return { ok: true, via: 'enter' };
})()`;

const EXTRACT = String.raw`(() => {
  const txt = (el) => (el && el.innerText ? el.innerText.replace(/\s+/g, ' ').trim() : '');
  const body = document.body ? document.body.innerText : '';
  const rows = [];
  const push = (cells) => { if (cells.length >= 2) rows.push(cells); };
  for (const tr of document.querySelectorAll('table tr, [role="row"]')) {
    push([...tr.querySelectorAll('td, th, [role="cell"], [role="columnheader"]')].map(txt).filter(Boolean));
  }
  // Запасной разбор: строки вида «фраза  12345»
  if (!rows.length) {
    for (const line of body.split('\n').map((s) => s.trim()).filter(Boolean)) {
      const m = line.match(/^(.{3,90}?)[\s\u00a0]+([\d][\d\s\u00a0]{2,})$/);
      if (m) rows.push([m[1].trim(), m[2].replace(/\s|\u00a0/g, '')]);
    }
  }
  return {
    needLogin: /Войти в Яндекс|passport\.yandex|Войдите/i.test(body) || /passport\.yandex/.test(location.href),
    hasCaptcha: /showcaptcha|Подтвердите/i.test(body),
    url: location.href,
    title: document.title,
    rows: rows.slice(0, 80),
    text: body.slice(0, 3000),
  };
})()`;

async function onePhrase(page, phrase) {
  await page.navigate('https://wordstat.yandex.ru/', 6000);
  const typed = await page.evalJs(TYPE_JS(phrase));
  await new Promise((r) => setTimeout(r, 9000));
  const data = await page.evalJs(EXTRACT);
  return { phrase, typed, ...data };
}

const [arg1, arg2] = process.argv.slice(2);
await launch({});
const cdp = await new Cdp().connect();
const page = await cdp.newPage();

if (arg1 === '--file') {
  const phrases = readFileSync(arg2, 'utf8').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const outDir = process.argv[4];
  mkdirSync(outDir, { recursive: true });
  const all = [];
  for (const p of phrases) {
    const res = await onePhrase(page, p);
    all.push(res);
    process.stdout.write(`${p} → строк ${res.rows.length}${res.needLogin ? ' (НУЖЕН ВХОД)' : ''}${res.hasCaptcha ? ' (КАПЧА)' : ''}\n`);
  }
  writeFileSync(join(outDir, 'wordstat.json'), JSON.stringify(all, null, 1), 'utf8');
} else {
  const res = await onePhrase(page, arg1);
  if (arg2) {
    mkdirSync(dirname(arg2), { recursive: true });
    writeFileSync(arg2, JSON.stringify(res, null, 1), 'utf8');
  }
  process.stdout.write(`строк: ${res.rows.length}, вход: ${res.needLogin ? 'нужен' : 'есть'}, капча: ${res.hasCaptcha ? 'ДА' : 'нет'}\n`);
  process.stdout.write(`ввод: ${JSON.stringify(res.typed)}\n`);
  process.stdout.write(`url: ${res.url}\n`);
  for (const r of res.rows.slice(0, 20)) process.stdout.write('  ' + r.join(' | ').slice(0, 130) + '\n');
  if (!res.rows.length) process.stdout.write('  текст: ' + res.text.slice(0, 400).replace(/\s+/g, ' ') + '\n');
}

await page.close();
cdp.close();
