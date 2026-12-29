// Проверка делегирования домена через DNS-over-HTTPS (Google и Cloudflare).
//   node tools/deploy/dns-doh.mjs pravoponyatno.ru
const name = process.argv[2] ?? 'pravoponyatno.ru';

async function ask(provider, url, type) {
  try {
    const r = await fetch(url, { headers: { accept: 'application/dns-json' }, signal: AbortSignal.timeout(15000) });
    const j = await r.json();
    const answers = (j.Answer ?? []).map((a) => `type${a.type} ${a.data}`);
    return { provider, type, status: j.Status, answers };
  } catch (e) {
    return { provider, type, error: e.message };
  }
}

const checks = [
  ['google', `https://dns.google/resolve?name=${name}&type=NS`, 'NS'],
  ['google', `https://dns.google/resolve?name=${name}&type=A`, 'A'],
  ['google', `https://dns.google/resolve?name=www.${name}&type=A`, 'A(www)'],
  ['cloudflare', `https://cloudflare-dns.com/dns-query?name=${name}&type=NS&ct=application/dns-json`, 'NS'],
  ['cloudflare', `https://cloudflare-dns.com/dns-query?name=${name}&type=A&ct=application/dns-json`, 'A'],
];

for (const [provider, url, type] of checks) {
  const res = await ask(provider, url, type);
  const body = res.error ? 'ошибка: ' + res.error : `status=${res.status} ${res.answers.length ? res.answers.join('; ') : '(нет записей)'}`;
  process.stdout.write(`${provider.padEnd(11)} ${type.padEnd(6)} ${body}\n`);
}
