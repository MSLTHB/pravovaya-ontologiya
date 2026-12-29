// Печать хвоста лога упавшей сборки Actions (нужен токен: логи не публичны).
//   GITHUB_TOKEN=... node tools/recon/github-run-log.mjs <owner/repo> [run_id] [tailLines]
const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
if (!token) {
  process.stdout.write('нет токена в GITHUB_TOKEN\n');
  process.exit(2);
}
const [repo, runIdArg, tailArg] = process.argv.slice(2);
const tail = Number(tailArg ?? 60);
const headers = {
  authorization: `Bearer ${token}`,
  accept: 'application/vnd.github+json',
  'user-agent': 'ontology-agent',
  'x-github-api-version': '2022-11-28',
};

let runId = runIdArg;
if (!runId) {
  const runs = await (await fetch(`https://api.github.com/repos/${repo}/actions/runs?per_page=1`, { headers })).json();
  runId = runs.workflow_runs?.[0]?.id;
}
const jobs = await (await fetch(`https://api.github.com/repos/${repo}/actions/runs/${runId}/jobs`, { headers })).json();
for (const job of jobs.jobs ?? []) {
  if (!/failure/.test(job.conclusion ?? '')) continue;
  const res = await fetch(`https://api.github.com/repos/${repo}/actions/jobs/${job.id}/logs`, { headers, redirect: 'follow' });
  if (!res.ok) {
    process.stdout.write(`лог job ${job.id}: HTTP ${res.status}\n`);
    continue;
  }
  const text = await res.text();
  const lines = text.split(/\r?\n/);
  process.stdout.write(`=== лог job «${job.name}» (хвост ${tail} строк из ${lines.length}) ===\n`);
  process.stdout.write(lines.slice(-tail).join('\n') + '\n');
}
