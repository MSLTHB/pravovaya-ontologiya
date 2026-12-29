// Общая логика работы с настоящей выдачей Яндекса (через CDP и свой браузер).

export const YANDEX_EXTRACT = String.raw`(() => {
  const txt = (el) => (el && el.innerText ? el.innerText.replace(/\s+/g, ' ').trim() : '');
  const isAd = (u) => /yabs\.yandex\.ru|an\.yandex\.ru|adfox|direct\.yandex|yandex\.ru\/ads/i.test(u);
  const rows = [];
  const seen = new Set();
  for (const li of document.querySelectorAll('li.serp-item, .serp-item, .serp-list__item')) {
    const a = li.querySelector('a.OrganicTitle-Link, a.Link_theme_normal, a.organic__url, a[href^="http"]');
    if (!a) continue;
    const url = a.href;
    if (seen.has(url)) continue;
    seen.add(url);
    const titleEl = li.querySelector('.OrganicTitle-LinkText, .OrganicTitle, h2');
    const snippetEl = li.querySelector('.OrganicTextContentSpan, .OrganicText, .text-container');
    let host = '';
    try { host = new URL(url).hostname.replace(/^www\./, ''); } catch (e) { host = ''; }
    rows.push({
      url,
      host,
      ad: isAd(url),
      title: (txt(titleEl) || txt(a)).slice(0, 220),
      snippet: txt(snippetEl).slice(0, 400),
    });
  }
  const related = [...document.querySelectorAll('.RelatedSearches a, .MiniSuggest-Item, .serp-adv__found')]
    .map((e) => txt(e)).filter(Boolean).slice(0, 25);
  const body = document.body ? document.body.innerText : '';
  return {
    captcha: /showcaptcha|Подтвердите, что запросы отправляли вы|Ой!|Are you a robot/i.test(body),
    quickAnswer: /Быстрый ответ|Ответ ИИ/i.test(body),
    title: document.title,
    url: location.href,
    found: rows.length,
    ads: rows.filter((r) => r.ad).length,
    organic: rows.filter((r) => !r.ad),
    related,
  };
})()`;

export async function yandexQuery(page, query, { lr = '213', pause = 4000 } = {}) {
  const url = `https://yandex.ru/search/?text=${encodeURIComponent(query)}&lr=${lr}`;
  await page.navigate(url, pause);
  const data = await page.evalJs(YANDEX_EXTRACT);
  return { query, ...data };
}
