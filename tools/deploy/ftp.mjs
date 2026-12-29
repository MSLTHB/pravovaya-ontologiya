// Минимальный FTP-клиент на голых сокетах Node (без зависимостей) — для заливки статики
// на виртуальный хостинг. Поддерживает пассивный режим, загрузку файлов и каталогов.
//
//   FTP_HOST=... FTP_USER=... FTP_PASS=... node tools/deploy/ftp.mjs test
//   FTP_HOST=... FTP_USER=... FTP_PASS=... node tools/deploy/ftp.mjs list <путь>
//   FTP_HOST=... FTP_USER=... FTP_PASS=... node tools/deploy/ftp.mjs upload <локальнаяПапка> <удалённыйПуть>
import { createConnection } from 'node:net';
import { readdirSync, statSync, readFileSync } from 'node:fs';
import { join, relative, posix } from 'node:path';

const HOST = process.env.FTP_HOST;
const USER = process.env.FTP_USER;
const PASS = process.env.FTP_PASS;
if (!HOST || !USER || !PASS) {
  process.stdout.write('нужны FTP_HOST, FTP_USER, FTP_PASS\n');
  process.exit(2);
}

class Ftp {
  constructor() { this.buf = ''; this.lines = []; this.waiters = []; this.data = null; }

  async connect() {
    this.sock = createConnection({ host: HOST, port: 21 });
    this.sock.setEncoding('utf8');
    this.sock.on('data', (chunk) => {
      this.buf += chunk;
      let idx;
      while ((idx = this.buf.indexOf('\r\n')) >= 0) {
        const line = this.buf.slice(0, idx);
        this.buf = this.buf.slice(idx + 2);
        // многострочные ответы: "123-..." до строки "123 ..."
        if (/^\d{3}-/.test(line)) { this.multiline = line.slice(0, 3); continue; }
        if (this.multiline && line.startsWith(this.multiline + ' ')) this.multiline = null;
        if (this.multiline) continue;
        const w = this.waiters.shift();
        if (w) w(line); else this.lines.push(line);
      }
    });
    await new Promise((res, rej) => { this.sock.once('connect', res); this.sock.once('error', rej); });
    const greet = await this.read();
    if (!greet.startsWith('220')) throw new Error('приветствие: ' + greet);
    return greet;
  }

  read(timeout = 20000) {
    if (this.lines.length) return Promise.resolve(this.lines.shift());
    return new Promise((res, rej) => {
      const t = setTimeout(() => rej(new Error('таймаут ожидания ответа FTP')), timeout);
      this.waiters.push((line) => { clearTimeout(t); res(line); });
    });
  }

  async cmd(text, expect) {
    this.sock.write(text + '\r\n');
    const line = await this.read();
    if (expect && !line.startsWith(expect)) throw new Error(`${text} → ${line}`);
    return line;
  }

  async login() {
    await this.cmd('USER ' + USER, '331');
    await this.cmd('PASS ' + PASS, '230');
    await this.cmd('TYPE I', '200');
  }

  async pasv() {
    const line = await this.cmd('PASV', '227');
    const m = line.match(/\((\d+),(\d+),(\d+),(\d+),(\d+),(\d+)\)/);
    if (!m) throw new Error('не разобрал PASV: ' + line);
    const host = `${m[1]}.${m[2]}.${m[3]}.${m[4]}`;
    const port = Number(m[5]) * 256 + Number(m[6]);
    return { host, port };
  }

  async openData() {
    const { host, port } = await this.pasv();
    const sock = createConnection({ host, port });
    await new Promise((res, rej) => { sock.once('connect', res); sock.once('error', rej); });
    return sock;
  }

  async list(path = '') {
    const sock = await this.openData();
    const first = await this.cmd('LIST ' + path);
    let out = '';
    sock.setEncoding('utf8');
    sock.on('data', (c) => { out += c; });
    await new Promise((res) => sock.on('end', res));
    await this.read();
    return out;
  }

  async mkdir(path) {
    this.sock.write('MKD ' + path + '\r\n');
    const line = await this.read();
    return line; // 257 или 550 (уже есть)
  }

  async cwd(path) { return this.cmd('CWD ' + path, '250'); }

  async stor(remotePath, buffer) {
    const sock = await this.openData();
    await this.cmd('STOR ' + remotePath, '150');
    await new Promise((res, rej) => {
      sock.end(buffer, () => res());
      sock.once('error', rej);
    });
    const done = await this.read(60000);
    return done;
  }

  async quit() { try { this.sock.write('QUIT\r\n'); this.sock.end(); } catch { /* уже закрыт */ } }

  async dele(path) {
    this.sock.write('DELE ' + path + '\r\n');
    return this.read();
  }

  async rename(from, to) {
    this.sock.write('RNFR ' + from + '\r\n');
    const first = await this.read();
    if (!first.startsWith('350')) return first;
    this.sock.write('RNTO ' + to + '\r\n');
    return this.read();
  }
}

function walk(dir, base = dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) out.push(...walk(p, base));
    else out.push({ local: p, rel: relative(base, p).split('\\').join('/'), size: st.size });
  }
  return out;
}

const [cmd, a1, a2] = process.argv.slice(2);
const ftp = new Ftp();
await ftp.connect();
await ftp.login();
process.stdout.write(`вход выполнен: ${USER}@${HOST}\n`);

if (cmd === 'test') {
  const root = await ftp.list();
  process.stdout.write('--- корень аккаунта ---\n' + root.split('\n').filter(Boolean).slice(0, 30).join('\n') + '\n');
  const site = await ftp.list('/pravoponyatno.ru/public_html');
  process.stdout.write('--- каталог сайта ---\n' + (site.split('\n').filter(Boolean).join('\n') || '(пусто)') + '\n');
} else if (cmd === 'list') {
  process.stdout.write(await ftp.list(a1));
} else if (cmd === 'dele') {
  process.stdout.write(await ftp.dele(a1) + '\n');
} else if (cmd === 'rename') {
  process.stdout.write(await ftp.rename(a1, a2) + '\n');
} else if (cmd === 'upload') {
  const files = walk(a1);
  process.stdout.write(`файлов к заливке: ${files.length}\n`);
  const dirs = [...new Set(files.map((f) => posix.dirname(f.rel)))].filter((d) => d && d !== '.');
  for (const d of dirs) {
    const parts = d.split('/');
    let cur = a2;
    for (const part of parts) {
      cur = posix.join(cur, part);
      await ftp.mkdir(cur);
    }
  }
  let ok = 0;
  for (const f of files) {
    const remote = posix.join(a2, f.rel);
    const res = await ftp.stor(remote, readFileSync(f.local));
    if (!res.startsWith('226')) throw new Error(`ошибка заливки ${remote}: ${res}`);
    ok++;
  }
  process.stdout.write(`загружено файлов: ${ok}\n`);
}

await ftp.quit();
