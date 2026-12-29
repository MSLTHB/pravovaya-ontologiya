// Ревизия 2, зонд №4: выходной день — сырой вывод блока срока и перехват исключений.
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
  const mark = () => { const t = document.getElementById('term').textContent; return t === 'ПУСТО' ? 'ПУСТО (обработчик не отработал)' : t; };
  const BASE = { uchastok:'№ 12 г. Твери', nomer:'2-1234/2026', data:'2026-12-01', vzyskatel:'ООО «Ромашка»', summa:'1000', fio:'Иванов Иван Иванович', adres:'адрес' };
  const fill = (extra) => { reset(); const d = Object.assign({}, BASE, extra||{}); for (const k in d) if (f.elements[k]) set(k, d[k]); };
`;

await launch({});
const cdp = await new Cdp().connect();

async function runOn(stubSource, label, dates) {
  const page = await cdp.newPage();
  if (stubSource) await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: stubSource }, page.sessionId);
  await page.navigate(FILE, 1200);
  const res = await page.evalJs(`(() => { try { ${HELPERS}
    const r = { label: ${JSON.stringify(label)}, today: new Date().toDateString(), weekday: new Date().getDay(), cases: [] };
    for (const d of ${JSON.stringify(dates)}) {
      try { fill({ poluchil: d }); clickSubmit(); r.cases.push({ poluchil: d, term: mark(), docHasDate: document.getElementById('doc').textContent.includes(d.split('-').reverse().join('.')) }); }
      catch (e) { r.cases.push({ poluchil: d, error: String(e) }); }
    }
    return r;
  } catch (e) { return { label: ${JSON.stringify(label)}, fatal: String(e), stack: e && e.stack ? e.stack.slice(0,300) : '' }; } })()`);
  await page.close();
  return res;
}

const stub = `(function(){ var R = Date; var FIXED = new R(2026, 11, 26, 12, 0, 0);
  function D(){ if (!(this instanceof D)) return new R(FIXED).toString();
    var a = [].slice.call(arguments);
    if (a.length === 0) return new R(FIXED.getTime());
    return new (Function.prototype.bind.apply(R, [null].concat(a)))(); }
  D.now = function(){ return FIXED.getTime(); }; D.parse = R.parse; D.UTC = R.UTC; D.prototype = R.prototype; window.Date = D; })();`;

const real = await runOn(null, 'реальная дата (29.12.2026, вторник)', ['2026-12-15', '2026-12-28', '2026-11-19']);
const sat = await runOn(stub, 'подмена: суббота 26.12.2026', ['2026-12-15', '2026-12-25', '2026-12-24', '2026-12-28', '2026-12-29']);
cdp.close();

writeFileSync('ontology/audit/refetch2/probe4.json', JSON.stringify({ real, sat }, null, 1) + '\n', 'utf8');
