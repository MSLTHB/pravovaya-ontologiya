// Сборка статической страницы узла из данных онтологии.
//   node tools/build/build-node.mjs [ontology/nodes/<id>.yaml ...]
// Срок считается по рабочим дням (ч. 3 ст. 107 ГПК РФ) с учётом официального производственного
// календаря из ontology/calendar/ru-nonworking.json.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { loadYaml } from './yaml.mjs';

const ROOT = process.cwd();
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function templateBody(markdown) {
  const parts = markdown.split(/^---$/m);
  return (parts.length >= 3 ? parts.slice(2).join('---') : markdown).trim();
}

function fieldLabel(def) {
  const hint = def.hint ? `<small>${esc(def.hint)}</small>` : '';
  const req = def.required === false ? '' : ' required';
  let input;
  if (def.type === 'checkbox') {
    input = `<input name="${def.id}" type="checkbox" style="width:auto;justify-self:start">`;
    return `      <label class="check">${input}<span>${esc(def.label)}</span>${hint}</label>`;
  }
  if (def.type === 'date') input = `<input name="${def.id}" type="date"${req}>`;
  else if (def.type === 'money') input = `<input name="${def.id}" type="text" inputmode="decimal" placeholder="${esc(def.placeholder ?? '')}"${req}>`;
  else if (def.type === 'textarea') input = `<textarea name="${def.id}" rows="3" placeholder="${esc(def.placeholder ?? '')}"${req}></textarea>`;
  else input = `<input name="${def.id}" type="text" placeholder="${esc(def.placeholder ?? '')}"${req}>`;
  return `      <label>${esc(def.label)}${hint}${input}</label>`;
}

function legalHeading(item) {
  const isPlenum = /Пленума/i.test(item.act);
  const unit = isPlenum ? 'п.' : 'ст.';
  const part = item.part ? ` ч. ${esc(item.part)}` : '';
  const noParts = !isPlenum && !item.part && /ГПК|Кодекс/i.test(item.act) ? ' <span class="muted">(статья не делится на части)</span>' : '';
  const act = isPlenum ? 'ППВС РФ от 27.12.2016 № 62' : esc(item.act);
  return `${act}, ${unit} ${esc(item.article)}${part}${noParts}`;
}

function renderLegal(node) {
  return (node.legal_basis ?? [])
    .map((l) => {
      const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };
      const link = (url, label) => (url ? `<a href="${esc(url)}" rel="nofollow noopener" target="_blank">${esc(label)}</a>` : '');
      const sources = [
        link(l.source_url, host(l.source_url)),
        l.cross_check_url ? `сверено также: ${link(l.cross_check_url, host(l.cross_check_url))}` : '',
        l.official_url ? `карточка документа: ${link(l.official_url, host(l.official_url))}` : '',
      ].filter(Boolean).join(' · ');
      return `      <div class="card">
        <h4>${legalHeading(l)}</h4>
        ${l.edition ? `<div class="muted">${esc(l.edition)}</div>` : ''}
        <blockquote>${esc(l.quote)}</blockquote>
        <div class="muted">Что это значит: ${esc(l.claim ?? '')}</div>
        <div class="src">${sources} · сверено ${esc(l.checked_at)}</div>
      </div>`;
    })
    .join('\n');
}

function renderProcedural(node) {
  const list = node.procedural_sources ?? [];
  if (!list.length) return '';
  const items = list
    .map((p) => `      <div class="card"><div>${esc(p.claim)}</div>
        <div class="src"><a href="${esc(p.url)}" rel="nofollow noopener" target="_blank">${esc(new URL(p.url).hostname)}</a> · сверено ${esc(p.checked_at)}</div></div>`)
    .join('\n');
  return `  <h3>Официальные разъяснения порядка подачи</h3>\n${items}`;
}

function build(node, templateText, calendar) {
  const doc = node.documents[0];
  const body = templateBody(templateText);
  const deadline = node.deadlines[0];
  const days = Number((deadline.term.match(/(\d+)/) ?? [])[1] ?? 10);
  // От какого поля считается срок: у узла может быть свой «старт» (например, дата прекращения
  // обстоятельств при восстановлении срока). Если не задан — работает логика «получен / не получен».
  const startField = deadline.start_field ?? '';
  // Как считать дни: рабочими (по умолчанию, ч. 3 ст. 107 ГПК РФ) или календарными.
  // Для сроков, где закон не связывает течение с рабочими днями, безопаснее календарный расчёт.
  const countMode = deadline.count === 'calendar' ? 'calendar' : 'working';
  // Ходатайство о восстановлении живёт в шаблоне только там, где это предусмотрено.
  const hasPropuskBlock = body.includes('{{propusk_block}}');
  const hasNePoluchen = (node.field_defs ?? []).some((f) => f.id === 'ne_poluchen');
  const audited = node.audit?.status === 'approved';
  const optional = (node.field_defs ?? []).filter((f) => f.required === false).map((f) => f.id);
  const coveredYears = (node.calendar?.years ?? []).map(String);
  const calDates = (calendar?.dates ?? []).filter((d) => coveredYears.some((y) => d.startsWith(y)));

  const steps = node.steps
    .map((s) => `      <li><b>${esc(s.action)}</b>${s.how ? `<div class="muted">${esc(s.how)}</div>` : ''}</li>`)
    .join('\n');
  const checklist = (node.input_checklist ?? []).map((c) => `      <li>${esc(c)}</li>`).join('\n');
  const branches = (node.branches ?? [])
    .map((b) => `      <li><b>${esc(b.when)}</b> → узел <code>${esc(b.to)}</code>${b.basis ? ` <span class="muted">(${esc(b.basis)})</span>` : ' <span class="muted">— правовое основание уточняется</span>'}</li>`)
    .join('\n');
  const fields = (node.field_defs ?? []).map(fieldLabel).join('\n');

  return `<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${audited ? '' : '<!-- узел не прошёл независимый аудит: закрыт от индексации, чтобы недостоверное не попадало в поиск -->\n<meta name="robots" content="noindex, nofollow">\n'}<title>${esc(node.title)} — порядок действий, срок и готовый документ</title>
<meta name="description" content="${esc(node.situation)} Пошаговый порядок, расчёт срока по закону и готовый документ. Бесплатно, без регистрации, данные не покидают ваш браузер.">
<style>
  :root{--bg:#f4f6f8;--panel:#fff;--ink:#12181f;--muted:#5b6673;--line:#dbe1e8;--accent:#1a4f9c;--accent-soft:#e8eef8;--ok:#1c7a4b;--ok-soft:#e6f4ec;--warn:#8a5a00;--warn-soft:#fdf3e0;--stop:#a3231f;--stop-soft:#fbeceb}
  @media (prefers-color-scheme:dark){:root{--bg:#0f1419;--panel:#161d25;--ink:#e8edf2;--muted:#9aa7b4;--line:#2a3542;--accent:#6aa2ee;--accent-soft:#1b2836;--ok:#5fd79b;--ok-soft:#12291f;--warn:#e2b464;--warn-soft:#2a2314;--stop:#f08a85;--stop-soft:#2b1a1a}}
  *{box-sizing:border-box}
  body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif}
  .wrap{max-width:1020px;margin:0 auto;padding:0 20px 70px}
  header{padding:44px 0 22px;border-bottom:1px solid var(--line)}
  h1{font-size:clamp(26px,3.6vw,38px);line-height:1.15;margin:10px 0 8px;letter-spacing:-.02em}
  h2{font-size:22px;margin:0 0 10px}
  h3{font-size:17px;margin:22px 0 8px}
  section{padding:30px 0;border-bottom:1px solid var(--line)}
  .kicker{font-size:12.5px;letter-spacing:.14em;text-transform:uppercase;color:var(--accent);font-weight:700}
  .lead{font-size:18px;color:var(--muted);max-width:70ch}
  .muted{color:var(--muted);font-size:14px}
  .card{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:16px;margin-bottom:12px}
  .card h4{margin:0 0 6px;font-size:16px}
  blockquote{margin:10px 0;padding:10px 14px;border-left:3px solid var(--accent);background:var(--accent-soft);border-radius:0 8px 8px 0;font-size:15px}
  .src{font-size:13px;color:var(--muted);margin-top:8px}
  ol,ul{padding-left:22px}
  li{margin:8px 0}
  .badge{display:inline-block;font-size:12px;font-weight:700;padding:4px 10px;border-radius:999px;margin-right:6px}
  .badge.warn{background:var(--warn-soft);color:var(--warn)}
  .badge.ok{background:var(--ok-soft);color:var(--ok)}
  .grid{display:grid;gap:16px}
  @media(min-width:820px){.g2{grid-template-columns:minmax(300px,1fr) minmax(320px,1.1fr)}}
  form{display:grid;gap:12px}
  label{display:grid;gap:5px;font-size:14px;font-weight:600}
  label.check{grid-template-columns:auto 1fr;align-items:center;gap:8px}
  label.check small{grid-column:2}
  label small{font-weight:400;color:var(--muted);font-size:12.5px}
  input,textarea{padding:10px 12px;border:1px solid var(--line);border-radius:8px;background:var(--panel);color:var(--ink);font:15px inherit;width:100%}
  button{padding:11px 18px;border:0;border-radius:8px;background:var(--accent);color:#fff;font-weight:700;font-size:15px;cursor:pointer}
  button.ghost{background:transparent;color:var(--accent);border:1px solid var(--accent)}
  button:disabled{opacity:.5;cursor:default}
  .doc{background:#fff;color:#111;border:1px solid var(--line);border-radius:10px;padding:26px;font-family:"Times New Roman",Times,serif;font-size:15px;line-height:1.5;white-space:pre-wrap}
  .privacy{background:var(--ok-soft);color:var(--ok);border-radius:8px;padding:10px 14px;font-size:14px;font-weight:600}
  .cta{border:1px dashed var(--line);border-radius:10px;padding:14px;background:var(--panel)}
  .cta .label{font-size:12px;font-weight:700;color:var(--muted);letter-spacing:.08em;text-transform:uppercase}
  footer{padding:26px 0;color:var(--muted);font-size:13.5px}
  @media print{
    header,footer,form,.cta,.privacy,.term-card,.badge-row,.branches,.steps-sec,.legal-sec,.check-sec,#doc-sec > h2{display:none!important}
    body{background:#fff;color:#000}
    section{border:0;padding:0}
    #doc-sec{padding:0}
    .grid{display:block}
    .doc{border:0;padding:0;font-size:12.5pt;line-height:1.45}
  }
</style>
</head>
<body>
<div class="wrap">
<header>
  <div class="kicker">${esc(node.category)}</div>
  <h1>${esc(node.title)}</h1>
  <p class="lead">${esc(node.situation)}</p>
  <p class="badge-row">
    <span class="badge ${audited ? 'ok' : 'warn'}">${audited ? 'аудит пройден' : 'ревизия 3 · ждёт повторного аудита'}</span>
    <span class="badge ${node.status === 'verified' ? 'ok' : 'warn'}">правовая основа сверена ${esc(node.legal_basis[0]?.checked_at ?? '')}</span>
  </p>
</header>

<section class="check-sec">
  <h2>Что понадобится</h2>
  <ul>
${checklist}
  </ul>
</section>

<section class="legal-sec">
  <h2>Правовое основание</h2>
  <p class="muted">Каждое утверждение — дословная цитата с указанием источника и даты сверки. Мы не пересказываем закон по памяти.</p>
${renderLegal(node)}
${renderProcedural(node)}
</section>

<section class="steps-sec">
  <h2>Порядок действий</h2>
  <ol>
${steps}
  </ol>
  <div class="card">
    <h4>Срок: ${esc(deadline.term)}</h4>
    <div>Начало отсчёта: ${esc(deadline.from)}</div>
    <div class="muted" style="margin-top:6px">Если срок пропущен: ${esc(deadline.miss_consequence)}</div>
    <div class="muted" style="margin-top:6px">Срок считается по производственному календарю (нерабочие дни не включаются).</div>
  </div>
</section>

<section class="branches">
  <h2>Если ситуация не подходит</h2>
  <ul>
${branches}
  </ul>
</section>

<section id="doc-sec">
  <h2>${esc(doc.title)}</h2>
  <div class="privacy">Документ формируется прямо в браузере: ни одна буква не отправляется на сервер, платформа физически не получает ваши данные.</div>
  <div class="grid g2" style="margin-top:16px">
    <form id="f" autocomplete="off">
${fields}
      <div style="display:flex;gap:10px;flex-wrap:wrap">
        <button type="submit">Сформировать документ</button>
        <button type="button" class="ghost" id="print" disabled>Печать / PDF</button>
      </div>
    </form>
    <div>
      <div class="doc" id="doc">Заполните поля — документ появится здесь.</div>
      <div class="card term-card" style="margin-top:12px"><h4>Срок по вашим данным</h4><div id="term" class="muted">Укажите дату получения приказа (или отметьте, что он не получен).</div></div>
      <div class="cta" style="margin-top:12px">
        <div class="label">Реклама · здесь будет партнёрская ссылка</div>
        <div class="muted" style="margin-top:6px">${esc(node.cpa_trigger?.offer ?? '')}. Показывается только после готового документа и только как предложение проверить сложный случай.</div>
      </div>
    </div>
  </div>
</section>

<footer>
  Это не юридическая услуга и не юридическая консультация: сервис автоматизирует оформление документа
  по открытому закону и утверждённому шаблону и не отвечает за исход дела.
  <br>Шаблон: <code>${esc(doc.template)}</code> · узел: <code>${esc(node.id)}</code> · производственный календарь: ${coveredYears.join(', ')} · собран ${new Date().toISOString().slice(0, 10)}
</footer>
</div>
<script>
(function(){
  var TEMPLATE = ${JSON.stringify(body)};
  var DAYS = ${days};
  var START_FIELD = ${JSON.stringify(startField)};
  var COUNT_MODE = ${JSON.stringify(countMode)};
  var HAS_PROPUSK = ${hasPropuskBlock ? 'true' : 'false'};
  var HAS_NE_POLUCHEN = ${hasNePoluchen ? 'true' : 'false'};
  var CAL_DATES = ${JSON.stringify(calDates)};
  var CAL_YEARS = ${JSON.stringify(coveredYears)};
  var HOLIDAYS = new Set(CAL_DATES);
  var OPTIONAL = new Set(${JSON.stringify(optional)});
  var form = document.getElementById('f');
  var doc = document.getElementById('doc');
  var printBtn = document.getElementById('print');
  var termBox = document.getElementById('term');
  var built = false;

  function fmt(v){ if(!v) return ''; var p = String(v).split('-'); return p.length === 3 ? p[2]+'.'+p[1]+'.'+p[0] : v; }
  function money(v){
    var raw = String(v === undefined || v === null ? '' : v).trim();
    if (!raw) return '';
    // Форматируем только числа: буквы и слова не превращаем в «0 руб».
    if (!/^[\\d\\s\\u00a0\\u202f.,]+$/.test(raw)) return '';
    var compact = raw.replace(/[\\s\\u00a0\\u202f]/g, '').replace(',', '.');
    var kop = /[.,]\\d{1,2}$/.test(raw.replace(/[\\s\\u00a0\\u202f]/g, ''));
    var n = Number(compact);
    if (!isFinite(n)) return '';
    return n.toLocaleString('ru-RU',{minimumFractionDigits:kop?2:0,maximumFractionDigits:2}) + ' руб';
  }
  function ymd(d){ var m=d.getMonth()+1, day=d.getDate(); return d.getFullYear()+'-'+(m<10?'0':'')+m+'-'+(day<10?'0':'')+day; }
  function isWorkday(d){ var w=d.getDay(); if(w===0||w===6) return false; return !HOLIDAYS.has(ymd(d)); }
  function yearCovered(d){ return CAL_YEARS.indexOf(String(d.getFullYear())) >= 0; }
  function calendarUsable(d){ return CAL_DATES.length > 0 && yearCovered(d); }
  function addDays(start,n){ var d=new Date(start.getFullYear(),start.getMonth(),start.getDate()); d.setDate(d.getDate()+n); return d; }
  function addWorkdays(start,n){ var d=new Date(start.getFullYear(),start.getMonth(),start.getDate()); var c=0; while(c<n){ d.setDate(d.getDate()+1); if(isWorkday(d)) c++; } return d; }
  function countWorkdays(from,last,skip){ var c=0,d=new Date(from.getFullYear(),from.getMonth(),from.getDate());
    while(d<=last){ if(!(skip && ymd(d)===ymd(skip)) && isWorkday(d)) c++; d.setDate(d.getDate()+1); } return c; }
  function deadlineFor(start){ return COUNT_MODE === 'calendar' ? addDays(start, DAYS) : addWorkdays(start, DAYS); }
  function remainingFor(start,last,today){
    if (COUNT_MODE === 'calendar'){
      var c=0,d=new Date((today>start?today:start).getFullYear(),(today>start?today:start).getMonth(),(today>start?today:start).getDate());
      while(d<=last){ if(ymd(d)!==ymd(start)) c++; d.setDate(d.getDate()+1); }
      return c;
    }
    return countWorkdays(today > start ? today : start, last, start);
  }

  function receiptLine(data){
    if (HAS_NE_POLUCHEN && data.ne_poluchen){
      var h = fmt(data.hranenie) || '___';
      return 'Копия судебного приказа мной не получена. Согласно пункту 32 Постановления Пленума Верховного Суда РФ\\n' +
             'от 27.12.2016 № 62 начало течения десятидневного срока исчисляется со дня истечения срока хранения\\n' +
             'судебной почтовой корреспонденции; по данным отслеживания этот срок истёк ' + h + '.';
    }
    if (data.poluchil) return 'Копия судебного приказа получена мной ' + fmt(data.poluchil) + '.';
    return 'Копия судебного приказа мной не получена. Обстоятельства получения копии приказа подлежат проверке судом.';
  }

  function termInfo(data){
    var startStr = START_FIELD ? data[START_FIELD] : (HAS_NE_POLUCHEN && data.ne_poluchen ? data.hranenie : data.poluchil);
    if (!startStr) return null;
    var start = new Date(startStr + 'T00:00:00');
    if (isNaN(start.getTime())) return { invalid: true };
    var last = deadlineFor(start);
    var now = new Date();
    var today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return {
      start: start, last: last, today: today,
      future: start > today,
      expired: today > last,
      covered: calendarUsable(start) && calendarUsable(last),
      remaining: (today > last) ? 0 : remainingFor(start, last, today),
    };
  }

  function propuskBlock(info, data){
    if (!info || !info.expired) return '';
    var prichina = data.prichina && String(data.prichina).trim() ? String(data.prichina).trim() : '___';
    var prilozh = data.prilozheniya && String(data.prilozheniya).trim() ? String(data.prilozheniya).trim() : '___';
    return 'Одновременно прошу восстановить срок представления возражений. Обстоятельства, препятствовавшие\\n' +
      'подаче возражений в установленный срок: ' + prichina + '. Указанные обстоятельства существовали в период\\n' +
      'установленного срока, а возражения направляются не позднее десяти дней с момента их прекращения\\n' +
      '(пункт 33 Постановления Пленума Верховного Суда РФ от 27.12.2016 № 62).\\n\\n' +
      'В подтверждение прилагаю: ' + prilozh + '.';
  }

  function fill(data){
    var info = termInfo(data);
    var out = TEMPLATE.replace(/\\{\\{(\\w+)\\}\\}/g, function(_, key){
      if (key === 'poluchil_line') return receiptLine(data);
      if (key === 'propusk_block') return propuskBlock(info, data);
      var v = data[key];
      if (key === 'summa') return money(v) || (OPTIONAL.has(key) ? '' : '___');
      if (key === 'data') return fmt(v) || '___';
      if (!v || !String(v).trim()) return OPTIONAL.has(key) ? '' : '___';
      return String(v);
    });
    return out.replace(/[ \\t]+\\n/g,'\\n').replace(/\\n{3,}/g,'\\n\\n').trim();
  }

  function showTerm(info){
    if (!info) return;
    if (info.invalid){ termBox.textContent = 'Дата указана неверно — проверьте ввод.'; return; }
    if (info.future){ termBox.innerHTML = '<span style="color:var(--warn)">Указанная дата в будущем — проверьте ввод.</span>'; return; }
    var human = info.last.toLocaleDateString('ru-RU');
    var head;
    if (info.expired){
      head = 'Последний день подачи по вашим данным: <b>' + human + '</b>. ' +
        '<span style="color:var(--stop)">Срок истёк. ' +
        (HAS_PROPUSK
          ? 'Документ дополняется ходатайством о восстановлении срока: без причины и приложений возражения вернут (ч. 2 ст. 129 ГПК РФ, п. 33–34 ППВС № 62).'
          : 'Проверьте, что причина пропуска и подтверждающие документы указаны (п. 33–34 ППВС № 62).') + '</span>';
    } else {
      head = 'Последний день подачи по вашим данным: <b>' + human + '</b>. ' +
        '<span style="color:var(--ok)">' + (COUNT_MODE === 'calendar' ? 'Календарных дней в запасе: ' : 'Рабочих дней в запасе: ') + info.remaining + '</span>' +
        (info.remaining === 1 ? ' — сегодня последний день.' : '.');
    }
    if (!info.covered){
      // Календарь непригоден (пуст или не покрывает период): помечаем сам расчёт, а не только вердикт,
      // иначе дата выводится уверенно, хотя может быть неверной.
      head = head.replace('Последний день подачи по вашим данным:', 'Предварительно — последний день подачи по вашим данным:') +
        '<div style="color:var(--warn)">Производственный календарь не покрывает часть периода (' + CAL_YEARS.join(', ') + ') или не загружен: срок может быть позже. Сверьте по официальному производственному календарю.</div>';
    }
    var how = COUNT_MODE === 'calendar'
      ? 'Считаем календарными днями: там, где закон не связывает течение срока с рабочими днями, безопаснее считать календарно — так срок наступает раньше, и опоздать сложнее.'
      : 'Считаем по рабочим дням: отсчёт со следующего дня, нерабочие дни (выходные и праздничные по производственному календарю) в срок не включаются (ч. 3 ст. 107 ГПК РФ). Если последний день — нерабочий, срок переходит на следующий рабочий день (ч. 2 ст. 108 ГПК РФ). Документы, сданные в почту до 24:00 последнего дня, считаются поданными в срок (ч. 3 ст. 108 ГПК РФ).';
    termBox.innerHTML = head + '<div class="muted" style="margin-top:6px">' + how + '</div>';
  }

  form.addEventListener('submit', function(e){
    e.preventDefault();
    var data = Object.fromEntries(new FormData(form).entries());
    if (form.elements.ne_poluchen && !form.elements.ne_poluchen.checked) data.ne_poluchen = '';
    var info = termInfo(data);
    // Срок пропущен: без причины и приложений документ в суд отдавать нельзя.
    if (HAS_PROPUSK && info && info.expired){
      var missing = [];
      if (!String(data.prichina || '').trim()) missing.push('prichina');
      if (!String(data.prilozheniya || '').trim()) missing.push('prilozheniya');
      if (missing.length){
        doc.textContent = 'Документ не сформирован: при пропущенном сроке обязательно указать причину и приложения (ч. 2 ст. 129 ГПК РФ, п. 33–34 ППВС № 62).';
        built = false;
        printBtn.disabled = true;
        termBox.innerHTML = '<span style="color:var(--stop)">Заполните поля «Причина, по которой не удалось подать вовремя» и «Какие документы приложите» — иначе возражения вернут.</span>';
        var el = form.elements[missing[0]];
        if (el && el.focus) el.focus();
        return;
      }
    }
    doc.textContent = fill(data);
    built = true;
    printBtn.disabled = false;
    showTerm(info);
  });

  var box = form.elements.ne_poluchen;
  if (box) box.addEventListener('change', function(){
    var off = box.checked;
    if (form.elements.poluchil) form.elements.poluchil.disabled = off;
    if (form.elements.hranenie) form.elements.hranenie.disabled = !off;
  });
  if (form.elements.hranenie) form.elements.hranenie.disabled = true;

  printBtn.addEventListener('click', function(){ if (built) window.print(); });
})();
</script>
</body>
</html>
`;
}

const args = process.argv.slice(2);
const files = args.length
  ? args
  : readdirSync(join(ROOT, 'ontology/nodes')).filter((f) => f.endsWith('.yaml')).map((f) => join('ontology/nodes', f));

const calPath = join(ROOT, 'ontology/calendar/ru-nonworking.json');
const calendar = existsSync(calPath) ? JSON.parse(readFileSync(calPath, 'utf8')) : { dates: [] };
if (!calendar.dates?.length) process.stdout.write('ВНИМАНИЕ: производственный календарь не найден — расчёт срока будет предварительным\n');

let built = 0;
for (const file of files) {
  const abs = join(ROOT, file);
  if (!existsSync(abs)) {
    process.stdout.write(`пропуск (нет файла): ${file}\n`);
    continue;
  }
  const node = await loadYaml(readFileSync(abs, 'utf8'));
  const templateText = readFileSync(join(ROOT, node.documents[0].template), 'utf8');
  const html = build(node, templateText, calendar);
  const outDir = join(ROOT, 'build', node.id);
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'index.html'), html, 'utf8');
  process.stdout.write(`${node.id}: ${html.length} символов, норм ${node.legal_basis.length}, полей ${node.field_defs.length}, нерабочих дат в календаре ${(calendar.dates ?? []).length}\n`);
  built++;
}
process.stdout.write(`собрано узлов: ${built}\n`);
