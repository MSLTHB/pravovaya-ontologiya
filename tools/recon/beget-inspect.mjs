// Разбор формы входа в панель Beget: какие поля и кнопки есть в разметке.
import { panelPage } from './beget.mjs';

const { cdp, page } = await panelPage();
try {
  await page.navigate('https://cp.beget.com/login', 3000);
  const info = await page.evalJs(`(() => {
    const inputs = [...document.querySelectorAll('input')].map(i => ({
      name: i.name, type: i.type, id: i.id, placeholder: i.placeholder,
      cls: String(i.className).slice(0, 60), visible: !!i.offsetParent, formId: i.form ? i.form.id : null,
    }));
    const forms = [...document.querySelectorAll('form')].map(f => ({ id: f.id, action: f.action, inputs: [...f.querySelectorAll('input')].map(i => i.name) }));
    const buttons = [...document.querySelectorAll('button')].map(b => ({ text: b.innerText.trim().slice(0, 40), type: b.type }));
    return { url: location.href, inputs, forms, buttons };
  })()`);
  process.stdout.write(JSON.stringify(info, null, 1).slice(0, 3000) + '\n');
} finally {
  await page.close();
  cdp.close();
}
