// Сборка страницы узла из данных онтологии — на общей оболочке сайта (меню, крошки, подвал).
//   node tools/build/build-node.mjs [ontology/nodes/<id>.yaml ...]
// Без аргументов собирает все узлы из ontology/nodes.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { loadYaml } from './yaml.mjs';
import { page, crumbs, related, SITE } from './site-shell.mjs';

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
  if (item.label) return esc(item.label);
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
      return `      <div class="legal-card">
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
    .map((p) => `      <div class="legal-card"><div>${esc(p.claim)}</div>
        <div class="src"><a href="${esc(p.url)}" rel="nofollow noopener" target="_blank">${esc(new URL(p.url).hostname)}</a> · сверено ${esc(p.checked_at)}</div></div>`)
    .join('\n');
  return `  <h3>Официальные разъяснения порядка подачи</h3>\n${items}`;
}

function build(node, templateText, calendar, allNodes) {
  const doc = node.documents[0];
  const body = templateBody(templateText);
  const deadline = node.deadlines[0];
  // Срок может быть не установлен законом (например, заявление о повороте исполнения):
  // тогда калькулятор не показываем, а текст срока выводим как есть.
  const daysMatch = deadline.term.match(/(\d+)/);
  const hasTerm = !!daysMatch;
  const days = hasTerm ? Number(daysMatch[1]) : 0;
  const startField = deadline.start_field ?? '';
  // Срок может быть в месяцах (например, три месяца на кассационную жалобу): deadline.unit: "months".
  const unitMonths = deadline.unit === 'months';
  // Как считать дни: рабочими (по умолчанию, ч. 3 ст. 107 ГПК РФ) или календарными.
  const countMode = (deadline.count === 'calendar' || unitMonths) ? 'calendar' : 'working';
  // Пояснение к расчёту срока можно задать в узле (deadline.how): у ФЗ-229 свои правила (ст. 15–16).
  const countHow = deadline.how ?? (countMode === 'calendar'
    ? 'Считаем календарными днями: там, где закон не связывает течение срока с рабочими днями, безопаснее считать календарно — так срок наступает раньше, и опоздать сложнее.'
    : 'Считаем по рабочим дням: отсчёт со следующего дня, нерабочие дни (выходные и праздничные по производственному календарю) в срок не включаются (ч. 3 ст. 107 ГПК РФ). Если последний день — нерабочий, срок переходит на следующий рабочий день (ч. 2 ст. 108 ГПК РФ). Документы, сданные в почту до 24:00 последнего дня, считаются поданными в срок (ч. 3 ст. 108 ГПК РФ).');
  const hasPropuskBlock = body.includes('{{propusk_block}}');
  const hasNePoluchen = (node.field_defs ?? []).some((f) => f.id === 'ne_poluchen');
  // Узел может уточнять, извещали ли заявителя о времени и месте действий (ст. 122 ФЗ-229).
  const hasNeIzveshchen = (node.field_defs ?? []).some((f) => f.id === 'ne_izveshchen');
  const hasIsk = (node.field_defs ?? []).some((f) => f.id === 'isk_podan');
  // Узел может поддерживать заявление о восстановлении пропущенного срока (чекбокс srok_propushchen).
  const hasSrok = (node.field_defs ?? []).some((f) => f.id === 'srok_propushchen');
  // Узел КАС РФ: ходатайство о восстановлении срока обращения в суд (чекбокс srok_kas_propushchen).
  const hasSrokKas = (node.field_defs ?? []).some((f) => f.id === 'srok_kas_propushchen');
  // Узел кассации по ГПК (гл. 40.1): ходатайство о восстановлении срока (чекбокс srok_kass_propushchen, ч. 2 ст. 375.2 ГПК).
  const hasSrokKass = (node.field_defs ?? []).some((f) => f.id === 'srok_kass_propushchen');
  // Узел арбитражных возражений: обоснование невозможности подать возражения вовремя (чекбокс srok_apk_propushchen, ч. 5 ст. 229.5 АПК).
  const hasSrokApk = (node.field_defs ?? []).some((f) => f.id === 'srok_apk_propushchen');
  // Узел кассации на судебный приказ арбитражного суда: ходатайство о восстановлении срока (чекбокс srok_kass_apk_propushchen, ч. 2 ст. 276 АПК).
  const hasSrokKassApk = (node.field_defs ?? []).some((f) => f.id === 'srok_kass_apk_propushchen');
  // Узел про уменьшение сбора или освобождение от его взыскания: заявитель выбирает требование.
  const hasProshuUmenshit = (node.field_defs ?? []).some((f) => f.id === 'proshu_umenshit');
  const hasProshuOsvobodit = (node.field_defs ?? []).some((f) => f.id === 'proshu_osvobodit');
  const audited = node.audit?.status === 'approved';
  // Текст карточки для заявлений, для которых закон не устанавливает срока. Можно задать в узле
  // (deadline.no_term_note), чтобы отразить судебную практику (поворот исполнения и исковая давность).
  const noTermNote = deadline.no_term_note ?? 'Закон не устанавливает срока для этого заявления: оно подаётся после отмены приказа и рассматривается в судебном заседании (часть 2 статьи 444 ГПК РФ).';
  const optional = (node.field_defs ?? []).filter((f) => f.required === false).map((f) => f.id);
  // Денежные поля определяем по типу поля, а не по имени: иначе суммы вроде «удержано»
  // попадают в документ неформатированными (замечание аудита Х1).
  const moneyFields = (node.field_defs ?? []).filter((f) => f.type === 'money').map((f) => f.id);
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

  const bodyHtml = `  ${crumbs([
    { href: '/', label: 'Главная' },
    { href: '/situacii/', label: 'Все ситуации' },
    { label: node.title },
  ])}
  <div class="hero">
    <div class="kicker">${esc(node.category)}</div>
    <h1>${esc(node.title)}</h1>
    <p class="lead">${esc(node.situation)}</p>
    <p class="badge-row">
      <span class="badge ${audited ? 'ok' : 'warn'}">${audited ? 'аудит пройден' : 'ждёт аудита'}</span>
      <span class="badge ${node.status === 'verified' ? 'ok' : 'warn'}">правовая основа сверена ${esc(node.legal_basis[0]?.checked_at ?? '')}</span>
      <span class="badge info">норм: ${(node.legal_basis ?? []).length}</span>
    </p>
  </div>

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
    <div class="legal-card">
      <h4>${esc(deadline.title ?? (hasTerm ? `Срок: ${deadline.term}` : 'Срок: закон его не устанавливает'))}</h4>
      <div>${hasTerm ? 'Начало отсчёта' : 'Когда подаётся'}: ${esc(deadline.from)}</div>
      <div class="muted" style="margin-top:6px">${hasTerm ? 'Если срок пропущен' : 'Что важно учесть'}: ${esc(deadline.miss_consequence)}</div>
      ${hasTerm ? `<div class="muted" style="margin-top:6px">Срок считается по производственному календарю (${coveredYears.join(', ')}).</div>` : ''}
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
    <div class="privacy">Документ формируется прямо в браузере: введённые данные не отправляются на сервер, платформа их не получает. Можно отключить интернет и продолжить. Для статистики страница использует Яндекс.Метрику (cookie); содержимое форм в неё не передаётся.</div>
    <div class="grid g2" style="margin-top:16px">
      <form id="f" class="docform" autocomplete="off">
${fields}
        <div style="display:flex;gap:10px;flex-wrap:wrap">
          <button type="submit">Сформировать документ</button>
          <button type="button" class="ghost" id="print" disabled>Печать / PDF</button>
        </div>
      </form>
      <div>
        <div class="doc" id="doc">Заполните поля — документ появится здесь.</div>
        ${hasTerm ? '<div class="legal-card term-card" style="margin-top:12px"><h4>Срок по вашим данным</h4><div id="term" class="muted">Укажите дату, от которой считать срок.</div></div>' : `<div class="legal-card term-card" style="margin-top:12px"><h4>Срок</h4><div class="muted">${esc(noTermNote)}</div></div>`}
        <div class="cta" style="margin-top:12px">
          <div class="label">Реклама · здесь будет партнёрская ссылка</div>
          <div class="muted" style="margin-top:6px">${esc(node.cpa_trigger?.offer ?? '')}. Показывается только после готового документа и только как предложение проверить сложный случай.</div>
        </div>
      </div>
    </div>
    <p class="hint">Шаблон: <code>${esc(doc.template)}</code> · узел: <code>${esc(node.id)}</code> · это не юридическая услуга.</p>
  </section>
${related(allNodes, node.id)}
<script>
(function(){
  var TEMPLATE = ${JSON.stringify(body)};
  var DAYS = ${days};
  var START_FIELD = ${JSON.stringify(startField)};
  var COUNT_MODE = ${JSON.stringify(countMode)};
  var COUNT_HOW = ${JSON.stringify(countHow)};
  var UNIT_MONTHS = ${unitMonths ? 'true' : 'false'};
  var HAS_PROPUSK = ${hasPropuskBlock ? 'true' : 'false'};
  var HAS_NE_POLUCHEN = ${hasNePoluchen ? 'true' : 'false'};
  var HAS_NE_IZVESHCHEN = ${hasNeIzveshchen ? 'true' : 'false'};
  var HAS_ISK = ${hasIsk ? 'true' : 'false'};
  var HAS_SROK = ${hasSrok ? 'true' : 'false'};
  var HAS_SROK_KAS = ${hasSrokKas ? 'true' : 'false'};
  var HAS_SROK_KASS = ${hasSrokKass ? 'true' : 'false'};
  var HAS_SROK_APK = ${hasSrokApk ? 'true' : 'false'};
  var HAS_SROK_KASS_APK = ${hasSrokKassApk ? 'true' : 'false'};
  var HAS_PROSHU_UMENSHIT = ${hasProshuUmenshit ? 'true' : 'false'};
  var HAS_PROSHU_OSVOBODIT = ${hasProshuOsvobodit ? 'true' : 'false'};
  var CAL_DATES = ${JSON.stringify(calDates)};
  var CAL_YEARS = ${JSON.stringify(coveredYears)};
  var HOLIDAYS = new Set(CAL_DATES);
  var OPTIONAL = new Set(${JSON.stringify(optional)});
  var MONEY_FIELDS = new Set(${JSON.stringify(moneyFields)});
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
  function addMonths(start,n){
    var t = new Date(start.getFullYear(), start.getMonth() + n, 1);
    var lastDay = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate();
    return new Date(t.getFullYear(), t.getMonth(), Math.min(start.getDate(), lastDay));
  }
  function addWorkdays(start,n){ var d=new Date(start.getFullYear(),start.getMonth(),start.getDate()); var c=0; while(c<n){ d.setDate(d.getDate()+1); if(isWorkday(d)) c++; } return d; }
  function countWorkdays(from,last,skip){ var c=0,d=new Date(from.getFullYear(),from.getMonth(),from.getDate());
    while(d<=last){ if(!(skip && ymd(d)===ymd(skip)) && isWorkday(d)) c++; d.setDate(d.getDate()+1); } return c; }
  function deadlineFor(start){
    if (UNIT_MONTHS){
      // Месячный срок истекает в соответствующее число последнего месяца; если его нет — в последний день месяца (ст. 108 ГПК РФ).
      var last = addMonths(start, DAYS);
      // Если последний день — нерабочий, срок переходит на следующий рабочий день (ч. 2 ст. 108 ГПК РФ).
      while (!isWorkday(last)) last = addDays(last, 1);
      return last;
    }
    return COUNT_MODE === 'calendar' ? addDays(start, DAYS) : addWorkdays(start, DAYS);
  }
  function remainingFor(start,last,today){
    if (COUNT_MODE === 'calendar'){
      var base = today>start?today:start;
      var c=0,d=new Date(base.getFullYear(),base.getMonth(),base.getDate());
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

  function izvestieLine(data){
    // Основание начала срока по ст. 122 ФЗ-229 разное: для извещённого лица — день вынесения
    // постановления или совершения действия, для неизвещённого — день, когда узнал (замечание аудита Х1).
    if (!data.data_uznal) return '';
    if (HAS_NE_IZVESHCHEN && data.ne_izveshchen)
      return 'О нарушении мне стало известно ' + fmt(data.data_uznal) + '; срок исчисляю со дня, когда я узнал (ст. 122 ФЗ-229).';
    return 'Обжалуемое постановление вынесено (действие совершено) ' + fmt(data.data_uznal) + '; срок исчисляю со дня его вынесения (совершения действия) (ст. 122 ФЗ-229).';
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

  function iskLine(data){
    if (!HAS_ISK) return '';
    return 'На момент подачи настоящего заявления производство по делу на основании поданного взыскателем\\n' +
      'искового заявления не возбуждено: это условие пункта 35 Постановления Пленума Верховного Суда РФ\\n' +
      'от 27.12.2016 № 62 соблюдено. Условие проверяется судом также при рассмотрении заявления.';
  }

  function srokBlock(data){
    if (!HAS_SROK || !data.srok_propushchen) return '';
    var prichina = data.prichina && String(data.prichina).trim() ? String(data.prichina).trim() : '___';
    return 'Одновременно прошу восстановить пропущенный срок обжалования. Причина пропуска: ' + prichina + '.\\n' +
      'В силу пункта 2 части 1 статьи 125 Федерального закона от 02.10.2007 № 229-ФЗ «Об исполнительном\\n' +
      'производстве» несоблюдение срока обжалования не препятствует рассмотрению жалобы, если заявлено\\n' +
      'ходатайство о восстановлении пропущенного срока и оно не отклонено.\\n';
  }

  function srokKasBlock(data){
    if (!HAS_SROK_KAS || !data.srok_kas_propushchen) return '';
    var prichina = data.prichina && String(data.prichina).trim() ? String(data.prichina).trim() : '___';
    return 'Одновременно прошу восстановить пропущенный срок обращения в суд. Причина пропуска: ' + prichina + '.\\n' +
      'В силу части 7 статьи 219 Кодекса административного судопроизводства Российской Федерации пропущенный\\n' +
      'по уважительной причине срок подачи административного искового заявления может быть восстановлен судом.\\n';
  }

  function srokKassBlock(data){
    if (!HAS_SROK_KASS || !data.srok_kass_propushchen) return '';
    var prichina = data.prichina && String(data.prichina).trim() ? String(data.prichina).trim() : '___';
    return 'Одновременно прошу восстановить пропущенный срок подачи кассационной жалобы. Причина пропуска: ' + prichina + '.\\n' +
      'В силу части 2 статьи 375.2 Гражданского процессуального кодекса Российской Федерации пропущенный по причинам,\\n' +
      'признанным судом уважительными, срок подачи кассационной жалобы может быть восстановлен судьёй верховного суда\\n' +
      'республики, краевого, областного суда, суда города федерального значения, суда автономной области, суда автономного округа.\\n' +
      'Одновременно с заявлением о восстановлении срока подаётся кассационная жалоба (часть 2 статьи 375.2 ГПК РФ).\\n';
  }

  function srokApkBlock(data){
    if (!HAS_SROK_APK || !data.srok_apk_propushchen) return '';
    var prichina = data.prichina && String(data.prichina).trim() ? String(data.prichina).trim() : '___';
    return 'Возражения поданы по истечении установленного срока. Невозможность представить возражения в установленный срок\\n' +
      'по причинам, не зависящим от должника: ' + prichina + '.\\n' +
      'В подтверждение прилагаю документы (пункт 34 постановления Пленума Верховного Суда РФ от 27.12.2016 № 62).\\n' +
      'На основании части 5 статьи 229.5 Арбитражного процессуального кодекса Российской Федерации прошу рассмотреть\\n' +
      'возражения по существу и отменить судебный приказ.\\n';
  }

  function srokKassApkBlock(data){
    if (!HAS_SROK_KASS_APK || !data.srok_kass_apk_propushchen) return '';
    var prichina = data.prichina && String(data.prichina).trim() ? String(data.prichina).trim() : '___';
    return 'Одновременно прошу восстановить пропущенный срок подачи кассационной жалобы. Причины пропуска: ' + prichina + '.\\n' +
      'В силу части 2 статьи 276 Арбитражного процессуального кодекса Российской Федерации пропущенный по не зависящим\\n' +
      'от заявителя причинам срок подачи кассационной жалобы может быть восстановлен арбитражным судом кассационной\\n' +
      'инстанции, если ходатайство подано не позднее чем через шесть месяцев со дня вступления в законную силу\\n' +
      'судебного приказа (для лица, указанного в статье 42 АПК РФ, — со дня, когда это лицо узнало или должно было\\n' +
      'узнать о нарушении его прав). Ходатайство рассматривается по правилам статьи 117 АПК РФ.\\n';
  }

  function parseMoneyStrict(v){
    var raw = String(v === undefined || v === null ? '' : v).trim();
    if (!raw || !/^[\\d\\s\\u00a0\\u202f.,]+$/.test(raw)) return NaN;
    var n = Number(raw.replace(/[\\s\\u00a0\\u202f]/g, '').replace(',', '.'));
    return isFinite(n) ? n : NaN;
  }

  function computedMoney(raw, n){
    // Как и money(): если в исходной сумме были копейки, показываем два знака (58 400,50, а не 58 400,5).
    var kopeck = /[.,]\\d{1,2}$/.test(String(raw === undefined || raw === null ? '' : raw).replace(/[\\s\\u00a0\\u202f]/g, ''));
    return n.toLocaleString('ru-RU', {minimumFractionDigits: kopeck ? 2 : 0, maximumFractionDigits: 2}) + ' руб';
  }

  function vidTrebovaniya(data){
    var u = HAS_PROSHU_UMENSHIT && data.proshu_umenshit;
    var o = HAS_PROSHU_OSVOBODIT && data.proshu_osvobodit;
    if (u && o) return 'об уменьшении размера исполнительского сбора и об освобождении от его взыскания';
    if (o) return 'об освобождении от взыскания исполнительского сбора';
    return 'об уменьшении размера исполнительского сбора';
  }

  function prosbaBlock(data){
    var u = HAS_PROSHU_UMENSHIT && data.proshu_umenshit;
    var o = HAS_PROSHU_OSVOBODIT && data.proshu_osvobodit;
    var items = [];
    if (u){
      var s = parseMoneyStrict(data.summa_sbora);
      var line = 'Уменьшить размер исполнительского сбора, установленного постановлением от ' +
        (fmt(data.data_postanovleniya) || '___') + ' № ' + (data.nomer_postanovleniya || '___') +
        ', на одну четверть';
      if (isFinite(s)) {
        line += ' — с ' + computedMoney(data.summa_sbora, s) + '. до ' + computedMoney(data.summa_sbora, s * 0.75) + '.';
        items.push(line);
      } else {
        items.push(line + '.');
      }
    }
    if (o) items.push('Освободить от взыскания исполнительского сбора.');
    var out = [];
    for (var i = 0; i < items.length; i++) out.push((i + 1) + '. ' + items[i]);
    return 'ПРОШУ:\\n' + out.join('\\n');
  }

  function aktaLine(data){
    // Дата обжалуемого постановления (действия) необязательна: если её нет — строка исчезает целиком.
    if (!data.data_akta || !String(data.data_akta).trim()) return '';
    return ' Обжалуемое постановление (действие) датировано ' + fmt(data.data_akta) + '.';
  }

  function fill(data){
    var info = termInfo(data);
    var out = TEMPLATE.replace(/\\{\\{(\\w+)\\}\\}/g, function(_, key){
      if (key === 'poluchil_line') return receiptLine(data);
      if (key === 'propusk_block') return propuskBlock(info, data);
      if (key === 'isk_line') return iskLine(data);
      if (key === 'srok_block') return srokBlock(data);
      if (key === 'srok_kas_block') return srokKasBlock(data);
      if (key === 'srok_kass_block') return srokKassBlock(data);
      if (key === 'srok_apk_block') return srokApkBlock(data);
      if (key === 'srok_kass_apk_block') return srokKassApkBlock(data);
      if (key === 'vid_trebovaniya') return vidTrebovaniya(data);
      if (key === 'prosba_block') return prosbaBlock(data);
      if (key === 'dolzhnik_line') return data.dolzhnik && String(data.dolzhnik).trim() ? 'Должник: ' + String(data.dolzhnik).trim() + '\\n' : '';
      if (key === 'izvestie_line') return izvestieLine(data);
      if (key === 'akta_line') return aktaLine(data);
      var v = data[key];
      if (MONEY_FIELDS.has(key)) {
        // Деньги форматируем по типу поля; слова и мусор не превращаем в сумму.
        var formatted = money(v);
        return formatted || (OPTIONAL.has(key) ? '' : '___');
      }
      // Любая дата в формате ГГГГ-ММ-ДД печатается по-русски: поля могут называться по-разному
      // (data, data_otmeny, poluchil, hranenie и т. д.).
      if (typeof v === 'string' && /^\\d{4}-\\d{2}-\\d{2}$/.test(v.trim())) return fmt(v.trim());
      if (key === 'data') return fmt(v) || '___';
      if (!v || !String(v).trim()) return OPTIONAL.has(key) ? '' : '___';
      return String(v);
    });
    return out.replace(/[ \\t]+\\n/g,'\\n').replace(/\\n{3,}/g,'\\n\\n').trim();
  }

  function showTerm(info){
    if (!info || !termBox) return;
    if (info.invalid){ termBox.textContent = 'Дата указана неверно — проверьте ввод.'; return; }
    if (info.future){ termBox.innerHTML = '<span style="color:var(--warn)">Указанная дата в будущем — проверьте ввод.</span>'; return; }
    var human = info.last.toLocaleDateString('ru-RU');
    var head;
    if (info.expired){
      var expiredNote;
      if (HAS_SROK_KASS_APK) {
        expiredNote = 'Срок подачи кассационной жалобы истёк. Отметьте поле «Срок подачи кассационной жалобы пропущен» и укажите причину — в жалобу будет добавлено ходатайство о восстановлении срока (ч. 2 ст. 276 АПК РФ).';
      } else if (HAS_SROK_KASS) {
        expiredNote = 'Срок подачи кассационной жалобы истёк. Отметьте поле «Срок подачи кассационной жалобы пропущен» и укажите причину — в жалобу будет добавлено ходатайство о восстановлении срока (ч. 2 ст. 375.2 ГПК РФ).';
      } else if (HAS_SROK_APK) {
        expiredNote = 'Срок на возражения истёк. Отметьте поле «Срок на возражения пропущен» и укажите причину — в возражения будет добавлено обоснование невозможности представить их в срок (ч. 5 ст. 229.5 АПК РФ).';
      } else if (HAS_PROPUSK) {
        expiredNote = 'Документ дополняется ходатайством о восстановлении срока: без причины и приложений возражения вернут (ч. 2 ст. 129 ГПК РФ, п. 33–34 ППВС № 62).';
      } else {
        expiredNote = 'Проверьте, что причина пропуска и подтверждающие документы указаны (п. 33–34 ППВС № 62).';
      }
      head = 'Последний день подачи по вашим данным: <b>' + human + '</b>. ' +
        '<span style="color:var(--stop)">Срок истёк. ' + expiredNote + '</span>';
    } else {
      head = 'Последний день подачи по вашим данным: <b>' + human + '</b>. ' +
        '<span style="color:var(--ok)">' + (COUNT_MODE === 'calendar' ? 'Календарных дней в запасе: ' : 'Рабочих дней в запасе: ') + info.remaining + '</span>' +
        (info.remaining === 1 ? ' — сегодня последний день.' : '.');
    }
    if (!info.covered){
      head = head.replace('Последний день подачи по вашим данным:', 'Предварительно — последний день подачи по вашим данным:') +
        '<div style="color:var(--warn)">Производственный календарь не покрывает часть периода (' + CAL_YEARS.join(', ') + ') или не загружен: срок может быть позже. Сверьте по официальному производственному календарю.</div>';
    }
    var how = COUNT_HOW;
    termBox.innerHTML = head + '<div class="muted" style="margin-top:6px">' + how + '</div>';
  }

  form.addEventListener('submit', function(e){
    e.preventDefault();
    var data = Object.fromEntries(new FormData(form).entries());
    if (form.elements.ne_poluchen && !form.elements.ne_poluchen.checked) data.ne_poluchen = '';
    var info = termInfo(data);
    // Денежные поля: слова и мусор не превращаем в сумму — документ не формируем
    // (тот же строгий путь, что и в узле про возражения). Замечание аудита В1.
    var badMoney = [];
    MONEY_FIELDS.forEach(function(id){
      var v = data[id];
      if (v && String(v).trim() && !money(v)) badMoney.push(id);
    });
    if (badMoney.length){
      doc.textContent = 'Документ не сформирован: в денежном поле нужно число (например, 12 300 или 12300,50), а не слова.';
      built = false;
      printBtn.disabled = true;
      if (termBox) termBox.innerHTML = '<span style="color:var(--stop)">Проверьте суммы: принимаются только числа.</span>';
      var moneyEl = form.elements[badMoney[0]];
      if (moneyEl && moneyEl.focus) moneyEl.focus();
      return;
    }
    // Узел 8: нужно выбрать хотя бы одно требование — уменьшить сбор или освободить от него.
    if ((HAS_PROSHU_UMENSHIT || HAS_PROSHU_OSVOBODIT) && !(data.proshu_umenshit || data.proshu_osvobodit)){
      doc.textContent = 'Документ не сформирован: отметьте, что просите, — уменьшить размер исполнительского сбора или освободить от его взыскания (можно оба требования).';
      built = false;
      printBtn.disabled = true;
      if (termBox) termBox.innerHTML = '<span style="color:var(--stop)">Выберите хотя бы одно требование: уменьшить сбор или освободить от него.</span>';
      return;
    }
    // По иску взыскателя возбуждено производство: поворот исполнения не допускается (п. 35 ППВС № 62),
    // поэтому документ не формируем, а объясняем, что делать (замечание аудита Х2).
    if (HAS_ISK && form.elements.isk_podan && form.elements.isk_podan.checked){
      doc.textContent = 'Документ не сформирован: пока по иску взыскателя возбуждено производство, поворот исполнения судебного приказа не допускается (пункт 35 Постановления Пленума Верховного Суда РФ от 27.12.2016 № 62). Удержанные суммы учитываются в исковом деле — заявите об этом суду, рассматривающему иск.';
      built = false;
      printBtn.disabled = true;
      if (termBox) termBox.innerHTML = '<span style="color:var(--stop)">Если иск принят к производству, поворот не допускается. Снимите отметку, если иск возвращён, оставлен без движения или производство по нему прекращено.</span>';
      return;
    }
    // Срок обжалования пропущен: ходатайство о восстановлении обязано быть обоснованным.
    if (HAS_SROK && form.elements.srok_propushchen && form.elements.srok_propushchen.checked){
      if (!String(data.prichina || '').trim()){
        doc.textContent = 'Документ не сформирован: если срок обжалования пропущен, в жалобе нужно указать уважительную причину пропуска и просить о восстановлении срока (пункт 2 части 1 статьи 125 Федерального закона № 229-ФЗ), иначе жалобу не рассмотрят по существу.';
        built = false;
        printBtn.disabled = true;
        if (termBox) termBox.innerHTML = '<span style="color:var(--stop)">Заполните поле «Причина пропуска срока обжалования».</span>';
        var prichinaEl = form.elements.prichina;
        if (prichinaEl && prichinaEl.focus) prichinaEl.focus();
        return;
      }
    }
    // Срок обращения в суд по КАС РФ пропущен: ходатайство о восстановлении должно быть обоснованным.
    if (HAS_SROK_KAS && form.elements.srok_kas_propushchen && form.elements.srok_kas_propushchen.checked){
      if (!String(data.prichina || '').trim()){
        doc.textContent = 'Документ не сформирован: если срок обращения в суд пропущен, нужно указать уважительную причину и просить о восстановлении срока (часть 7 статьи 219 КАС РФ).';
        built = false;
        printBtn.disabled = true;
        if (termBox) termBox.innerHTML = '<span style="color:var(--stop)">Заполните поле «Причина пропуска срока обращения в суд».</span>';
        var prichinaElKas = form.elements.prichina;
        if (prichinaElKas && prichinaElKas.focus) prichinaElKas.focus();
        return;
      }
    }
    // Срок на возражения в арбитражном суде истёк без отметки: без обоснования невозможности возражения не рассмотрят (ч. 5 ст. 229.5 АПК РФ).
    if (HAS_SROK_APK && info && info.expired && form.elements.srok_apk_propushchen && !form.elements.srok_apk_propushchen.checked){
      doc.textContent = 'Документ не сформирован: срок на возражения истёк. Отметьте поле «Срок на возражения пропущен» и укажите причины, по которым возражения нельзя было подать вовремя, — тогда в документ будет добавлено обоснование невозможности (часть 5 статьи 229.5 АПК РФ). Без этого возражения не рассматриваются и возвращаются.';
      built = false;
      printBtn.disabled = true;
      if (termBox) termBox.innerHTML = '<span style="color:var(--stop)">Срок истёк: отметьте поле «Срок на возражения пропущен» и укажите причину.</span>';
      var srokApkEl = form.elements.srok_apk_propushchen;
      if (srokApkEl && srokApkEl.focus) srokApkEl.focus();
      return;
    }
    // Срок на возражения пропущен: нужно обосновать невозможность подачи по не зависящим от должника причинам.
    if (HAS_SROK_APK && form.elements.srok_apk_propushchen && form.elements.srok_apk_propushchen.checked){
      if (!String(data.prichina || '').trim()){
        doc.textContent = 'Документ не сформирован: если срок на возражения пропущен, нужно обосновать невозможность представить возражения в срок по причинам, не зависящим от должника, и приложить подтверждающие документы (часть 5 статьи 229.5 АПК РФ, пункты 33–34 постановления Пленума Верховного Суда РФ от 27.12.2016 № 62).';
        built = false;
        printBtn.disabled = true;
        if (termBox) termBox.innerHTML = '<span style="color:var(--stop)">Заполните поле «Причина, по которой возражения не удалось подать вовремя».</span>';
        var prichinaElApk = form.elements.prichina;
        if (prichinaElApk && prichinaElApk.focus) prichinaElApk.focus();
        return;
      }
    }
    // Срок кассации на арбитражный приказ истёк без отметки: без ходатайства о восстановлении жалобу вернут (ч. 2 ст. 276 АПК РФ).
    if (HAS_SROK_KASS_APK && info && info.expired && form.elements.srok_kass_apk_propushchen && !form.elements.srok_kass_apk_propushchen.checked){
      doc.textContent = 'Документ не сформирован: срок подачи кассационной жалобы истёк. Отметьте поле «Срок подачи кассационной жалобы пропущен» и укажите причину — тогда в жалобу будет добавлено ходатайство о восстановлении срока (часть 2 статьи 276 АПК РФ). Без такой просьбы жалобу вернут.';
      built = false;
      printBtn.disabled = true;
      if (termBox) termBox.innerHTML = '<span style="color:var(--stop)">Срок истёк: отметьте поле «Срок подачи кассационной жалобы пропущен» и укажите причину.</span>';
      var srokKassApkEl = form.elements.srok_kass_apk_propushchen;
      if (srokKassApkEl && srokKassApkEl.focus) srokKassApkEl.focus();
      return;
    }
    // Срок кассации на арбитражный приказ пропущен: ходатайство о восстановлении по ч. 2 ст. 276 АПК обязано быть обоснованным.
    if (HAS_SROK_KASS_APK && form.elements.srok_kass_apk_propushchen && form.elements.srok_kass_apk_propushchen.checked){
      if (!String(data.prichina || '').trim()){
        doc.textContent = 'Документ не сформирован: если срок подачи кассационной жалобы пропущен, нужно указать причину, не зависящую от заявителя, и просить о восстановлении срока; ходатайство подаётся не позднее чем через шесть месяцев со дня вступления приказа в законную силу (часть 2 статьи 276 АПК РФ).';
        built = false;
        printBtn.disabled = true;
        if (termBox) termBox.innerHTML = '<span style="color:var(--stop)">Заполните поле «Причина пропуска срока подачи кассационной жалобы».</span>';
        var prichinaElKassApk = form.elements.prichina;
        if (prichinaElKassApk && prichinaElKassApk.focus) prichinaElKassApk.focus();
        return;
      }
    }
    // Срок кассации истёк без отметки о пропуске: без ходатайства о восстановлении жалобу вернут (п. 4 ч. 1 ст. 375.5 ГПК РФ).
    if (HAS_SROK_KASS && info && info.expired && form.elements.srok_kass_propushchen && !form.elements.srok_kass_propushchen.checked){
      doc.textContent = 'Документ не сформирован: срок подачи кассационной жалобы истёк. Отметьте поле «Срок подачи кассационной жалобы пропущен» и укажите уважительную причину — тогда в жалобу будет добавлено ходатайство о восстановлении срока (часть 2 статьи 375.2 ГПК РФ). Без такой просьбы жалобу вернут (пункт 4 части 1 статьи 375.5 ГПК РФ).';
      built = false;
      printBtn.disabled = true;
      if (termBox) termBox.innerHTML = '<span style="color:var(--stop)">Срок истёк: отметьте поле «Срок подачи кассационной жалобы пропущен» и укажите причину.</span>';
      var srokKassEl = form.elements.srok_kass_propushchen;
      if (srokKassEl && srokKassEl.focus) srokKassEl.focus();
      return;
    }
    // Срок кассации пропущен: ходатайство о восстановлении по ч. 2 ст. 375.2 ГПК обязано быть обоснованным.
    if (HAS_SROK_KASS && form.elements.srok_kass_propushchen && form.elements.srok_kass_propushchen.checked){
      if (!String(data.prichina || '').trim()){
        doc.textContent = 'Документ не сформирован: если срок подачи кассационной жалобы пропущен, нужно указать уважительную причину и просить о восстановлении срока (часть 2 статьи 375.2 ГПК РФ).';
        built = false;
        printBtn.disabled = true;
        if (termBox) termBox.innerHTML = '<span style="color:var(--stop)">Заполните поле «Причина пропуска срока подачи кассационной жалобы».</span>';
        var prichinaElKass = form.elements.prichina;
        if (prichinaElKass && prichinaElKass.focus) prichinaElKass.focus();
        return;
      }
    }
    // Срок пропущен: без причины и приложений документ в суд отдавать нельзя.
    if (HAS_PROPUSK && info && info.expired){
      var missing = [];
      if (!String(data.prichina || '').trim()) missing.push('prichina');
      if (!String(data.prilozheniya || '').trim()) missing.push('prilozheniya');
      if (missing.length){
        doc.textContent = 'Документ не сформирован: при пропущенном сроке обязательно указать причину и приложения (ч. 2 ст. 129 ГПК РФ, п. 33–34 ППВС № 62).';
        built = false;
        printBtn.disabled = true;
        if (termBox) termBox.innerHTML = '<span style="color:var(--stop)">Заполните поля «Причина, по которой не удалось подать вовремя» и «Какие документы приложите» — иначе возражения вернут.</span>';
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
</script>`;

  const html = page({
    title: `${node.title} — порядок действий, срок и готовый документ`,
    description: `${node.situation} Пошаговый порядок, расчёт срока по закону и готовый документ. Бесплатно, без регистрации, данные формы остаются в вашем браузере.`,
    canonical: `${SITE}/${node.id}/`,
    body: bodyHtml,
  });
  // Узел без пройденного аудита закрыт от индексации — недостоверный правовой текст не должен
  // попадать в поиск. Чтобы не менять оболочку, добавляем мета-тег к готовой странице.
  return audited
    ? html
    : html.replace(
        '</title>',
        '</title>\n<!-- узел не прошёл независимый аудит: закрыт от индексации -->\n<meta name="robots" content="noindex, nofollow">',
      );
}

const args = process.argv.slice(2);
const files = args.length
  ? args
  : readdirSync(join(ROOT, 'ontology/nodes')).filter((f) => f.endsWith('.yaml')).map((f) => join('ontology/nodes', f));

const calPath = join(ROOT, 'ontology/calendar/ru-nonworking.json');
const calendar = existsSync(calPath) ? JSON.parse(readFileSync(calPath, 'utf8')) : { dates: [] };
if (!calendar.dates?.length) process.stdout.write('ВНИМАНИЕ: производственный календарь не найден — расчёт срока будет предварительным\n');

// Все узлы нужны для блока «Другие ситуации» на каждой странице.
const allNodes = [];
for (const f of readdirSync(join(ROOT, 'ontology/nodes')).filter((x) => x.endsWith('.yaml'))) {
  allNodes.push(await loadYaml(readFileSync(join(ROOT, 'ontology/nodes', f), 'utf8')));
}

let built = 0;
for (const file of files) {
  const abs = join(ROOT, file);
  if (!existsSync(abs)) {
    process.stdout.write(`пропуск (нет файла): ${file}\n`);
    continue;
  }
  const node = await loadYaml(readFileSync(abs, 'utf8'));
  const templateText = readFileSync(join(ROOT, node.documents[0].template), 'utf8');
  const html = build(node, templateText, calendar, allNodes);
  const outDir = join(ROOT, 'build', node.id);
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'index.html'), html, 'utf8');
  process.stdout.write(`${node.id}: ${html.length} символов, норм ${node.legal_basis.length}, полей ${node.field_defs.length}\n`);
  built++;
}
process.stdout.write(`собрано узлов: ${built}\n`);
