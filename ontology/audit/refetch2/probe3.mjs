// Ревизия 2, зонд №3: деньги (в прошлом зонде прогон сорвался на моей же ошибке —
// не была заполнена дата получения, и валидация блокировала отправку) и выходной день
// (в прошлом зонде подмена Date была написана с ошибкой и давала Invalid Date).
import { pathToFileURL } from 'node:url';
import { writeFileSync } from 'node:fs';
import { launch, Cdp } from '../../../tools/recon/browser.mjs';

const FILE = pathToFileURL('build/sudebnyj-prikaz-otmena/index.html').href;
const HELPERS = `
  const f = document.getElementById('f');
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  const set = (n, v) => { const el = f.elements[n]; setter.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); };
  const check = (on) => { const el = f.elements.ne_poluchen; el.checked = on; el.dispatchEvent(new Event('change', { bubbles: true })); };
  const reset = () => { f.reset(); check(false); document.getElementById('doc').textContent='ПУСТО'; document.getElementById('term').textContent='ПУСТО'; };
  const clickSubmit = () => document.querySelector('#f button[type=submit]').click();
  const forceSubmit = () => f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  const doc = () => document.getElementById('doc').textContent;
  const term = () => document.getElementById('term').textContent;
  const BASE = { uchastok:'№ 12 г. Твери', nomer:'2-1234/2026', data:'2026-12-01', poluchil:'2026-12-28', vzyskatel:'ООО «Ромашка»', fio:'Иванов Иван Иванович', adres:'170000, г. Тверь, ул. Ленина, д. 1, кв. 2' };
  const fillBase = (extra) => { reset(); const d = Object.assign({}, BASE, extra||{}); for (const k in d) if (f.elements[k] && k!=='ne_poluchen') set(k, d[k]); };
  const amount = () => { const m = doc().match(/размере ([\\s\\S]{0,40}?)руб/); return m ? m[1].trim() + ' руб' : (m === null ? 'НЕ НАЙДЕНО (документ: ' + doc().slice(0,20) + ')' : null); };
`;

await launch({});
const cdp = await new Cdp().connect();
const page = await cdp.newPage();
await page.navigate(FILE, 1500);

const money = await page.evalJs(`(() => { ${HELPERS}
  const cases = ['58400,50','58 400','58400.5','пятьдесят восемь тысяч','0','abc123','1 000 000,5','58 400 руб.','10 000 000'];
  const rows = [];
  for (const v of cases) {
    fillBase({ summa: v });
    const invalid = [...f.elements].filter(e => e.willValidate && !e.checkValidity()).map(e => e.name);
    clickSubmit();
    rows.push({ input: v, invalid, response: amount() });
  }
  fillBase({ summa: '' });
  const invalidEmpty = [...f.elements].filter(e => e.willValidate && !e.checkValidity()).map(e => e.name);
  clickSubmit();
  const blockedEmpty = doc().slice(0, 10);
  forceSubmit();
  rows.push({ input: '(пусто, submit через событие)', invalid: invalidEmpty, blockedByClick: blockedEmpty, response: amount() });
  return rows;
})()`);

// выходной день: суббота 26.12.2026, Date подменён корректно
const page2 = await cdp.newPage();
await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
  source: `(function(){ var R = Date; var FIXED = new R(2026, 11, 26, 12, 0, 0);
    function D(){ if (!(this instanceof D)) return new R(FIXED).toString();
      var a = [].slice.call(arguments);
      if (a.length === 0) return new R(FIXED.getTime());
      return new (Function.prototype.bind.apply(R, [null].concat(a)))(); }
    D.now = function(){ return FIXED.getTime(); }; D.parse = R.parse; D.UTC = R.UTC; D.prototype = R.prototype; window.Date = D; })();`,
}, page2.sessionId);
await page2.navigate(FILE, 1200);
const weekend = await page2.evalJs(`(() => { ${HELPERS}
  const r = { today: new Date().toDateString(), day: new Date().getDay() };
  const short = (s) => (s.match(/данным: [^.]*\\.[^.]*\\.[^.]*\\./) || [''])[0] + ' | ' + (s.match(/сегодня: [^.]*\\.|сегодня последний день|Срок истёк/) || [''])[0];
  fillBase({ poluchil:'2026-12-15' }); clickSubmit(); r.sat_lastDayToday = short(term());
  fillBase({ poluchil:'2026-12-25' }); clickSubmit(); r.sat_poluchilFri25 = short(term());
  fillBase({ poluchil:'2026-12-26' }); clickSubmit(); r.sat_poluchilSat26 = short(term());
  fillBase({ poluchil:'2026-12-28' }); clickSubmit(); r.sat_futureMon28 = short(term());
  fillBase({ poluchil:'2026-12-24' }); clickSubmit(); r.sat_poluchilThu24 = short(term());
  return r;
})()`);
await page2.close();
cdp.close();

writeFileSync('ontology/audit/refetch2/probe3.json', JSON.stringify({ money, weekend }, null, 1) + '\n', 'utf8');
