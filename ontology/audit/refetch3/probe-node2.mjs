// Узел 2, зонд: калькулятор срока от поля «когда препятствие исчезло», документ, печать.
// Результат → ontology/audit/refetch3/probe-node2.json
import { pathToFileURL } from 'node:url';
import { writeFileSync } from 'node:fs';
import { launch, Cdp } from '../../../tools/recon/browser.mjs';

const FILE = process.argv[2] || 'build/sudebnyj-prikaz-vosstanovlenie-sroka/index.html';
const HELPERS = `
  const f = document.getElementById('f');
  const setterFor = (el) => Object.getOwnPropertyDescriptor(
    el instanceof window.HTMLTextAreaElement ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype, 'value').set;
  const set = (n, v) => { const el = f.elements[n]; if (!el) throw new Error('нет поля ' + n); setterFor(el).call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); };
  const reset = () => { f.reset(); document.getElementById('doc').textContent='ПУСТО'; document.getElementById('term').textContent='ПУСТО'; };
  const clickSubmit = () => document.querySelector('#f button[type=submit]').click();
  const forceSubmit = () => f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  const term = () => document.getElementById('term').textContent;
  const doc = () => document.getElementById('doc').textContent;
  const BASE = { uchastok:'№ 12 г. Твери', nomer:'2-1234/2026', data:'2026-12-01', poluchil:'2026-12-10', vzyskatel:'ООО «Ромашка»', summa:'58400,50', prichina:'не получал письмо, оно вернулось в суд; находился на лечении', kogda_prekratilos:'2026-12-18', prilozheniya:'отчёт об отслеживании письма, справка о болезни', fio:'Иванов Иван Иванович', adres:'170000, г. Тверь, ул. Ленина, д. 1, кв. 2' };
  const fill = (extra) => { reset(); const d = Object.assign({}, BASE, extra||{}); for (const k in d) if (f.elements[k]) set(k, d[k]); };
  const short = (s) => s.replace('Считаем по рабочим дням:','[сноска]').slice(0, 170);
`;

await launch({});
const cdp = await new Cdp().connect();
const page = await cdp.newPage();
await page.navigate(pathToFileURL(FILE).href, 1500);

const r = await page.evalJs(`(() => { ${HELPERS}
  const out = {};

  // 1. базовый расчёт
  fill({}); clickSubmit();
  out.base = short(term());
  out.docBase = doc();

  // 2. последний день (десятый рабочий день = сегодня 29.12.2026 → старт 15.12.2026)
  fill({ kogda_prekratilos: '2026-12-15' }); clickSubmit();
  out.lastDay = short(term());

  // 3. срок истёк
  fill({ kogda_prekratilos: '2026-11-01' }); clickSubmit();
  out.expired = short(term());
  out.docExpired = doc();

  // 4. дата в будущем
  fill({ kogda_prekratilos: '2027-02-07' }); clickSubmit();
  out.future = short(term());

  // 5. дата за пределами календаря (2025)
  fill({ kogda_prekratilos: '2025-06-02' }); clickSubmit();
  out.outOfRange = short(term());

  // 6. пустое обязательное поле — клик по кнопке
  fill({ kogda_prekratilos: '' });
  const invalidBefore = [...f.elements].filter(e => e.willValidate && !e.checkValidity()).map(e => e.name);
  clickSubmit();
  out.emptyRequired = { invalid: invalidBefore, docAfterClick: doc().slice(0, 30) };
  forceSubmit();
  out.emptyRequiredAfterForce = (doc().match(/прекратились[\\s\\S]{0,60}/) || [''])[0].replace(/\\n/g,' ');

  // 7. незаполненная (необязательная) дата получения приказа
  fill({ poluchil: '' }); clickSubmit();
  out.noPoluchil = (doc().match(/Копия судебного приказа[^\\n]*/) || [''])[0];
  out.noPoluchilLine = doc().split('\\n').filter(l => /Копия судебного приказа/.test(l))[0] ?? null;

  // 8. сумма словами
  fill({ summa: 'пятьдесят восемь тысяч' }); clickSubmit();
  out.moneyWords = (doc().match(/размере ([^\\n]*)/) || [])[1] ?? null;

  // 9. печать/приватность
  out.resources = performance.getEntriesByType('resource').map(x => x.name);
  out.mentions = {
    vosstanovit: (document.body.innerText.match(/восстанов/gi) || []).length,
    desyatDney: (document.body.innerText.match(/десяти дней|10 дней/gi) || []).length,
    poluchil: (document.body.innerText.match(/получени/gi) || []).length,
    vzyzskanie: (document.body.innerText.match(/Мой арбитр|арбитраж/gi) || []).length,
  };
  return out;
})()`);

await cdp.send('Emulation.setEmulatedMedia', { media: 'print' }, page.sessionId);
const printVisible = await page.evalJs(`(() => {
  const res = {};
  for (const s of ['header','footer','form#f','.cta','.privacy','.term-card','.badge-row','.branches','.steps-sec','.legal-sec','.check-sec','section#doc-sec','#doc-sec > h2','.doc']) {
    const el = document.querySelector(s);
    res[s] = el ? getComputedStyle(el).display : 'нет элемента';
  }
  return res;
})()`);
await cdp.send('Emulation.setEmulatedMedia', { media: '' }, page.sessionId);

await page.close();
cdp.close();
writeFileSync('ontology/audit/refetch3/probe-node2.json', JSON.stringify({ r, printVisible }, null, 1) + '\n', 'utf8');
