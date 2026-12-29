// Ревизия 3, зонд: срок по календарю, ходатайство, суммы, печать, и отдельно —
// поведение страницы, если данные календаря отсутствуют (копия страницы с CAL_DATES=[]).
// Артефакты узла не изменяются. Результат → ontology/audit/refetch3/probe5.json
import { pathToFileURL } from 'node:url';
import { writeFileSync, readFileSync } from 'node:fs';
import { launch, Cdp } from '../../../tools/recon/browser.mjs';

const REAL = process.argv[2] || 'build/sudebnyj-prikaz-otmena/index.html';
const HELPERS = `
  const f = document.getElementById('f');
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  const setterFor = (el) => Object.getOwnPropertyDescriptor(
    el instanceof window.HTMLTextAreaElement ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype, 'value').set;
  const set = (n, v) => { const el = f.elements[n]; setterFor(el).call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); };
  const check = (on) => { const el = f.elements.ne_poluchen; el.checked = on; el.dispatchEvent(new Event('change', { bubbles: true })); };
  const reset = () => { f.reset(); check(false); document.getElementById('doc').textContent='ПУСТО'; document.getElementById('term').textContent='ПУСТО'; };
  const clickSubmit = () => document.querySelector('#f button[type=submit]').click();
  const term = () => document.getElementById('term').textContent;
  const doc = () => document.getElementById('doc').textContent;
  const BASE = { uchastok:'№ 12 г. Твери', nomer:'2-1234/2026', data:'2026-12-01', poluchil:'2026-12-28', vzyskatel:'ООО «Ромашка»', summa:'58400,50', fio:'Иванов Иван Иванович', adres:'170000, г. Тверь, ул. Ленина, д. 1, кв. 2' };
  const fill = (extra) => { reset(); const d = Object.assign({}, BASE, extra||{}); for (const k in d) if (f.elements[k] && k!=='ne_poluchen') set(k, d[k]); };
`;

await launch({});
const cdp = await new Cdp().connect();

// ---------- 1. Реальная страница ----------
const page = await cdp.newPage();
await page.navigate(pathToFileURL(REAL).href, 1500);
const main = await page.evalJs(`(() => { ${HELPERS}
  const r = {};
  const short = (s) => s.replace('Считаем по рабочим дням:','[сноска]').slice(0, 190);

  // A. срок по календарю
  r.term = [];
  for (const d of ['2026-12-28','2026-12-15','2026-12-19','2026-12-30','2027-02-07','2028-01-10','2027-12-28']) {
    fill({ poluchil: d }); clickSubmit();
    r.term.push({ poluchil: d, text: short(term()) });
  }
  // B. «не получен» + дата хранения в будущем
  fill(); check(true); set('hranenie','2027-03-01'); clickSubmit();
  r.hranenieFuture = short(term());

  // C. ходатайство: не пропущен / пропущен с причиной / пропущен без причины
  fill({ poluchil: '2026-12-28' }); clickSubmit();
  r.block_fresh = /восстановить срок/.test(doc());
  fill({ poluchil: '2026-11-01', prichina: 'не получал приказ, находился на лечении', prilozheniya: 'справка о болезни, отчёт об отслеживании' }); clickSubmit();
  const withBlock = doc();
  r.block_expired_with = {
    hasRequest: /Одновременно прошу восстановить срок представления возражений/.test(withBlock),
    hasPrichina: withBlock.includes('находился на лечении'),
    hasPrilozheniya: withBlock.includes('справка о болезни'),
    citesP33: /пункт 33/.test(withBlock),
    framework: /статьями 107, 108, 128 и 129/.test(withBlock),
    beforeProsba: withBlock.split('Одновременно прошу')[0].split('\\n').slice(-6).join(' | '),
  };
  fill({ poluchil: '2026-11-01' }); clickSubmit();
  const noPrichina = doc();
  r.block_expired_empty = {
    emitted: /Одновременно прошу восстановить срок/.test(noPrichina),
    hasBlankPrichina: /препятствовавшие[\\s\\S]{0,40}___/.test(noPrichina),
    hasBlankPrilozh: /прилагаю: ___/.test(noPrichina),
    snippet: (noPrichina.match(/Одновременно прошу[\\s\\S]{0,260}/) || [''])[0].replace(/\\n/g,' '),
  };

  // D. суммы
  r.money = [];
  for (const v of ['58400,50','58 400','пятьдесят восемь тысяч','abc123','0','1 000 000,5']) {
    fill({ poluchil:'2026-12-28', summa: v }); clickSubmit();
    const m = doc().match(/размере ([^\\n]*)/);
    r.money.push({ input: v, rendered: m ? m[1] : null });
  }

  // E. упоминания пограничных тем на странице
  const body = document.body.innerText;
  r.pageMentions = {
    alimenty: (body.match(/алимент/gi) || []).length,
    solidarnye: (body.match(/солидарн/gi) || []).length,
    arbitrazh: (body.match(/арбитраж/gi) || []).length,
    moiArbitr: (body.match(/Мой арбитр/gi) || []).length,
    kassaciya: (body.match(/кассац/gi) || []).length,
    smert: (body.match(/смерт|умерш|наследник/gi) || []).length,
    pravoCard: (body.match(/карточка документа/gi) || []).length,
    bezOsnovaniya: (body.match(/правовое основание уточняется/gi) || []).length,
  };
  r.resources = performance.getEntriesByType('resource').map((x) => x.name);
  return r;
})()`);

await cdp.send('Emulation.setEmulatedMedia', { media: 'print' }, page.sessionId);
const printVisible = await page.evalJs(`(() => {
  const res = {};
  for (const s of ['header','footer','form#f','.cta','.privacy','.term-card','.badge-row','.branches','.steps-sec','.legal-sec','.check-sec','section#doc-sec','#doc-sec > h2','.doc','#term']) {
    const el = document.querySelector(s);
    res[s] = el ? getComputedStyle(el).display : 'нет элемента';
  }
  return res;
})()`);
await cdp.send('Emulation.setEmulatedMedia', { media: '' }, page.sessionId);
await page.close();

// ---------- 2. Копия страницы без данных календаря ----------
const html = readFileSync(REAL, 'utf8');
const patched = html.replace(/var CAL_DATES = \[[^\]]*\];/, 'var CAL_DATES = [];');
const changed = patched !== html;
writeFileSync('ontology/audit/refetch3/page-no-calendar.html', patched, 'utf8');
const page2 = await cdp.newPage();
await page2.navigate(pathToFileURL('ontology/audit/refetch3/page-no-calendar.html').href, 1200);
const noCal = await page2.evalJs(`(() => { ${HELPERS}
  const r = { calDatesEmpty: true };
  fill({ poluchil: '2026-12-28' }); clickSubmit();
  r.fresh = term();
  fill({ poluchil: '2026-11-01' }); clickSubmit();
  r.expired = term();
  return r;
})()`);
await page2.close();
cdp.close();

writeFileSync('ontology/audit/refetch3/probe5.json', JSON.stringify({ main, printVisible, noCal, patchedOk: changed }, null, 1) + '\n', 'utf8');
