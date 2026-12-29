// Ревизия 3: полнота разбора календаря — нет ли НЕРАБОЧИХ ячеек, которые парсер
// теряет из-за нечислового текста (например «20*» у предпраздничного дня).
import { readFileSync, writeFileSync } from 'node:fs';

const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
const out = [];
const parsed = JSON.parse(readFileSync('ontology/calendar/ru-nonworking.json', 'utf8'));
const parsedSet = new Set(parsed.dates);

for (const year of ['2026', '2027']) {
  const html = readFileSync(`ontology/sources/calendar-${year}-consultant.html`, 'utf8');
  const lostCells = [];
  const nonWorkingTexts = [];
  let datedCells = 0;
  for (const [mi, month] of MONTHS.entries()) {
    const table = html.split(/<table/i).find((t) => t.slice(0, 600).includes(month));
    if (!table) { out.push(`${year}-${month}: таблица не найдена`); continue; }
    for (const c of table.matchAll(/<td([^>]*)>([\s\S]*?)<\/td>/gi)) {
      const cls = (c[1].match(/class="([^"]*)"/) || [, ''])[1];
      const txt = c[2].replace(/<[^>]+>/g, '').trim();
      const num = Number(txt);
      if (!txt) continue;
      if (!isNaN(num)) {
        datedCells++;
        // ячейка распознана как число; если помечена нерабочей — должна быть в JSON
        if (/weekend|holiday/.test(cls)) {
          const iso = `${year}-${String(mi + 1).padStart(2, '0')}-${String(num).padStart(2, '0')}`;
          nonWorkingTexts.push(iso + (cls ? ' [' + cls + ']' : ''));
          if (!parsedSet.has(iso)) out.push(`ПРОПУЩЕНО В JSON: ${iso} [${cls}] (текст «${txt}»)`);
        }
      } else {
        lostCells.push(`${year}-${month}: «${txt}» [${cls}]`);
      }
    }
  }
  out.push(`${year}: ячеек с числовым текстом ${datedCells}, нерабочих среди них ${nonWorkingTexts.length}`);
  out.push(`${year}: ячеек, которые парсер отбрасывает из-за нечислового текста (${lostCells.length}): ${lostCells.join(', ') || 'нет'}`);
}

// обратная проверка: нет ли в JSON дат, которых нет в разметке как нерабочие
for (const iso of parsed.dates) {
  const [y, m, d] = iso.split('-');
  const html = readFileSync(`ontology/sources/calendar-${y}-consultant.html`, 'utf8');
  const table = html.split(/<table/i).find((t) => t.slice(0, 600).includes(MONTHS[Number(m) - 1]));
  const re = new RegExp('<td([^>]*)>\\s*(?:<[^>]+>)*\\s*' + Number(d) + '\\s*(?:<[^>]+>)*\\s*</td>');
  const cell = table?.match(re);
  if (!cell) { out.push(`В JSON есть ${iso}, но ячейка не найдена в разметке`); continue; }
  const cls = (cell[1].match(/class="([^"]*)"/) || [, ''])[1];
  if (!/weekend|holiday/.test(cls)) out.push(`В JSON есть ${iso}, но в разметке класс «${cls}» (не нерабочий)`);
}

writeFileSync('ontology/audit/refetch3/calendar-completeness.txt', out.join('\n') + '\n', 'utf8');
