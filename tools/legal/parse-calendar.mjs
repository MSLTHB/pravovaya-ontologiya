// Разбор официального производственного календаря (КонсультантПлюс) в список нерабочих дат.
// Нужен для корректного расчёта процессуального срока: нерабочие дни в срок не включаются.
//
//   node tools/legal/parse-calendar.mjs [2026 2027 ...]
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();
const years = process.argv.slice(2).length ? process.argv.slice(2) : ['2026', '2027'];
const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];

const out = { generated_at: new Date().toISOString(), sources: {}, years: {}, dates: [] };

for (const year of years) {
  const htmlPath = join(ROOT, `ontology/sources/calendar-${year}-consultant.html`);
  const mdPath = join(ROOT, `ontology/sources/calendar-${year}-consultant.md`);
  if (!existsSync(htmlPath)) {
    process.stdout.write(`${year}: нет файла ${htmlPath}\n`);
    continue;
  }
  const html = readFileSync(htmlPath, 'utf8');
  const md = existsSync(mdPath) ? readFileSync(mdPath, 'utf8') : '';
  const sha = (md.match(/text_sha256:\s*([0-9a-f]+)/) ?? [])[1] ?? '';
  const url = (md.match(/url:\s*(\S+)/) ?? [])[1] ?? '';

  const months = {};
  let holidayCount = 0;
  let weekendCount = 0;

  // Таблицы идут по месяцам: в <th> месяца лежит его название.
  for (const table of html.split(/<table/i).slice(1)) {
    const head = table.slice(0, 600);
    const monthName = MONTHS.find((m) => head.includes(m));
    if (!monthName) continue;
    const monthIndex = MONTHS.indexOf(monthName) + 1;
    const nonWorking = [];

    for (const row of table.split(/<tr/i).slice(1)) {
      const cells = [...row.matchAll(/<td([^>]*)>([\s\S]*?)<\/td>/gi)];
      // столбцы: 0=пн … 6=вс
      cells.forEach((cell, col) => {
        const cls = (cell[1].match(/class="([^"]*)"/) ?? [, ''])[1];
        const dayText = cell[2].replace(/<[^>]+>/g, '').trim();
        const day = Number(dayText);
        if (!day) return;
        const weekday = col; // 0 Пн … 6 Вс
        if (/weekend|holiday/.test(cls)) {
          if (/holiday/.test(cls)) holidayCount++; else if (weekday >= 5) weekendCount++;
          nonWorking.push(day);
        }
      });
    }
    months[monthName] = nonWorking.sort((a, b) => a - b);
  }

  const dates = [];
  for (const [monthName, days] of Object.entries(months)) {
    const m = String(MONTHS.indexOf(monthName) + 1).padStart(2, '0');
    for (const d of days) dates.push(`${year}-${m}-${String(d).padStart(2, '0')}`);
  }

  out.sources[year] = { url, text_sha256: sha, months_parsed: Object.keys(months).length };
  out.years[year] = months;
  out.dates.push(...dates.sort());
  process.stdout.write(`${year}: месяцев разобрано ${Object.keys(months).length}, нерабочих дат ${dates.length} (праздничных ячеек ${holidayCount}, выходных ${weekendCount})\n`);
}

mkdirSync(join(ROOT, 'ontology/calendar'), { recursive: true });
const outPath = join(ROOT, 'ontology/calendar/ru-nonworking.json');
writeFileSync(outPath, JSON.stringify(out, null, 1), 'utf8');
process.stdout.write(`всего дат: ${out.dates.length} → ${outPath}\n`);
