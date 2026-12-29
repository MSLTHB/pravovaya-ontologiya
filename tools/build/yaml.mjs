// Загрузчик YAML для сборки. Репозиторий остаётся без зависимостей: библиотека берётся
// из окружения (node_modules рядом или профиль DSH), а если её нет — понятная ошибка.
export async function loadYaml(text) {
  const candidates = [
    'yaml',
    'file:///C:/Users/Rus1Lik/.dsh/profiles/desktop/node_modules/yaml/dist/index.js',
  ];
  let lastError = null;
  for (const spec of candidates) {
    try {
      const mod = await import(spec);
      const yaml = mod.default ?? mod;
      if (yaml && typeof yaml.parse === 'function') return yaml.parse(text);
    } catch (e) {
      lastError = e;
    }
  }
  throw new Error(
    'не найден пакет yaml для разбора онтологии: установите его (npm i yaml) или укажите путь вручную. ' +
      (lastError ? 'Последняя ошибка: ' + lastError.message : ''),
  );
}
