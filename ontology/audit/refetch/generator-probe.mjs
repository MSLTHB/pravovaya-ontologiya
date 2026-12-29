// Аудиторский зонд генератора. Ничего в артефактах узла не меняет: открывает уже
// собранную страницу в браузере и проверяет поведение на пограничных данных.
//   node ontology/audit/refetch/generator-probe.mjs
import { pathToFileURL } from 'node:url';
import { writeFileSync } from 'node:fs';
import { launch, Cdp } from '../../../tools/recon/browser.mjs';

const FILE = 'build/sudebnyj-prikaz-otmena/index.html';
await launch({});
const cdp = await new Cdp().connect();
const page = await cdp.newPage();
await page.navigate(pathToFileURL(FILE).href, 1500);

const HELPERS = `
  const f = document.getElementById('f');
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  const set = (n, v) => { const el = f.elements[n]; setter.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); };
  const fill = (d) => { f.reset(); document.getElementById('doc').textContent = 'PLACEHOLDER'; document.getElementById('term').textContent = 'PLACEHOLDER'; for (const k in d) set(k, d[k]); };
  const out = () => ({ doc: document.getElementById('doc').textContent, term: document.getElementById('term').textContent });
  const clickSubmit = () => document.querySelector('#f button[type=submit]').click();
`;

const BASE = {
  sud: 'Судебный участок № 12 г. Твери, мировой судья Иванов И.И.',
  nomer: '2-1234/2026',
  data: '2026-12-01',
  poluchil: '2026-12-10',
  vzyskatel: 'ООО «Ромашка»',
  summa: '58400',
  fio: 'Иванов Иван Иванович',
  adres: '170000, г. Тверь, ул. Ленина, д. 1, кв. 2',
};

// Test A: пустая форма, нажатие кнопки (реальный путь пользователя, с валидацией)
const A = await page.evalJs(`(() => { ${HELPERS}
  fill({}); clickSubmit();
  const invalid = [...f.elements].filter((e) => e.willValidate && !e.checkValidity()).map((e) => e.name);
  return { invalid, ...out() };
})()`);

// Test B: нормальные данные
const B = await page.evalJs(`(() => { ${HELPERS}
  fill(${JSON.stringify(BASE)}); clickSubmit(); return out();
})()`);

// Test C: сумма с копейками
const C = await page.evalJs(`(() => { ${HELPERS}
  const d = ${JSON.stringify(BASE)}; d.summa = '58400,50'; fill(d); clickSubmit();
  const m = out().doc.match(/денежных средств в размере [^.]*\\./);
  return { line: m ? m[0] : null };
})()`);

// Test D: сумма словами
const D = await page.evalJs(`(() => { ${HELPERS}
  const d = ${JSON.stringify(BASE)}; d.summa = 'пятьдесят восемь тысяч'; fill(d); clickSubmit();
  const m = out().doc.match(/денежных средств в размере [^.]*\\./);
  return { line: m ? m[0] : null };
})()`);

// Test E: дата получения = сегодня минус 10 дней (последний день срока)
const E = await page.evalJs(`(() => { ${HELPERS}
  const t = new Date(); t.setDate(t.getDate() - 10);
  const iso = t.toISOString().slice(0, 10);
  const d = ${JSON.stringify(BASE)}; d.poluchil = iso; fill(d); clickSubmit();
  return { poluchil: iso, today: new Date().toISOString().slice(0, 10), ...out() };
})()`);

// Test F: дата получения в будущем
const F = await page.evalJs(`(() => { ${HELPERS}
  const t = new Date(); t.setDate(t.getDate() + 40);
  const iso = t.toISOString().slice(0, 10);
  const d = ${JSON.stringify(BASE)}; d.poluchil = iso; fill(d); clickSubmit();
  return { poluchil: iso, ...out() };
})()`);

// Test G: дата вынесения приказа позже даты получения
const G = await page.evalJs(`(() => { ${HELPERS}
  const d = ${JSON.stringify(BASE)}; d.data = '2027-06-01'; fill(d); clickSubmit();
  return { line: out().doc.split('\\n')[4] || null, term: out().term };
})()`);

// Test H: что именно уйдёт в печать/PDF (media print)
const H = await page.evalJs(`(() => { ${HELPERS}
  fill(${JSON.stringify(BASE)}); clickSubmit();
  return [...document.querySelectorAll('section, header, footer, form, .privacy, .cta, .doc, #term')]
    .map((el) => el.tagName + (el.id ? '#' + el.id : '') + (el.className ? '.' + String(el.className).split(' ')[0] : ''));
})()`);
const Hprint = await (async () => {
  await cdp.send('Emulation.setEmulatedMedia', { media: 'print' }, page.sessionId);
  const r = await page.evalJs(`(() => {
    const sel = ['header', 'section#doc-sec', 'form#f', '.privacy', '.cta', '#term', '.doc', 'footer', 'section:not(#doc-sec)'];
    const res = {};
    for (const s of sel) {
      const el = document.querySelector(s);
      res[s] = el ? getComputedStyle(el).display : 'нет элемента';
    }
    return res;
  })()`);
  await cdp.send('Emulation.setEmulatedMedia', { media: '' }, page.sessionId);
  return r;
})();

// Test I: клик «Печать / PDF» и состояние кнопки до/после генерации
const I = await page.evalJs(`(() => { ${HELPERS}
  fill({}); const beforeDisabled = document.getElementById('print').disabled;
  fill(${JSON.stringify(BASE)}); clickSubmit();
  return { beforeDisabled, afterDisabled: document.getElementById('print').disabled };
})()`);

await page.close();
cdp.close();

writeFileSync(
  'ontology/audit/refetch/generator-probe.json',
  JSON.stringify({ A_empty: A, B_normal: B, C_kopecks: C, D_words: D, E_last_day: E, F_future: F, G_order_after_receipt: G, H_print_blocks: Hprint, I_print_btn: I }, null, 1) + '\n',
  'utf8',
);
