// Приёмочный тест ИМЕННО ПЕРВОГО УЗЛА («Отмена судебного приказа»): четыре сценария —
// срок в запасе, приказ не получен и срок пропущен, мусор в сумме и пропуск без причины.
// Для любого другого узла используйте универсальный smoke-generic.mjs.
//
//   node tools/build/smoke-sudebnyj-prikaz-otmena.mjs <path-to-index.html> [screenshot.png]
import { pathToFileURL } from 'node:url';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { launch, Cdp } from '../recon/browser.mjs';

const [file, shot] = process.argv.slice(2);
if (!file) {
  process.stdout.write('usage: smoke-sudebnyj-prikaz-otmena.mjs <path-to-index.html> [screenshot.png]\n');
  process.exit(2);
}

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = new Date();
const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
const longAgo = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 40);

await launch({});
const cdp = await new Cdp().connect();
const page = await cdp.newPage();
await page.navigate(pathToFileURL(file).href, 2000);

const result = await page.evalJs(`(() => {
  const f = document.getElementById('f');
  if (!f) return { error: 'форма не найдена' };
  const setterFor = (el) => Object.getOwnPropertyDescriptor(
    el instanceof window.HTMLTextAreaElement ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype,
    'value',
  ).set;
  const set = (name, value) => {
    const el = f.elements[name];
    if (!el) throw new Error('нет поля ' + name);
    setterFor(el).call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const setCheck = (name, on) => { const el = f.elements[name]; el.checked = on; el.dispatchEvent(new Event('change', { bubbles: true })); };
  const submit = () => f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  const out = {};

  // Сценарий 1: срок в запасе, без ФИО судьи, сумма с копейками
  set('uchastok', '№ 12 г. Твери');
  set('nomer', '2-1234/2026');
  set('data', '2026-12-01');
  set('poluchil', '${iso(yesterday)}');
  set('vzyskatel', 'ООО «Ромашка»');
  set('summa', '58400,50');
  set('fio', 'Иванов Иван Иванович');
  set('adres', '170000, г. Тверь, ул. Ленина, д. 1, кв. 2');
  setCheck('ne_poluchen', false);
  submit();
  out.docFresh = document.getElementById('doc').textContent;
  out.termFresh = document.getElementById('term').textContent;
  out.hranenieDisabled = f.elements.hranenie.disabled;

  // Сценарий 2: приказ не получен, срок хранения истёк давно, причина и приложения указаны
  setCheck('ne_poluchen', true);
  set('hranenie', '${iso(longAgo)}');
  set('prichina', 'не проживал по адресу, о приказе узнал от приставов');
  set('prilozheniya', 'отчёт об отслеживании письма, договор аренды');
  submit();
  out.docNotReceived = document.getElementById('doc').textContent;
  out.termNotReceived = document.getElementById('term').textContent;

  // Сценарий 3: в сумме слова вместо цифр
  setCheck('ne_poluchen', false);
  set('poluchil', '${iso(yesterday)}');
  set('summa', 'пятьдесят восемь тысяч');
  submit();
  out.docBadSum = document.getElementById('doc').textContent;

  // Сценарий 4: срок пропущен, а причина и приложения не заполнены — документ формировать нельзя
  setCheck('ne_poluchen', true);
  set('hranenie', '${iso(longAgo)}');
  set('prichina', '');
  set('prilozheniya', '');
  set('summa', '58400,50');
  submit();
  out.docNoReason = document.getElementById('doc').textContent;
  out.termNoReason = document.getElementById('term').textContent;

  out.resources = performance.getEntriesByType('resource').map((r) => r.name);
  out.metrika = !!document.querySelector('script[src*="mc.yandex.ru/metrika/tag.js"], script[src*="mc.yandex.com/metrika/tag.js"]');
  out.legalQuotes = [...document.querySelectorAll('blockquote')].length;
  out.sourceLinks = [...document.querySelectorAll('.src a')].map((a) => a.href);
  out.css = document.querySelector('style')?.textContent ?? '';
  out.title = document.title;
  return out;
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

const doc = result.docFresh ?? '';
const docNr = result.docNotReceived ?? '';
const docBad = result.docBadSum ?? '';
const css = result.css ?? '';
const checks = [
  ['документ сформирован', doc.includes('ВОЗРАЖЕНИЕ')],
  ['подставлен участок', doc.includes('судебного участка № 12 г. Твери')],
  ['номер и дата приказа на месте', doc.includes('2-1234/2026') && doc.includes('01.12.2026')],
  ['сумма с копейками не умножена на 100', /58[\s\u00a0\u202f]400,50\s?руб\./.test(doc)],
  ['необязательное поле «судья» не оставило прочерка', !doc.includes('Иванов И.И.') && !/___\s*\n\s*от должника/.test(doc)],
  ['не осталось незаполненных переменных', !/\{\{/.test(doc)],
  ['срок в запасе, а не «истёк»', /Рабочих дней в запасе/.test(result.termFresh ?? '') && !/Срок истёк/.test(result.termFresh ?? '')],
  ['срок рассчитан по календарю (январь 2027)', /20\.01\.2027/.test(result.termFresh ?? '')],
  ['в расчёте объяснены рабочие дни и ст. 108', /ст\. 107 ГПК РФ/.test(result.termFresh ?? '') && /ст\. 108 ГПК РФ/.test(result.termFresh ?? '')],
  ['сценарий «приказ не получен» работает', docNr.includes('не получена')],
  ['в сценарии «не получен» есть ссылка на п. 32', docNr.includes('пункту 32')],
  ['пропущенный срок дополняет документ ходатайством', docNr.includes('восстановить срок')],
  ['ходатайство опирается на п. 33 и содержит причину', docNr.includes('пункт 33') && docNr.includes('не проживал по адресу')],
  ['к ходатайству приложены документы', docNr.includes('отчёт об отслеживании письма')],
  ['в сценарии «не получен» срок истёк', /Срок истёк/.test(result.termNotReceived ?? '')],
  ['сумма словами не превращается в число', /не сформирован/.test(docBad) && !/0 руб/.test(docBad)],
  ['при пропуске срока без причины документ не формируется', /не сформирован/.test(result.docNoReason ?? '')],
  ['и просит заполнить причину и приложения', /причину и приложения|Какие документы/.test(result.termNoReason ?? '')],
  ['поле даты хранения блокируется, пока не отмечено «не получен»', result.hranenieDisabled === true],
  ['внешних ресурсов нет, кроме счётчика Метрики', (result.resources ?? []).filter((u) => !/^https:\/\/(mc\.yandex\.ru|mc\.yandex\.com)\//.test(u)).length === 0],
  ['счётчик Яндекс.Метрики подключён', result.metrika === true],
  ['правовых цитат на странице не меньше 13', (result.legalQuotes ?? 0) >= 13],
  ['есть ссылка на официальную публикацию pravo.gov.ru', (result.sourceLinks ?? []).some((u) => u.includes('pravo.gov.ru'))],
  ['есть ссылка на официальную публикацию Верховного Суда', (result.sourceLinks ?? []).some((u) => u.includes('vsrf.ru'))],
  ['правило печати скрывает заголовок раздела', css.includes('@media print') && css.includes('#doc-sec > h2')],
];

let failed = 0;
for (const [name, ok] of checks) {
  if (!ok) failed++;
  process.stdout.write(`${ok ? 'OK  ' : 'ФЕЙЛ'} ${name}\n`);
}
process.stdout.write(`\nтитул: ${result.title}\n`);
process.stdout.write(`ссылок на источники: ${(result.sourceLinks ?? []).length}, внешних ресурсов: ${(result.resources ?? []).length}\n`);
process.stdout.write(`\nсрок (сценарий 1): ${result.termFresh}\n`);
process.stdout.write(`\nходатайство (сценарий 2):\n${docNr.split('ПРОШУ:')[1]?.split('Приложение')[0]?.trim().slice(0, 400) ?? '—'}\n`);
process.stdout.write(failed ? `\nИТОГ: провалено проверок ${failed}\n` : '\nИТОГ: все проверки пройдены\n');
process.exit(failed ? 1 : 0);
