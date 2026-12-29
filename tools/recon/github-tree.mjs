// Список файлов репозитория по данным API (публичный доступ) с фильтром по подстроке.
//   node tools/recon/github-tree.mjs <owner/repo> [фильтр]
const [repo, filter = ''] = process.argv.slice(2);
if (!repo) {
  process.stdout.write('usage: github-tree.mjs <owner/repo> [filter]\n');
  process.exit(2);
}
const headers = { accept: 'application/vnd.github+json', 'user-agent': 'ontology-agent' };
const info = await (await fetch(`https://api.github.com/repos/${repo}`, { headers })).json();
const branch = info.default_branch ?? 'main';
const tree = await (await fetch(`https://api.github.com/repos/${repo}/git/trees/${branch}?recursive=1`, { headers })).json();
if (!tree.tree) {
  process.stdout.write(`не удалось получить дерево: ${JSON.stringify(tree).slice(0, 200)}\n`);
  process.exit(1);
}
const paths = tree.tree.filter((t) => t.type === 'blob').map((t) => t.path);
const matched = filter ? paths.filter((p) => p.includes(filter)) : paths;
process.stdout.write(`файлов в ветке ${branch}: ${paths.length}; по фильтру «${filter}»: ${matched.length}\n`);
for (const p of matched.slice(0, 60)) process.stdout.write(`  ${p}\n`);
