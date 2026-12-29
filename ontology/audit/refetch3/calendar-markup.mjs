// Ревизия 3: проверка разметки производственного календаря — как помечены
// «рабочая суббота» (перенос) и нерабочие дни. Артефакты не изменяются.
import { readFileSync, writeFileSync } from 'node:fs';

const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
const out = [];
const cache = {};
for (const y of ['2026', '2027']) cache[y] = readFileSync(`ontology/sources/calendar-${y}-consultant.html`, 'utf8');

function tableFor(year, month) {
  return cache[year].split(/<table/i).find((t) => t.slice(0, 600).includes(month));
}

const probes = [
  [2027, 'Февраль', 20, 'рабочая суббота (перенос с 20.02 на 22.02)'],
  [2027, 'Февраль', 22, 'нерабочий понедельник (перенос)'],
  [2026, 'Декабрь', 31, 'нерабочий четверг (перенос с 4 января)'],
  [2027, 'Январь', 11, 'первый рабочий день 2027'],
  [2026, 'Декабрь', 30, 'рабочая среда'],
];
for (const [year, month, day, note] of probes) {
  const table = tableFor(year, month);
  if (!table) { out.push(`${year}-${month}-${day}: таблица не найдена`); continue; }
  const re = new RegExp('<td([^>]*)>\\s*(?:<[^>]+>)*\\s*' + day + '\\s*(?:<[^>]+>)*\\s*</td>');
  const m = table.match(re);
  out.push(`${year}-${month}-${day} (${note}): ${m ? m[0].replace(/\s+/g, ' ') : 'ячейка не найдена'}`);
}

// сколько ячеек с классом weekend/holiday и сколько всего ячеек с числами
for (const y of ['2026', '2027']) {
  let nonwork = 0, numbered = 0;
  for (const month of MONTHS) {
    const table = tableFor(y, month);
    if (!table) continue;
    for (const c of table.matchAll(/<td([^>]*)>([\s\S]*?)<\/td>/gi)) {
      const cls = (c[1].match(/class="([^"]*)"/) || [, ''])[1];
      const txt = c[2].replace(/<[^>]+>/g, '').trim();
      if (!txt || isNaN(Number(txt))) continue;
      numbered++;
      if (/weekend|holiday/.test(cls)) nonwork++;
    }
  }
  out.push(`${y}: ячеек с числами ${numbered}, из них помечено нерабочими ${nonwork}`);
}

// все классы, встречающиеся в ячейках с числами
const classes = new Map();
for (const y of ['2026', '2027']) for (const month of MONTHS) {
  const table = tableFor(y, month);
  if (!table) continue;
  for (const c of table.matchAll(/<td([^>]*)>([\s\S]*?)<\/td>/gi)) {
    const cls = (c[1].match(/class="([^"]*)"/) || [, ''])[1];
    const txt = c[2].replace(/<[^>]+>/g, '').trim();
    if (!txt || isNaN(Number(txt))) continue;
    classes.set(cls || '(без класса)', (classes.get(cls || '(без класса)') || 0) + 1);
  }
}
out.push('классы ячеек с числами: ' + [...classes.entries()].map(([k, v]) => `"${k}"×${v}`).join(', '));

writeFileSync('ontology/audit/refetch3/calendar-markup.txt', out.join('\n') + '\n', 'utf8');
