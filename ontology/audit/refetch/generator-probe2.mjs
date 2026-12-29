// Второй зонд: поведение после сброса полей (можно ли напечатать устаревший документ).
import { pathToFileURL } from 'node:url';
import { writeFileSync } from 'node:fs';
import { launch, Cdp } from '../../../tools/recon/browser.mjs';

await launch({});
const cdp = await new Cdp().connect();
const page = await cdp.newPage();
await page.navigate(pathToFileURL('build/sudebnyj-prikaz-otmena/index.html').href, 1500);

const r = await page.evalJs(`(() => {
  const f = document.getElementById('f');
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  const set = (n, v) => { const el = f.elements[n]; setter.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); };
  const data = { sud: 'Судебный участок № 12 г. Твери', nomer: '2-1/2026', data: '2026-12-01', poluchil: '2026-12-10', vzyskatel: 'ООО «Р»', summa: '1000', fio: 'Петров П.П.', adres: 'адрес' };
  const initialDisabled = document.getElementById('print').disabled;
  for (const k in data) set(k, data[k]);
  document.querySelector('#f button[type=submit]').click();
  const afterBuild = { docHasName: document.getElementById('doc').textContent.includes('Петров'), term: document.getElementById('term').textContent, enabled: !document.getElementById('print').disabled };
  f.reset();
  return { initialDisabled, afterBuild, afterReset: { docHasName: document.getElementById('doc').textContent.includes('Петров'), term: document.getElementById('term').textContent, enabled: !document.getElementById('print').disabled } };
})()`);

await page.close();
cdp.close();
writeFileSync('ontology/audit/refetch/generator-probe2.json', JSON.stringify(r, null, 1) + '\n', 'utf8');
