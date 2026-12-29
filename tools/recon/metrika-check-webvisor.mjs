// Проверка состояния Вебвизора и кода счётчика после сохранения настроек.
import { launch, Cdp } from './browser.mjs';

const ID = 116326037;
await launch({});
const cdp = await new Cdp().connect();
const page = await cdp.newPage();
try {
  await page.navigate(`https://metrika.yandex.ru/settings?id=${ID}&tab=common`, 7000);
  const info = await page.evalJs(`(() => {
    const texts = [...document.querySelectorAll('*')].filter(e => e.children.length === 0 && e.textContent.includes('Вебвизор, карта'));
    const boxes = texts.map(n => {
      let p = n;
      for (let i = 0; i < 7 && p; i++) {
        const cb = p.querySelector && p.querySelector('input[type=checkbox]');
        if (cb) return { text: n.textContent.slice(0, 60), checked: cb.checked };
        p = p.parentElement;
      }
      return { text: n.textContent.slice(0, 60), checked: 'не найден' };
    });
    const all = document.body.innerText;
    const i = all.indexOf('Yandex.Metrika counter');
    const code = i >= 0 ? all.slice(i, i + 1400) : '';
    return { boxes, code };
  })()`);
  process.stdout.write('Вебвизор: ' + JSON.stringify(info.boxes) + '\n\nКОД:\n' + info.code.slice(0, 1200) + '\n');
} finally {
  await page.close();
  cdp.close();
}
