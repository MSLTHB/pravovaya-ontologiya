// Проверка занятости доменов: сначала RDAP реестра (если доступен), иначе DNS-эвристика —
// у зарегистрированного домена есть NS-записи, у свободного их нет.
//   node tools/recon/domain-check.mjs pravo-ponyatno sam-sebe-yurist ...
import { promises as dns } from 'node:dns';

const names = process.argv.slice(2);
if (!names.length) {
  process.stdout.write('usage: domain-check.mjs <имя-без-зоны> [...]\n');
  process.exit(2);
}

async function rdap(domain) {
  try {
    const r = await fetch(`https://rdap.tcinet.ru/domain/${domain}`, {
      headers: { accept: 'application/rdap+json, application/json', 'user-agent': 'ontology-agent' },
      signal: AbortSignal.timeout(12000),
    });
    if (r.status === 404) return 'свободен (RDAP)';
    if (r.status === 200) {
      const d = await r.json().catch(() => ({}));
      const created = (d.events ?? []).find((e) => /registration/i.test(e.eventAction))?.eventDate ?? '';
      return 'занят (RDAP' + (created ? `, создан ${created.slice(0, 10)}` : '') + ')';
    }
    return null;
  } catch {
    return null;
  }
}

async function dnsVerdict(domain) {
  try {
    const ns = await dns.resolveNs(domain);
    if (ns?.length) return `занят (NS: ${ns.slice(0, 2).join(', ')})`;
  } catch (e) {
    if (e.code === 'ENOTFOUND' || e.code === 'ENODATA') return 'похоже, свободен (нет NS)';
    return `не проверить (${e.code ?? e.message})`;
  }
  return 'похоже, свободен (нет NS)';
}

for (const name of names) {
  const lines = [];
  for (const domain of [`${name}.ru`, `${name}.рф`]) {
    const viaRdap = await rdap(domain);
    lines.push(`${domain} — ${viaRdap ?? (await dnsVerdict(domain))}`);
  }
  process.stdout.write(`${name.padEnd(22)} ${lines.join(' | ')}\n`);
  await new Promise((r) => setTimeout(r, 200));
}
