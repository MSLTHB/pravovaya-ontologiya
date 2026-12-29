// Включение GitHub Pages в режиме «сборка через Actions».
//   GITHUB_TOKEN=... node tools/recon/github-enable-pages.mjs <owner/repo>
const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
if (!token) {
  process.stdout.write('нет токена в GITHUB_TOKEN\n');
  process.exit(2);
}
const repo = process.argv[2];
if (!repo || !repo.includes('/')) {
  process.stdout.write('usage: github-enable-pages.mjs <owner/repo>\n');
  process.exit(2);
}

const headers = {
  authorization: `Bearer ${token}`,
  accept: 'application/vnd.github+json',
  'user-agent': 'ontology-agent',
  'x-github-api-version': '2022-11-28',
  'content-type': 'application/json',
};

const res = await fetch(`https://api.github.com/repos/${repo}/pages`, {
  method: 'POST',
  headers,
  body: JSON.stringify({ build_type: 'workflow' }),
  signal: AbortSignal.timeout(30000),
});

if (res.ok || res.status === 201) {
  const data = await res.json();
  process.stdout.write(`Pages включён: ${data.html_url ?? '(адрес появится после первой сборки)'}\n`);
} else if (res.status === 409) {
  const cur = await (await fetch(`https://api.github.com/repos/${repo}/pages`, { headers })).json();
  process.stdout.write(`Pages уже настроен: ${cur.html_url ?? ''} (build_type: ${cur.build_type ?? '—'})\n`);
} else {
  const body = await res.text();
  process.stdout.write(`ошибка HTTP ${res.status}: ${body.slice(0, 300)}\n`);
  process.stdout.write(`scopes токена: ${res.headers.get('x-oauth-scopes') ?? '(не сообщены)'}\n`);
  process.exit(1);
}
