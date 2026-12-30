// Минимальный CDP-клиент без зависимостей: Node 22 + встроенный WebSocket + установленный
// Яндекс.Браузер (Chromium). Даёт настоящую выдачу Яндекса и JS-страницы (например, Wordstat).
//
// Запуск браузера отдельно: node tools/recon/browser.mjs launch [--headed]
// Печать страницы:          node tools/recon/browser.mjs page "<url>" <outFile> [--wait 4000]
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

export const PORT = 9333;
const BROWSER_CANDIDATES = [
  process.env.BROWSER_PATH,
  'C:/Program Files/Yandex/YandexBrowser/Application/browser.exe',
  'C:/Program Files (x86)/Yandex/YandexBrowser/Application/browser.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/opt/google/chrome/chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/snap/bin/chromium',
].filter(Boolean);
export const PROFILE_DIR = join(process.cwd(), '.browser-profile');

export function browserExe() {
  for (const p of BROWSER_CANDIDATES) if (existsSync(p)) return p;
  throw new Error('Яндекс.Браузер не найден: ' + BROWSER_CANDIDATES.join(', '));
}

async function isUp(port = PORT) {
  try {
    const r = await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(1500) });
    return r.ok;
  } catch {
    return false;
  }
}

export async function launch({ headed = false, port = PORT } = {}) {
  if (await isUp(port)) return { reused: true, port };
  mkdirSync(PROFILE_DIR, { recursive: true });
  const modes = headed ? ['--start-maximized'] : ['--headless=new', '--headless'];
  const exe = browserExe();
  // В Linux (CI GitHub Actions) Chrome запускается в контейнере без полноценного sandbox.
  const platformArgs = process.platform === 'linux' ? ['--no-sandbox', '--disable-dev-shm-usage'] : [];
  for (const mode of modes) {
    const args = [
      mode,
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${PROFILE_DIR}`,
      ...platformArgs,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--disable-background-networking',
      '--disable-features=Translate',
      'about:blank',
    ];
    spawn(exe, args, { detached: true, stdio: 'ignore' }).unref();
    for (let i = 0; i < 40; i++) {
      await sleep(500);
      if (await isUp(port)) return { reused: false, mode, port };
    }
  }
  throw new Error('браузер не поднялся на порту ' + port);
}

export class Cdp {
  constructor(port = PORT) {
    this.port = port;
    this.nextId = 1;
    this.pending = new Map();
    this.events = [];
    this.waiters = [];
  }

  async connect() {
    const v = await (await fetch(`http://127.0.0.1:${this.port}/json/version`)).json();
    this.ws = new WebSocket(v.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('message', (ev) => {
      let msg;
      try { msg = JSON.parse(typeof ev.data === 'string' ? ev.data : String(ev.data)); } catch { return; }
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
        return;
      }
      if (msg.method) {
        this.events.push(msg);
        for (const w of this.waiters.slice()) {
          if (w.method === msg.method) {
            this.waiters.splice(this.waiters.indexOf(w), 1);
            w.resolve(msg.params);
          }
        }
      }
    });
    return this;
  }

  send(method, params = {}, sessionId) {
    const id = this.nextId++;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify(payload));
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`CDP timeout: ${method}`));
        }
      }, 60000);
    });
  }

  waitEvent(method, timeout = 30000) {
    return new Promise((resolve, reject) => {
      const w = { method, resolve };
      this.waiters.push(w);
      setTimeout(() => {
        const i = this.waiters.indexOf(w);
        if (i >= 0) { this.waiters.splice(i, 1); reject(new Error('timeout waiting ' + method)); }
      }, timeout);
    });
  }

  /** Открывает новую вкладку и возвращает объект страницы. */
  async newPage() {
    const { targetId } = await this.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await this.send('Target.attachToTarget', { targetId, flatten: true });
    await this.send('Page.enable', {}, sessionId);
    await this.send('Runtime.enable', {}, sessionId);
    return {
      sessionId,
      targetId,
      navigate: async (url, waitMs = 3500) => {
        const loaded = this.waitEvent('Page.loadEventFired', 30000).catch(() => null);
        await this.send('Page.navigate', { url }, sessionId);
        await loaded;
        await sleep(waitMs);
      },
      evalJs: async (expression) => {
        const res = await this.send(
          'Runtime.evaluate',
          { expression, returnByValue: true, awaitPromise: true },
          sessionId,
        );
        if (res.exceptionDetails) {
          const d = res.exceptionDetails;
          throw new Error(
            d.exception?.description ?? d.text ?? 'ошибка в странице',
          );
        }
        return res.result?.value;
      },
      content: async () => {
        const res = await this.send(
          'Runtime.evaluate',
          { expression: 'document.documentElement.outerHTML', returnByValue: true },
          sessionId,
        );
        return res.result?.value ?? '';
      },
      close: async () => { await this.send('Target.closeTarget', { targetId }).catch(() => null); },
    };
  }

  close() { try { this.ws.close(); } catch { /* уже закрыт */ } }
}

// ---------- CLI ----------
const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop());
if (isMain) {
  const [cmd, ...rest] = process.argv.slice(2);
  if (cmd === 'launch') {
    const headed = rest.includes('--headed');
    const info = await launch({ headed });
    process.stdout.write(`browser: ${JSON.stringify(info)}\n`);
  } else if (cmd === 'page') {
    const [url, outPath] = rest;
    await launch({});
    const cdp = await new Cdp().connect();
    const page = await cdp.newPage();
    await page.navigate(url, 5000);
    const title = await page.evalJs('document.title');
    const text = await page.evalJs('document.body ? document.body.innerText : ""');
    mkdirSync(dirname(outPath), { recursive: true });
    writeFileSync(outPath, `# ${url}\ntitle: ${title}\n\n${text}`, 'utf8');
    await page.close();
    cdp.close();
    process.stdout.write(`saved ${outPath} (${(text ?? '').length} chars), title: ${title}\n`);
  } else {
    process.stdout.write('usage: browser.mjs launch [--headed] | page <url> <outFile>\n');
  }
}
