// Найти, как панель Beget открывает файловый менеджер: разбор плитки и ссылок.
import { panelPage, ensureLogin } from './beget.mjs';

const { cdp, page } = await panelPage();
try {
  await ensureLogin(page);
  await page.navigate('https://cp.beget.com/main', 5000);
  const info = await page.evalJs(`(() => {
    const el = [...document.querySelectorAll('*')].find(e => e.children.length === 0 && (e.textContent || '').trim() === 'Файловый менеджер');
    const chain = [];
    if (el) {
      let p = el;
      for (let i = 0; i < 8 && p; i++) {
        chain.push({ tag: p.tagName, cls: String(p.className).slice(0, 80), attrs: [...p.attributes].map(a => a.name + '=' + String(a.value).slice(0, 120)).join(' '), html: p.outerHTML.slice(0, 400) });
        p = p.parentElement;
      }
    }
    const html = document.documentElement.innerHTML;
    const fileMentions = [...new Set((html.match(/[^"'\\s]*(?:file[-_]?manager|filemanager|файлов[^"'\\s]*)[^"'\\s]*/gi) || []).slice(0, 40))];
    return { chain, fileMentions };
  })()`);
  process.stdout.write('ЦЕПОЧКА:\n' + JSON.stringify(info.chain, null, 1) + '\n\nMENTIONS:\n' + info.fileMentions.join('\n') + '\n');
  // открыть новую вкладку и попробовать открыть файловый менеджер по клику в ней
  const tabs = await (await fetch('http://127.0.0.1:9333/json/list')).json();
  process.stdout.write('\nВКЛАДКИ:\n' + tabs.filter(t => t.type === 'page').map(t => `${t.url} · ${t.title}`).join('\n') + '\n');
} finally {
  await page.close();
  cdp.close();
}
