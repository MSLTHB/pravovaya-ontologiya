// Проверка публикации: статус последних сборок Actions (публичный API, без токена)
// и доступность живой страницы.
//   node tools/recon/github-status.mjs <owner/repo> [живой-URL]
const [repo, liveUrl = 'https://mslthb.github.io/pravovaya-ontologiya/'] = process.argv.slice(2);
if (!repo) {
  process.stdout.write('usage: github-status.mjs <owner/repo> [live-url]\n');
  process.exit(2);
}

const headers = { accept: 'application/vnd.github+json', 'user-agent': 'ontology-agent' };
const res = await fetch(`https://api.github.com/repos/${repo}/actions/runs?per_page=5`, {
  headers,
  signal: AbortSignal.timeout(30000),
});
if (!res.ok) {
  process.stdout.write(`API сборок: HTTP ${res.status}\n`);
} else {
  const data = await res.json();
  process.stdout.write(`последние сборки ${repo}:\n`);
  for (const run of data.workflow_runs ?? []) {
    process.stdout.write(
      `  #${run.run_number} ${run.name} · ${run.status}${run.conclusion ? '/' + run.conclusion : ''} · ${run.head_sha.slice(0, 7)} · ${run.html_url}\n`,
    );
  }
}

try {
  const page = await fetch(liveUrl, { headers: { 'user-agent': 'ontology-agent' }, signal: AbortSignal.timeout(30000) });
  const body = await page.text();
  const title = (body.match(/<title[^>]*>([\s\S]*?)<\/title>/i) ?? [])[1] ?? '';
  process.stdout.write(`\nживая страница ${liveUrl}: HTTP ${page.status}, ${body.length} байт\n`);
  process.stdout.write(`титул: ${title.trim()}\n`);
  const counts = {
    узлов: (body.match(/class="card"/g) ?? []).length,
    норм: (body.match(/норм: \d+/g) ?? []).join(', '),
    noindex: (body.match(/noindex/g) ?? []).length,
  };
  process.stdout.write(`карточек узлов: ${counts.узлов}; ${counts.норм}; упоминаний noindex: ${counts.noindex}\n`);
} catch (e) {
  process.stdout.write(`\nживая страница недоступна: ${e.message}\n`);
}
