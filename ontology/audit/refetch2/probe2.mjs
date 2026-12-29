// Ревизия 2, зонд генератора: срок, деньги, «не получен», печать, выходной день.
// Артефакты узла не изменяются. Результат → ontology/audit/refetch2/probe2.json
import { pathToFileURL } from 'node:url';
import { writeFileSync } from 'node:fs';
import { launch, Cdp } from '../../../tools/recon/browser.mjs';

const FILE = pathToFileURL('build/sudebnyj-prikaz-otmena/index.html').href;
const HELPERS = `
  const f = document.getElementById('f');
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  const set = (n, v) => { const el = f.elements[n]; setter.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); };
  const check = (on) => { const el = f.elements.ne_poluchen; el.checked = on; el.dispatchEvent(new Event('change', { bubbles: true })); };
  const reset = () => { f.reset(); f.reset(); f.elements.ne_poluchen.checked = false; f.elements.ne_poluchen.dispatchEvent(new Event('change',{bubbles:true})); document.getElementById('doc').textContent='ПУСТО'; document.getElementById('term').textContent='ПУСТО'; };
  const clickSubmit = () => document.querySelector('#f button[type=submit]').click();
  const forceSubmit = () => f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  const out = () => ({ doc: document.getElementById('doc').textContent, term: document.getElementById('term').textContent, disabledPoluchil: f.elements.poluchil.disabled, disabledHranenie: f.elements.hranenie.disabled });
  const BASE = { uchastok:'№ 12 г. Твери', nomer:'2-1234/2026', data:'2026-12-01', vzyskatel:'ООО «Ромашка»', summa:'58400,50', fio:'Иванов Иван Иванович', adres:'170000, г. Тверь, ул. Ленина, д. 1, кв. 2' };
  const fillBase = (extra) => { reset(); const d = Object.assign({}, BASE, extra||{}); for (const k in d) if (f.elements[k] && k!=='ne_poluchen') set(k, d[k]); };
`;

await launch({});
const cdp = await new Cdp().connect();

// ---------- Часть 1: обычная страница ----------
const page = await cdp.newPage();
await page.navigate(FILE, 1500);

const part1 = await page.evalJs(`(() => { ${HELPERS}
  const r = {};

  // A. Пустая форма, нажатие кнопки (реальная валидация)
  reset(); clickSubmit();
  r.A_emptyClick = { invalid: [...f.elements].filter(e => e.willValidate && !e.checkValidity()).map(e => e.name), doc: document.getElementById('doc').textContent };

  // B. Дата получения пустая, всё остальное заполнено -> нажатие кнопки
  fillBase(); set('poluchil',''); clickSubmit();
  r.B_noPoluchil = { invalid: [...f.elements].filter(e => e.willValidate && !e.checkValidity()).map(e => e.name), doc: document.getElementById('doc').textContent.slice(0,60) };

  // C. «Не получен», дата хранения пустая -> нажатие кнопки
  fillBase(); check(true); clickSubmit();
  r.C_notReceivedNoDate_click = { invalid: [...f.elements].filter(e => e.willValidate && !e.checkValidity()).map(e => e.name), doc: document.getElementById('doc').textContent.slice(0,60), hranenieDisabled: f.elements.hranenie.disabled };

  // D. «Не получен», дата хранения пустая, submit через событие (как в приёмочном тесте)
  fillBase(); check(true); forceSubmit();
  r.D_notReceivedNoDate_force = { doc: out().doc, term: out().term };

  // E. Норма: получен вчера (28.12.2026)
  fillBase({ poluchil:'2026-12-28' }); check(false); clickSubmit();
  r.E_yesterday = { doc: out().doc, term: out().term };

  // F. Последний день срока: получен 15.12.2026 -> 10-й рабочий день = 29.12.2026 (сегодня)
  fillBase({ poluchil:'2026-12-15' }); clickSubmit();
  r.F_lastDay = { term: out().term };

  // G. Получен сегодня
  fillBase({ poluchil:'2026-12-29' }); clickSubmit();
  r.G_today = { term: out().term };

  // H. Дата получения в будущем
  fillBase({ poluchil:'2027-02-07' }); clickSubmit();
  r.H_future = { term: out().term };

  // I. Срок истёк
  fillBase({ poluchil:'2026-11-19' }); clickSubmit();
  r.I_expired = { term: out().term };

  // J. «Не получен» + дата хранения давно
  fillBase(); check(true); set('hranenie','2026-11-01'); clickSubmit();
  r.J_notReceived = { doc: out().doc, term: out().term };

  // K. Суммы
  const moneyTest = (v) => { fillBase({ summa:v }); clickSubmit(); const m = out().doc.match(/денежных средств в размере ([^\\n]*)/); return { input:v, rendered:m ? m[1].replace(/\\.$/,'') : null }; };
  r.K_money = [ moneyTest('58400,50'), moneyTest('58 400'), moneyTest('пятьдесят восемь тысяч'), moneyTest('0'), moneyTest('abc123'), moneyTest('1 000 000,5') ];

  // L. Судья заполнен / не заполнен
  fillBase({ poluchil:'2026-12-28', sudya:'Иванов И.И.' }); clickSubmit();
  r.L_withJudge = out().doc.split('\\n').slice(0,3);
  fillBase({ poluchil:'2026-12-28' }); clickSubmit();
  r.L_withoutJudge = out().doc.split('\\n').slice(0,4);

  // M. Отметка «не получен» снята -> поле возвращается
  fillBase(); check(true); const afterCheck = { p: f.elements.poluchil.disabled, h: f.elements.hranenie.disabled };
  check(false); r.M_toggle = { afterCheck, afterUncheck: { p: f.elements.poluchil.disabled, h: f.elements.hranenie.disabled } };

  r.printBlocks = [...document.querySelectorAll('header,footer,form,.cta,.privacy,.term-card,.badge-row,.branches,.steps-sec,.legal-sec,.check-sec,section#doc-sec,#doc-sec h2,.doc,.grid,.doc-out-only')].map(el => el.tagName + (el.id?'#'+el.id:'') + (el.className?'.'+String(el.className).split(' ')[0]:''));
  r.resources = performance.getEntriesByType('resource').map(x => x.name);
  return r;
})()`);

// измерение печати
await cdp.send('Emulation.setEmulatedMedia', { media: 'print' }, page.sessionId);
const printVisible = await page.evalJs(`(() => {
  const res = {};
  for (const s of ['header','footer','form#f','.cta','.privacy','.term-card','.badge-row','.branches','.steps-sec','.legal-sec','.check-sec','section#doc-sec','#doc-sec h2','.doc','#term','.doc-out-only']) {
    const el = document.querySelector(s);
    res[s] = el ? getComputedStyle(el).display : 'нет элемента';
  }
  return res;
})()`);
await cdp.send('Emulation.setEmulatedMedia', { media: '' }, page.sessionId);
await page.close();

// ---------- Часть 2: страница с подменённой датой (суббота 26.12.2026) ----------
const page2 = await cdp.newPage();
await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
  source: `(function(){ var R = Date; var FIXED = new R(2026, 11, 26, 12, 0, 0);
    function D(a,b,c,d,e,f,g){ if (!(this instanceof D)) return new R(FIXED).toString();
      if (arguments.length === 0) return new R(FIXED.getTime());
      if (arguments.length === 1) return new R(a);
      return new R(a,b,c,d,e,f,g); }
    D.now = function(){ return FIXED.getTime(); }; D.parse = R.parse; D.UTC = R.UTC; D.prototype = R.prototype; window.Date = D; })();`,
}, page2.sessionId);
await page2.navigate(FILE, 1200);
const part2 = await page2.evalJs(`(() => { ${HELPERS}
  const r = { todayStub: new Date().toDateString(), isWeekend: [0,6].includes(new Date().getDay()) };
  fillBase({ poluchil:'2026-12-15' }); clickSubmit(); r.sat_lastDay29 = out().term;
  fillBase({ poluchil:'2026-12-18' }); clickSubmit(); r.sat_poluchil18 = out().term;
  fillBase({ poluchil:'2026-12-28' }); clickSubmit(); r.sat_futureReceipt = out().term;
  return r;
})()`);
await page2.close();
cdp.close();

writeFileSync('ontology/audit/refetch2/probe2.json', JSON.stringify({ part1, printVisible, part2 }, null, 1) + '\n', 'utf8');
