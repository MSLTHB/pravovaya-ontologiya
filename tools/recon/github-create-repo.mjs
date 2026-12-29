// Создание репозитория на GitHub через API. Токен берётся из GITHUB_TOKEN (в консоль не выводится).
//   node tools/recon/github-create-repo.mjs <name> "<description>" [public|private]
const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
if (!token) {
  process.stdout.write('нет токена в GITHUB_TOKEN\n');
  process.exit(2);
}

const [name, description = '', visibility = 'public'] = process.argv.slice(2);
const headers = {
  authorization: `Bearer ${token}`,
  accept: 'application/vnd.github+json',
  'user-agent': 'ontology-agent',
  'x-github-api-version': '2022-11-28',
};

const res = await fetch('https://api.github.com/user/repos', {
  method: 'POST',
  headers: { ...headers, 'content-type': 'application/json' },
  body: JSON.stringify({
    name,
    description,
    private: visibility === 'private',
    has_issues: true,
    has_wiki: false,
    has_projects: false,
  }),
  signal: AbortSignal.timeout(30000),
});

if (res.ok) {
  const repo = await res.json();
  process.stdout.write(`создан: ${repo.html_url} (${repo.private ? 'приватный' : 'публичный'})\n`);
} else if (res.status === 422) {
  // Имя занято — показываем существующий и его видимость.
  const me = await (await fetch('https://api.github.com/user', { headers })).json();
  const existing = await fetch(`https://api.github.com/repos/${me.login}/${name}`, { headers });
  if (existing.ok) {
    const repo = await existing.json();
    process.stdout.write(`уже существует: ${repo.html_url} (${repo.private ? 'приватный' : 'публичный'})\n`);
  } else {
    process.stdout.write('422: имя занято, но репозиторий недоступен токену\n');
    process.exit(1);
  }
} else {
  const body = await res.text();
  process.stdout.write(`ошибка HTTP ${res.status}: ${body.slice(0, 300)}\n`);
  process.stdout.write(`scopes токена: ${res.headers.get('x-oauth-scopes') ?? '(не сообщены)'}\n`);
  process.exit(1);
}
