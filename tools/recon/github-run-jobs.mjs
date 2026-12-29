// Диагностика упавшей сборки Actions: шаги и их результат (публичный API).
//   node tools/recon/github-run-jobs.mjs <owner/repo> [run_id]
const [repo, runId] = process.argv.slice(2);
if (!repo) {
  process.stdout.write('usage: github-run-jobs.mjs <owner/repo> [run_id]\n');
  process.exit(2);
}
const headers = { accept: 'application/vnd.github+json', 'user-agent': 'ontology-agent' };

let id = runId;
if (!id) {
  const runs = await (await fetch(`https://api.github.com/repos/${repo}/actions/runs?per_page=1`, { headers })).json();
  id = runs.workflow_runs?.[0]?.id;
}
if (!id) {
  process.stdout.write('не нашёл сборку\n');
  process.exit(1);
}

const jobs = await (await fetch(`https://api.github.com/repos/${repo}/actions/runs/${id}/jobs`, { headers })).json();
for (const job of jobs.jobs ?? []) {
  process.stdout.write(`job: ${job.name} — ${job.status}/${job.conclusion ?? ''}\n`);
  for (const step of job.steps ?? []) {
    process.stdout.write(`   ${step.number}. ${step.name} — ${step.status}/${step.conclusion ?? ''}\n`);
  }
}
process.stdout.write(`\nссылка: https://github.com/${repo}/actions/runs/${id}\n`);
