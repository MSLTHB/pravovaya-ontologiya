// Свой веб-доступ для проекта: обход сломанного ctx.web (WEB_PROVIDER_AMBIGUOUS).
// Запускать рантаймом DSH (Electron в режиме Node), т.к. TLS из .NET в этой сети не работает.
//
//   node tools/web.mjs search "<запрос>" > out.txt
//   node tools/web.mjs fetch  "<url>"    > out.txt
//
// Поиск — Bing RSS (без ключа). Fetch — обычный HTTP(S) c грубым HTML→текст.

import { writeFileSync } from 'node:fs';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';

function decodeEntities(s) {
  return s
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(Number.parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number.parseInt(d, 10)));
}

function htmlToText(html) {
  return decodeEntities(
    html
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<(script|style|noscript|svg|head)[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<\/(p|div|li|tr|h[1-6]|section|article|br)>/gi, '\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/\n\s*\n\s*\n+/g, '\n\n')
    .trim();
}

async function get(url, accept) {
  const res = await fetch(url, {
    headers: { 'user-agent': UA, 'accept-language': 'ru-RU,ru;q=0.9,en;q=0.8', accept },
    signal: AbortSignal.timeout(30000),
    redirect: 'follow',
  });
  return { status: res.status, finalUrl: res.url, body: await res.text() };
}

const [mode, arg, outPath] = process.argv.slice(2);
let output = '';

if (mode === 'search') {
  const url = 'https://www.bing.com/search?format=rss&setlang=ru&q=' + encodeURIComponent(arg);
  const { status, body } = await get(url, 'application/rss+xml, application/xml;q=0.9, */*;q=0.8');
  output = [`# поиск: ${arg}`, `HTTP ${status}`, ''].join('\n');
  const items = [...body.matchAll(/<item>([\s\S]*?)<\/item>/gi)].slice(0, 15);
  if (!items.length) output += 'нет результатов\n' + htmlToText(body).slice(0, 800);
  for (const [, item] of items) {
    const tag = (t) => {
      const m = item.match(new RegExp(`<${t}>([\\s\\S]*?)</${t}>`, 'i'));
      return m ? decodeEntities(m[1].replace(/^<!\[CDATA\[/, '').replace(/\]\]>$/, '')).trim() : '';
    };
    const link = tag('link');
    const title = htmlToText(tag('title'));
    const snippet = htmlToText(tag('description'));
    const date = tag('pubDate');
    output += `- ${title}\n  ${link}\n  ${date ? date + ' — ' : ''}${snippet}\n\n`;
  }
} else if (mode === 'fetch') {
  const { status, finalUrl, body } = await get(arg, 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8');
  const title = (body.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '').trim();
  output = [
    `# ${arg}`,
    `HTTP ${status}${finalUrl !== arg ? ' → ' + finalUrl : ''}`,
    title ? `title: ${decodeEntities(title)}` : '',
    `bytes: ${body.length}`,
    '',
    htmlToText(body),
  ].join('\n');
} else {
  output = 'usage: node tools/web.mjs search|fetch <arg> [outPath]';
}

if (outPath) writeFileSync(outPath, output, 'utf8');
else process.stdout.write(output);
