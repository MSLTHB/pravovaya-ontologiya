// Универсальный приёмочный тест страницы любого узла: заполняет все обязательные поля,
// формирует документ и проверяет базовые инварианты. Не зависит от конкретных имён полей.
//
//   node tools/build/smoke-generic.mjs <path-to-index.html> [screenshot.png]
import { pathToFileURL } from 'node:url';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { launch, Cdp } from '../recon/browser.mjs';

const [file, shot] = process.argv.slice(2);
if (!file) {
  process.stdout.write('usage: smoke-generic.mjs <path-to-index.html> [screenshot.png]\n');
  process.exit(2);
}

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = new Date();
const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);

await launch({});
const cdp = await new Cdp().connect();
const page = await cdp.newPage();
await page.navigate(pathToFileURL(file).href, 2000);

const result = await page.evalJs(`(() => {
  const f = document.getElementById('f');
  if (!f) return { error: 'форма не найдена' };
  const YESTERDAY = '${iso(yesterday)}';
  const setterFor = (el) => Object.getOwnPropertyDescriptor(
    el instanceof window.HTMLTextAreaElement ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype, 'value').set;
  const set = (el, v) => { setterFor(el).call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); };

  const filled = [];
  for (const el of f.elements) {
    if (!el.name) continue;
    if (el.type === 'checkbox') continue;
    const value = el.type === 'date' ? YESTERDAY
      : el.type === 'text' && el.inputMode === 'decimal' ? '58400,50'
      : el.tagName === 'TEXTAREA' ? 'тестовое обстоятельство: не получал письмо'
      : 'Тестовое значение';
    set(el, value);
    filled.push(el.name);
  }
  // Обязательные чекбоксы (если есть) — отмечаем
  for (const el of f.elements) if (el.type === 'checkbox' && el.required) { el.checked = true; el.dispatchEvent(new Event('change', { bubbles: true })); }

  f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  const first = document.getElementById('doc').textContent;

  // Второй проход: очищаем необязательные поля-даты и проверяем, что в документе не остаётся
  // «получена мной .» и прочих следов пустой подстановки.
  for (const el of f.elements) {
    if (!el.name || el.type !== 'date') continue;
    if (el.required) continue;
    set(el, '');
  }
  f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  const second = document.getElementById('doc').textContent;

  return {
    doc: first,
    docOptionalEmpty: second,
    term: document.getElementById('term')?.textContent ?? '',
    pageText: document.body.innerText,
    filled,
    resources: performance.getEntriesByType('resource').map((r) => r.name),
    legalQuotes: [...document.querySelectorAll('blockquote')].length,
    sourceLinks: [...document.querySelectorAll('.src a')].map((a) => a.href),
    css: document.querySelector('style')?.textContent ?? '',
    title: document.title,
  };
})()`);

if (shot) {
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true }, page.sessionId);
  mkdirSync(dirname(shot), { recursive: true });
  writeFileSync(shot, Buffer.from(data, 'base64'));
}

await page.close();
cdp.close();

if (result.error) {
  process.stdout.write('ПРОВАЛ: ' + result.error + '\n');
  process.exit(1);
}

const doc = result.doc ?? '';
const css = result.css ?? '';
const checks = [
  ['поля найдены и заполнены', (result.filled ?? []).length >= 5],
  ['документ сформирован (есть текст)', doc.length > 200],
  ['не осталось незаполненных переменных', !/\{\{/.test(doc)],
  ['в документе есть просительная часть', /ПРОШУ/.test(doc)],
  ['в документе есть ссылка на норму', /ГПК РФ|Пленума Верховного Суда/.test(doc)],
  ['срок показан или явно сказано, что его нет', /Последний день подачи|Рабочих дней|Срок истёк|Дата получения в будущем|Указанная дата в будущем|не устанавливает срока/.test((result.term ?? '') + (result.pageText ?? ''))],
  ['правовые цитаты на странице есть', (result.legalQuotes ?? 0) >= 5],
  ['ссылки на источники есть', (result.sourceLinks ?? []).length >= 5],
  ['внешних ресурсов нет', (result.resources ?? []).length === 0],
  ['правило печати есть', css.includes('@media print')],
  ['при пустых необязательных датах нет следов подстановки', !/мной\s*\./.test(result.docOptionalEmpty ?? '')],
  ['и нет незаполненных переменных', !/\{\{/.test(result.docOptionalEmpty ?? '')],
];

let failed = 0;
for (const [name, ok] of checks) {
  if (!ok) failed++;
  process.stdout.write(`${ok ? 'OK  ' : 'ФЕЙЛ'} ${name}\n`);
}
process.stdout.write(`\nтитул: ${result.title}\n`);
process.stdout.write(`полей заполнено: ${(result.filled ?? []).join(', ')}\n`);
process.stdout.write(`цитат: ${(result.legalQuotes ?? 0)}, ссылок: ${(result.sourceLinks ?? []).length}, внешних ресурсов: ${(result.resources ?? []).length}\n`);
process.stdout.write(`\nсрок: ${result.term}\n`);
process.stdout.write(`\nначало документа:\n${doc.split('\n').slice(0, 12).join('\n')}\n`);
process.stdout.write(failed ? `\nИТОГ: провалено проверок ${failed}\n` : '\nИТОГ: все проверки пройдены\n');
process.exit(failed ? 1 : 0);
