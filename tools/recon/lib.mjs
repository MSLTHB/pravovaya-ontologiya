// Общие функции разведки без ключей и платных API.
import { setTimeout as sleep } from 'node:timers/promises';

export const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';

export function decodeEntities(s) {
  return s
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&laquo;|&raquo;/gi, '"')
    .replace(/&mdash;/gi, '—')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(Number.parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number.parseInt(d, 10)));
}

export function htmlToText(html) {
  return decodeEntities(
    html
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<(script|style|noscript|svg|head)[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<\/(p|div|li|tr|h[1-6]|section|article)>/gi, '\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/\n\s*\n\s*\n+/g, '\n\n')
    .trim();
}

export async function get(url, { accept = 'text/html,application/xhtml+xml,*/*;q=0.8', timeout = 25000 } = {}) {
  const res = await fetch(url, {
    headers: { 'user-agent': UA, 'accept-language': 'ru-RU,ru;q=0.9', accept },
    signal: AbortSignal.timeout(timeout),
    redirect: 'follow',
  });
  // Русские сайты (например, ГАРАНТ) бывают в windows-1251: определяем кодировку по заголовку и <meta charset>,
  // иначе русский текст превращается в мусор и сверка цитат ложно не находит совпадений.
  const bytes = Buffer.from(await res.arrayBuffer());
  const headerCharset = (res.headers.get('content-type') ?? '').match(/charset=([\w-]+)/i)?.[1];
  const headAscii = bytes.subarray(0, 4096).toString('latin1');
  const metaCharset =
    headAscii.match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1] ??
    headAscii.match(/<meta[^>]+content=["'][^"']*charset=([\w-]+)/i)?.[1];
  const charset = (headerCharset ?? metaCharset ?? 'utf-8').toLowerCase();
  let body;
  try {
    body = new TextDecoder(charset === 'windows-1251' ? 'windows-1251' : charset).decode(bytes);
  } catch {
    body = bytes.toString('utf8');
  }
  if (charset !== 'utf-8' && /[ÐÑ][\u0080-\u00bf]/.test(body.slice(0, 2000))) body = bytes.toString('utf8');
  return { status: res.status, finalUrl: res.url, body };
}

/** Запускает задачи с ограничением параллельности. */
export async function pool(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const i = next++;
      if (i >= items.length) return;
      try {
        results[i] = await worker(items[i], i);
      } catch (e) {
        results[i] = { error: e.message };
      }
      await sleep(120);
    }
  });
  await Promise.all(runners);
  return results;
}

// ---------- подсказки (замена Wordstat по инвентарю запросов) ----------

export async function suggestYandex(part) {
  const url = `https://suggest.yandex.ru/suggest-ff.cgi?srv=morda_ru_desktop&part=${encodeURIComponent(part)}&n=10&uil=ru`;
  const { body } = await get(url, { accept: '*/*', timeout: 15000 });
  const data = JSON.parse(body);
  return (data[1] ?? []).filter((s) => typeof s === 'string');
}

export async function suggestGoogle(part) {
  const url = `https://suggestqueries.google.com/complete/search?client=firefox&hl=ru&q=${encodeURIComponent(part)}`;
  const { body } = await get(url, { accept: '*/*', timeout: 15000 });
  const data = JSON.parse(body);
  return (data[1] ?? []).filter((s) => typeof s === 'string');
}

export async function suggestDdg(part) {
  const url = `https://duckduckgo.com/ac/?q=${encodeURIComponent(part)}&type=list`;
  const { body } = await get(url, { accept: '*/*', timeout: 15000 });
  const data = JSON.parse(body);
  return (Array.isArray(data) ? data : []).map((x) => (typeof x === 'string' ? x : x?.phrase)).filter(Boolean);
}

// ---------- выдача Bing (единственный доступный SERP) ----------

export function decodeBingLink(href) {
  try {
    const u = new URL(href, 'https://www.bing.com');
    const raw = u.searchParams.get('u');
    if (raw && raw.startsWith('a1')) return Buffer.from(raw.slice(2), 'base64url').toString('utf8');
    if (/^https?:\/\//i.test(href)) return href;
    return u.href;
  } catch {
    return href;
  }
}

export async function bingTop(query, limit = 10) {
  const url = `https://www.bing.com/search?setlang=ru&cc=RU&count=30&q=${encodeURIComponent(query)}`;
  const { body } = await get(url, { timeout: 30000 });
  const rows = [];
  for (const block of body.split(/<li class="b_algo"/i).slice(1)) {
    const m = block.match(/<h2[^>]*>\s*<a[^>]+href="([^"]+)"/i);
    if (!m) continue;
    const link = decodeBingLink(m[1].replace(/&amp;/g, '&'));
    if (/^https?:/i.test(link)) rows.push(link);
  }
  const ads = /<li class="b_ad"|data-bm="\d+"[^>]*class="b_ad/.test(body);
  return { rows: rows.slice(0, limit), ads };
}

// ---------- разбор страницы конкурента ----------

export function extractPage(html, url) {
  const pick = (re) => {
    const m = html.match(re);
    return m ? decodeEntities(m[1].replace(/\s+/g, ' ')).trim() : '';
  };
  const schemaTypes = [];
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    for (const t of m[1].matchAll(/"@type"\s*:\s*"([^"]+)"/g)) schemaTypes.push(t[1]);
  }
  const text = htmlToText(html);
  return {
    url,
    title: pick(/<title[^>]*>([\s\S]*?)<\/title>/i),
    h1: pick(/<h1[^>]*>([\s\S]*?)<\/h1>/i),
    description: pick(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i),
    schema_types: [...new Set(schemaTypes)].slice(0, 12),
    forms: (html.match(/<form/gi) ?? []).length,
    inputs: (html.match(/<input|<textarea|<select/gi) ?? []).length,
    has_download: /скачать|\.pdf|\.docx?|print\(/i.test(text),
    has_payment: /оплат|стоимость|цена|тариф|подписка|оставить заявку|заказать/i.test(text),
    has_generator: /сформировать|сгенерировать|конструктор|калькулятор|рассчитать/i.test(text),
    has_related: text.includes('Читайте также') || text.includes('Похожие') || text.includes('Смотрите также'),
    cpa_markers: [
      /erid[=:]/i.test(html) ? 'erid' : '',
      /admitad|leadgid|saleads|m1-shop|epn|gdeslon|actionpay|salesdoubler/i.test(html) ? 'cpa-network' : '',
      /\/go\/\?|\/click\/|\/redirect\?/i.test(html) ? 'redirect-link' : '',
      /реклама|партнёрск|партнерск/i.test(text) ? 'ad-label' : '',
    ].filter(Boolean),
    text_chars: text.length,
  };
}

// ---------- карта сайта ----------

export async function sitemapUrls(origin, { maxMaps = 4, maxUrls = 400 } = {}) {
  const found = [];
  const root = origin.replace(/\/$/, '');
  const candidates = [];
  try {
    const r = await get(root + '/robots.txt', { accept: 'text/plain', timeout: 15000 });
    if (r.status === 200) {
      for (const m of r.body.matchAll(/^\s*Sitemap:\s*(\S+)/gim)) candidates.push(m[1].trim());
    }
  } catch { /* robots может отсутствовать */ }
  candidates.push(root + '/sitemap.xml', root + '/sitemap_index.xml');

  const maps = [...new Set(candidates)].slice(0, maxMaps);
  for (const map of maps) {
    let body;
    try {
      const r = await get(map, { accept: 'application/xml,text/xml,*/*;q=0.8', timeout: 20000 });
      if (r.status !== 200) continue;
      body = r.body;
    } catch {
      continue;
    }
    const locs = [...body.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => m[1]);
    if (/<sitemapindex/i.test(body)) {
      for (const child of locs.slice(0, 3)) {
        try {
          const r = await get(child, { accept: 'application/xml,text/xml,*/*;q=0.8', timeout: 20000 });
          if (r.status !== 200) continue;
          for (const l of r.body.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)) found.push(l[1]);
        } catch { /* пропускаем вложенную карту */ }
      }
    } else {
      found.push(...locs);
    }
    if (found.length >= maxUrls) break;
  }
  return [...new Set(found)].slice(0, maxUrls);
}

export function internalLinks(html, origin) {
  const host = new URL(origin).hostname.replace(/^www\./, '');
  const links = new Set();
  for (const m of html.matchAll(/href=["']([^"'#]+)["']/gi)) {
    try {
      const u = new URL(m[1], origin);
      if (u.hostname.replace(/^www\./, '') !== host) continue;
      if (/\.(jpg|jpeg|png|gif|svg|css|js|webp|ico|woff2?|xml|txt)$/i.test(u.pathname)) continue;
      links.add(u.origin + u.pathname);
    } catch { /* пропускаем некорректные ссылки */ }
  }
  return [...links];
}

export const STOPWORDS = new Set(['как', 'что', 'если', 'или', 'для', 'при', 'это', 'мне', 'меня', 'мной', 'него', 'нее', 'них', 'быть', 'есть', 'надо', 'нужно', 'можно', 'ли', 'же', 'бы', 'не', 'по', 'на', 'в', 'во', 'с', 'со', 'и', 'а', 'о', 'об', 'от', 'до', 'за', 'из', 'к', 'ко', 'у', 'же']);

export function tokens(s) {
  return s
    .toLowerCase()
    .replace(/[^a-zа-яё0-9\s]/gi, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !STOPWORDS.has(w));
}
