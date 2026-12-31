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
  // Узел 8: требование нужно выбрать — если ничего не отмечено, отмечаем «уменьшить».
  const umBox = f.elements.proshu_umenshit;
  const osvBox = f.elements.proshu_osvobodit;
  if ((umBox || osvBox) && !(umBox && umBox.checked) && !(osvBox && osvBox.checked) && umBox) {
    umBox.checked = true; umBox.dispatchEvent(new Event('change', { bubbles: true }));
  }

  f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  const first = document.getElementById('doc').textContent;
  // Срок фиксируем сразу после первого формирования: последующие проходы намеренно ломают ввод.
  const termFirst = document.getElementById('term')?.textContent ?? '';

  // Второй проход: очищаем необязательные поля-даты и проверяем, что в документе не остаётся
  // «получена мной .» и прочих следов пустой подстановки.
  for (const el of f.elements) {
    if (!el.name || el.type !== 'date') continue;
    if (el.required) continue;
    set(el, '');
  }
  f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  const second = document.getElementById('doc').textContent;

  // Третий проход: денежные поля получают слова вместо цифр — в документ они попасть не должны.
  const moneyInputs = [...f.elements].filter((el) => el.name && el.inputMode === 'decimal');
  for (const el of moneyInputs) set(el, 'пятьдесят тысяч');
  f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  const third = document.getElementById('doc').textContent;

  // Четвёртый проход: если у узла есть отметка-запрет (например, «по иску возбуждено производство»),
  // документ не должен формироваться.
  let blocked = null;
  const blocker = f.elements.isk_podan;
  if (blocker) {
    if (f.elements.summa) set(f.elements.summa, '58400,50');
    if (f.elements.uderzhano) set(f.elements.uderzhano, '12300');
    blocker.checked = true;
    blocker.dispatchEvent(new Event('change', { bubbles: true }));
    f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    blocked = document.getElementById('doc').textContent;
  }

  // Пятый проход: узел про восстановление пропущенного срока (чекбокс srok_propushchen).
  // Без причины документ не формируется; с причиной в тексте появляется ходатайство.
  let srokBlocked = null;
  let srokDoc = null;
  let srokPresent = false;
  const srokBox = f.elements.srok_propushchen;
  if (srokBox) {
    srokPresent = true;
    for (const el of moneyInputs) set(el, '58400,50');
    if (f.elements.prichina) set(f.elements.prichina, '');
    srokBox.checked = true;
    srokBox.dispatchEvent(new Event('change', { bubbles: true }));
    f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    srokBlocked = document.getElementById('doc').textContent;
    if (f.elements.prichina) set(f.elements.prichina, 'болел, о постановлении узнал из выписки');
    f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    srokDoc = document.getElementById('doc').textContent;
    srokBox.checked = false;
    srokBox.dispatchEvent(new Event('change', { bubbles: true }));
  }

  // Пятый-б проход: узел КАС РФ (чекбокс srok_kas_propushchen) — восстановление срока по ч. 7 ст. 219 КАС.
  let srokKasBlocked = null;
  let srokKasDoc = null;
  let srokKasPresent = false;
  const srokKasBox = f.elements.srok_kas_propushchen;
  if (srokKasBox) {
    srokKasPresent = true;
    for (const el of moneyInputs) set(el, '58400,50');
    if (f.elements.prichina) set(f.elements.prichina, '');
    srokKasBox.checked = true;
    srokKasBox.dispatchEvent(new Event('change', { bubbles: true }));
    f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    srokKasBlocked = document.getElementById('doc').textContent;
    if (f.elements.prichina) set(f.elements.prichina, 'узнал о постановлении поздно');
    f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    srokKasDoc = document.getElementById('doc').textContent;
    srokKasBox.checked = false;
    srokKasBox.dispatchEvent(new Event('change', { bubbles: true }));
  }

  // Пятый-б2 проход: узел кассации по ГПК (чекбокс srok_kass_propushchen) — ч. 2 ст. 375.2 ГПК.
  let srokKassBlocked = null;
  let srokKassDoc = null;
  let srokKassPresent = false;
  const srokKassBox = f.elements.srok_kass_propushchen;
  if (srokKassBox) {
    srokKassPresent = true;
    if (f.elements.prichina) set(f.elements.prichina, '');
    srokKassBox.checked = true;
    srokKassBox.dispatchEvent(new Event('change', { bubbles: true }));
    f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    srokKassBlocked = document.getElementById('doc').textContent;
    if (f.elements.prichina) set(f.elements.prichina, 'узнал о приказе поздно');
    f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    srokKassDoc = document.getElementById('doc').textContent;
    srokKassBox.checked = false;
    srokKassBox.dispatchEvent(new Event('change', { bubbles: true }));
  }

  // Пятый-б3 проход: истёкший срок кассации без отметки блокирует документ; с отметкой и причиной — ходатайство.
  let kassExpiredPresent = false;
  let kassExpiredBlocked = null;
  let kassExpiredFixedDoc = null;
  if (srokKassBox && f.elements.data_vstupleniya) {
    kassExpiredPresent = true;
    const savedVstuplenie = f.elements.data_vstupleniya.value || YESTERDAY;
    if (f.elements.prichina) set(f.elements.prichina, 'узнал о приказе поздно');
    srokKassBox.checked = false; srokKassBox.dispatchEvent(new Event('change', { bubbles: true }));
    set(f.elements.data_vstupleniya, '2020-01-01');
    f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    kassExpiredBlocked = document.getElementById('doc').textContent;
    srokKassBox.checked = true; srokKassBox.dispatchEvent(new Event('change', { bubbles: true }));
    f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    kassExpiredFixedDoc = document.getElementById('doc').textContent;
    srokKassBox.checked = false; srokKassBox.dispatchEvent(new Event('change', { bubbles: true }));
    set(f.elements.data_vstupleniya, savedVstuplenie);
  }

  // Пятый-б4 проход: арбитражные возражения (srok_apk_propushchen) — ч. 5 ст. 229.5 АПК РФ.
  let srokApkBlocked = null;
  let srokApkDoc = null;
  let srokApkPresent = false;
  let apkExpiredPresent = false;
  let apkExpiredBlocked = null;
  let apkExpiredFixedDoc = null;
  const srokApkBox = f.elements.srok_apk_propushchen;
  if (srokApkBox) {
    srokApkPresent = true;
    for (const el of moneyInputs) set(el, '58400,50');
    if (f.elements.prichina) set(f.elements.prichina, '');
    srokApkBox.checked = true; srokApkBox.dispatchEvent(new Event('change', { bubbles: true }));
    f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    srokApkBlocked = document.getElementById('doc').textContent;
    if (f.elements.prichina) set(f.elements.prichina, 'болел, не мог получить приказ');
    f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    srokApkDoc = document.getElementById('doc').textContent;
    srokApkBox.checked = false; srokApkBox.dispatchEvent(new Event('change', { bubbles: true }));
  }
  if (srokApkBox && f.elements.data_polucheniya) {
    apkExpiredPresent = true;
    for (const el of moneyInputs) set(el, '58400,50');
    const savedPolucheniya = f.elements.data_polucheniya.value || YESTERDAY;
    if (f.elements.prichina) set(f.elements.prichina, 'болел, не мог получить приказ');
    srokApkBox.checked = false; srokApkBox.dispatchEvent(new Event('change', { bubbles: true }));
    set(f.elements.data_polucheniya, '2020-01-01');
    f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    apkExpiredBlocked = document.getElementById('doc').textContent;
    srokApkBox.checked = true; srokApkBox.dispatchEvent(new Event('change', { bubbles: true }));
    f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    apkExpiredFixedDoc = document.getElementById('doc').textContent;
    srokApkBox.checked = false; srokApkBox.dispatchEvent(new Event('change', { bubbles: true }));
    set(f.elements.data_polucheniya, savedPolucheniya);
  }

  // Пятый-б5 проход: арбитражная кассация (srok_kass_apk_propushchen) — ч. 2 ст. 276 АПК РФ.
  let srokKassApkBlocked = null;
  let srokKassApkDoc = null;
  let srokKassApkPresent = false;
  let kassApkExpiredPresent = false;
  let kassApkExpiredBlocked = null;
  let kassApkExpiredFixedDoc = null;
  const srokKassApkBox = f.elements.srok_kass_apk_propushchen;
  if (srokKassApkBox) {
    srokKassApkPresent = true;
    for (const el of moneyInputs) set(el, '58400,50');
    if (f.elements.prichina) set(f.elements.prichina, '');
    srokKassApkBox.checked = true; srokKassApkBox.dispatchEvent(new Event('change', { bubbles: true }));
    f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    srokKassApkBlocked = document.getElementById('doc').textContent;
    if (f.elements.prichina) set(f.elements.prichina, 'узнал о приказе поздно');
    f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    srokKassApkDoc = document.getElementById('doc').textContent;
    srokKassApkBox.checked = false; srokKassApkBox.dispatchEvent(new Event('change', { bubbles: true }));
  }
  if (srokKassApkBox && f.elements.data_vstupleniya) {
    kassApkExpiredPresent = true;
    for (const el of moneyInputs) set(el, '58400,50');
    const savedVstuplenieApk = f.elements.data_vstupleniya.value || YESTERDAY;
    if (f.elements.prichina) set(f.elements.prichina, 'узнал о приказе поздно');
    srokKassApkBox.checked = false; srokKassApkBox.dispatchEvent(new Event('change', { bubbles: true }));
    set(f.elements.data_vstupleniya, '2020-01-01');
    f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    kassApkExpiredBlocked = document.getElementById('doc').textContent;
    srokKassApkBox.checked = true; srokKassApkBox.dispatchEvent(new Event('change', { bubbles: true }));
    f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    kassApkExpiredFixedDoc = document.getElementById('doc').textContent;
    srokKassApkBox.checked = false; srokKassApkBox.dispatchEvent(new Event('change', { bubbles: true }));
    set(f.elements.data_vstupleniya, savedVstuplenieApk);
  }

  // Пятый-в проход: узел 8 (уменьшение сбора / освобождение). Проверяем варианты выбора требования.
  let umenshPresent = false;
  let umenshOnlyDoc = null;
  let osvobOnlyDoc = null;
  let obaDoc = null;
  let netTrebDoc = null;
  if (umBox || osvBox) {
    umenshPresent = true;
    for (const el of moneyInputs) set(el, '58400,50');
    if (osvBox) { osvBox.checked = false; osvBox.dispatchEvent(new Event('change', { bubbles: true })); }
    if (umBox) { umBox.checked = true; umBox.dispatchEvent(new Event('change', { bubbles: true })); }
    f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    umenshOnlyDoc = document.getElementById('doc').textContent;
    if (osvBox && umBox) {
      umBox.checked = false; umBox.dispatchEvent(new Event('change', { bubbles: true }));
      osvBox.checked = true; osvBox.dispatchEvent(new Event('change', { bubbles: true }));
      f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      osvobOnlyDoc = document.getElementById('doc').textContent;
      umBox.checked = true; umBox.dispatchEvent(new Event('change', { bubbles: true }));
      f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      obaDoc = document.getElementById('doc').textContent;
      umBox.checked = false; umBox.dispatchEvent(new Event('change', { bubbles: true }));
      osvBox.checked = false; osvBox.dispatchEvent(new Event('change', { bubbles: true }));
      f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      netTrebDoc = document.getElementById('doc').textContent;
      umBox.checked = true; umBox.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }

  // Шестой проход: узел ФЗ-229 (чекбокс ne_izveshchen) — два основания начала срока по ст. 122.
  let neIzvDoc = null;
  let neIzvPresent = false;
  const izvBox = f.elements.ne_izveshchen;
  if (izvBox) {
    neIzvPresent = true;
    izvBox.checked = true;
    izvBox.dispatchEvent(new Event('change', { bubbles: true }));
    f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    neIzvDoc = document.getElementById('doc').textContent;
    izvBox.checked = false;
    izvBox.dispatchEvent(new Event('change', { bubbles: true }));
  }

  return {
    doc: first,
    docOptionalEmpty: second,
    docWordsInMoney: third,
    docBlocked: blocked,
    srokBlocked,
    srokDoc,
    srokPresent,
    srokKasBlocked,
    srokKasDoc,
    srokKasPresent,
    srokKassBlocked,
    srokKassDoc,
    srokKassPresent,
    kassExpiredBlocked,
    kassExpiredFixedDoc,
    kassExpiredPresent,
    srokApkBlocked,
    srokApkDoc,
    srokApkPresent,
    apkExpiredBlocked,
    apkExpiredFixedDoc,
    apkExpiredPresent,
    srokKassApkBlocked,
    srokKassApkDoc,
    srokKassApkPresent,
    kassApkExpiredBlocked,
    kassApkExpiredFixedDoc,
    kassApkExpiredPresent,
    umenshPresent,
    umenshOnlyDoc,
    osvobOnlyDoc,
    obaDoc,
    netTrebDoc,
    neIzvDoc,
    neIzvPresent,
    moneyFieldCount: moneyInputs.length,
    term: termFirst,
    pageText: document.body.innerText,
    filled,
    resources: performance.getEntriesByType('resource').map((r) => r.name),
    metrika: !!document.querySelector('script[src*="mc.yandex.ru/metrika/tag.js"], script[src*="mc.yandex.com/metrika/tag.js"]'),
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
  ['в документе есть ссылка на норму', /ГПК РФ|ГК РФ|АПК РФ|КАС РФ|Пленума Верховного Суда|Федерального закона|[Кк]одекса Российской Федерации/.test(doc)],
  ['срок показан или явно сказано, что его нет', /Последний день подачи|Рабочих дней|Срок истёк|Дата получения в будущем|Указанная дата в будущем|не устанавливает срока/.test((result.term ?? '') + (result.pageText ?? ''))],
  ['правовые цитаты на странице есть', (result.legalQuotes ?? 0) >= 5],
  ['ссылки на источники есть', (result.sourceLinks ?? []).length >= 5],
  ['внешних ресурсов нет, кроме счётчика Метрики', (result.resources ?? []).filter((u) => !/^https:\/\/(mc\.yandex\.ru|mc\.yandex\.com)\//.test(u)).length === 0],
  ['счётчик Яндекс.Метрики подключён', result.metrika === true],
  ['правило печати есть', css.includes('@media print')],
  ['при пустых необязательных датах нет следов подстановки', !/мной\s*\./.test(result.docOptionalEmpty ?? '')],
  ['и нет незаполненных переменных', !/\{\{/.test(result.docOptionalEmpty ?? '')],
  ['слова в денежных полях не попадают в документ', (result.moneyFieldCount ?? 0) === 0 || !/пятьдесят тысяч/.test(result.docWordsInMoney ?? '')],
  ['отметка-запрет блокирует формирование документа', result.docBlocked === null || /не сформирован/.test(result.docBlocked ?? '')],
  // Проверки ниже включаются только на узлах с соответствующими полями: без них печатается «пропущено».
  ['пропущенный срок без причины блокирует документ', /не сформирован/.test(result.srokBlocked ?? ''), !result.srokPresent],
  ['с причиной появляется ходатайство о восстановлении срока', /восстановить/.test(result.srokDoc ?? ''), !result.srokPresent],
  ['пропущенный срок по КАС без причины блокирует документ', /не сформирован/.test(result.srokKasBlocked ?? ''), !result.srokKasPresent],
  ['с причиной появляется ходатайство о восстановлении срока по КАС', /восстановить/.test(result.srokKasDoc ?? ''), !result.srokKasPresent],
  ['пропущенный срок кассации без причины блокирует документ', /не сформирован/.test(result.srokKassBlocked ?? ''), !result.srokKassPresent],
  ['с причиной появляется ходатайство о восстановлении срока кассации', /восстановить/.test(result.srokKassDoc ?? ''), !result.srokKassPresent],
  ['истёкший срок кассации без отметки о пропуске блокирует документ', /не сформирован/.test(result.kassExpiredBlocked ?? ''), !result.kassExpiredPresent],
  ['с отметкой и причиной при истёкшем сроке появляется ходатайство', /восстановить/.test(result.kassExpiredFixedDoc ?? ''), !result.kassExpiredPresent],
  ['срок возражений в арбитражный суд без причины блокирует документ', /не сформирован/.test(result.srokApkBlocked ?? ''), !result.srokApkPresent],
  ['с причиной появляется обоснование невозможности (АПК)', /[Нн]евозможность/.test(result.srokApkDoc ?? ''), !result.srokApkPresent],
  ['истёкший срок возражений в арбитражный суд без отметки блокирует документ', /не сформирован/.test(result.apkExpiredBlocked ?? ''), !result.apkExpiredPresent],
  ['с отметкой и причиной при истёкшем сроке появляется обоснование (АПК)', /[Нн]евозможность/.test(result.apkExpiredFixedDoc ?? ''), !result.apkExpiredPresent],
  ['срок кассации на арбитражный приказ без причины блокирует документ', /не сформирован/.test(result.srokKassApkBlocked ?? ''), !result.srokKassApkPresent],
  ['с причиной появляется ходатайство о восстановлении срока кассации (АПК)', /восстановить/.test(result.srokKassApkDoc ?? ''), !result.srokKassApkPresent],
  ['истёкший срок кассации на арбитражный приказ без отметки блокирует документ', /не сформирован/.test(result.kassApkExpiredBlocked ?? ''), !result.kassApkExpiredPresent],
  ['с отметкой и причиной при истёкшем сроке появляется ходатайство (АПК)', /восстановить/.test(result.kassApkExpiredFixedDoc ?? ''), !result.kassApkExpiredPresent],
  ['без отметки о неизвещении основание срока — день постановления/действия', /вынесено \(действие совершено\)/.test(result.doc ?? ''), !result.neIzvPresent],
  ['отметка «не извещали» меняет основание срока на день, когда узнал', /стало известно/.test(result.neIzvDoc ?? ''), !result.neIzvPresent],
  ['узел 8: выбор «уменьшить» даёт требование с расчётом одной четверти', /ПРОШУ:\s*1\.\s*Уменьшить размер исполнительского сбора/.test(result.umenshOnlyDoc ?? '') && /43\s*800,38/.test(result.umenshOnlyDoc ?? ''), !result.umenshPresent],
  ['узел 8: в расчёте сохраняются копейки исходной суммы (58 400,50 руб.)', /с 58\s*400,50 руб\./.test(result.umenshOnlyDoc ?? ''), !result.umenshPresent],
  ['узел 8: выбор «освободить» убирает требование об уменьшении', /ПРОШУ:\s*1\.\s*Освободить от взыскания/.test(result.osvobOnlyDoc ?? '') && !/1\.\s*Уменьшить размер исполнительского сбора/.test(result.osvobOnlyDoc ?? ''), !result.umenshPresent],
  ['узел 8: оба требования выводятся вместе', /1\.\s*Уменьшить размер исполнительского сбора[\s\S]*2\.\s*Освободить от взыскания/.test(result.obaDoc ?? ''), !result.umenshPresent],
  ['узел 8: без выбора требования документ не формируется', /не сформирован/.test(result.netTrebDoc ?? ''), !result.umenshPresent],
];

let failed = 0;
let skipped = 0;
for (const [name, ok, skip] of checks) {
  if (skip) {
    skipped++;
    process.stdout.write(`ПРОП ${name} — нет таких полей у узла\n`);
    continue;
  }
  if (!ok) failed++;
  process.stdout.write(`${ok ? 'OK  ' : 'ФЕЙЛ'} ${name}\n`);
}
process.stdout.write(`\nтитул: ${result.title}\n`);
process.stdout.write(`полей заполнено: ${(result.filled ?? []).join(', ')}\n`);
process.stdout.write(`цитат: ${(result.legalQuotes ?? 0)}, ссылок: ${(result.sourceLinks ?? []).length}, внешних ресурсов: ${(result.resources ?? []).length}\n`);
process.stdout.write(`\nсрок: ${result.term}\n`);
process.stdout.write(`\nначало документа:\n${doc.split('\n').slice(0, 12).join('\n')}\n`);
process.stdout.write(`\nИТОГ: ${failed ? 'ПРОВАЛ' : 'все проверки пройдены'} · проверок ${checks.length - skipped}, пропущено ${skipped}, провалено ${failed}\n`);
process.exit(failed ? 1 : 0);
