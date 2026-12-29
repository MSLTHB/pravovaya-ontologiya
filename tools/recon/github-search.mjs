// Поиск решений на GitHub через REST API (токен не обязателен, но ускоряет лимиты).
//   node tools/recon/github-search.mjs <outPath> "<запрос1>" "<запрос2>" ...
// Токен: переменная GITHUB_TOKEN или GH_TOKEN, если задана.
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const [outPath, ...queries] = process.argv.slice(2);
const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '';

const headers = {
  accept: 'application/vnd.github+json',
  'user-agent': 'ontologia-recon',
  'x-github-api-version': '2022-11-28',
};
if (token) headers.authorization = `Bearer ${token}`;

const out = [`# GitHub: поиск решений (${queries.length} запросов)`, token ? 'режим: с токеном' : 'режим: без токена (60 запросов/час)', ''];

for (const q of queries) {
  const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&sort=stars&order=desc&per_page=8`;
  try {
    const r = await fetch(url, { headers, signal: AbortSignal.timeout(30000) });
    if (!r.ok) {
      out.push(`## ${q} — HTTP ${r.status} ${r.status === 403 ? '(лимит исчерпан)' : ''}`);
      out.push((await r.text()).slice(0, 200));
      out.push('');
      continue;
    }
    const data = await r.json();
    out.push(`## ${q} — найдено ${data.total_count}`);
    for (const item of data.items ?? []) {
      const pushed = (item.pushed_at ?? '').slice(0, 10);
      out.push(
        `- ⭐${item.stargazers_count} ${item.full_name} (push ${pushed}, ${item.license?.spdx_id ?? 'без лицензии'})\n` +
        `  ${(item.description ?? '').slice(0, 160)}\n  ${item.html_url}`,
      );
    }
    out.push('');
    await new Promise((res) => setTimeout(res, 1200));
  } catch (e) {
    out.push(`## ${q} — ОШИБКА ${e.message}\n`);
  }
}

mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, out.join('\n'), 'utf8');
