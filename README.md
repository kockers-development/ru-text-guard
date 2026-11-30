<div align="center">
  <img src="assets/logo.svg" width="84" height="84" alt="Ru Text Guard" />
  <h1>Ru Text Guard</h1>
  <p>Хук, субагент и скиллы для Antigravity и CLI-агентов: проверяет русские тексты интерфейса, ошибки, README и коммиты на грамотность, типографику и живой UX-язык.</p>

  <p>
    <a href="https://github.com/kockers-development/ru-text-guard/releases"><img src="https://img.shields.io/github/v/release/kockers-development/ru-text-guard?style=flat-square&color=3d8bff" alt="Release" /></a>
    <img src="https://img.shields.io/badge/Node.js-20%2B-5fc98a?style=flat-square" alt="Node.js 20+" />
    <img src="https://img.shields.io/badge/license-MIT-a8a8af?style=flat-square" alt="MIT License" />
  </p>
</div>

---

## Что умеет

- **Хук `PreInvocation`** — перед каждым шагом проверяет новые русские строки в `git diff HEAD` и сразу ловит механику: `...` вместо `…`, дефис вместо тире `—`, кавычки `"..."` вместо `«…»`, «е» вместо «ё», канцелярит, гибриды («К merge») и несовпадение обращения («ты» / «вы»).
- **Скиллы `ru-text` и `nickture-text-ru`** — правила UX-копирайтинга для кнопок, пустых состояний, ошибок, тултипов, форм, документации и словарь терминов разработки.
- **Субагент `ru-editor`** — вычитывает новые строки из кода и возвращает готовую таблицу правок «Было → Стало → Правило».
- **Кросс-агентность** — установщик ставит плагин в `~/.gemini/config/plugins/ru-text-guard`, а скиллы и CLI `check.cjs` дублирует в `~/.agents/`, чтобы ими могли пользоваться любые агенты (Antigravity, Kimi Code CLI, Claude Code).

## Требования

- **Node.js 20+**
- **Git**

## Установка в одну команду

### Windows (PowerShell)

```powershell
irm https://raw.githubusercontent.com/kockers-development/ru-text-guard/main/scripts/install.ps1 | iex
```

### macOS / Linux

```sh
curl -fsSL https://raw.githubusercontent.com/kockers-development/ru-text-guard/main/scripts/install.sh | sh
```

После установки перезапусти Antigravity — плагин заработает автоматически. Повторный запуск команды обновляет плагин и скиллы до последней версии.

## Настройка в проекте

Добавь одну строку в `AGENTS.md` (или `CLAUDE.md`) в корне проекта:

```markdown
ru-text: ты
```

или `ru-text: вы`.

Для тонкой настройки (список разрешённой латиницы строчными) можно создать `.agents/ru-text.json`:

```json
{
  "tone": "ты",
  "latin": ["docker", "schtasks"]
}
```

## Использование

1. **Автоматически:** при правках кода с русскими строками хук сам подскажет механические ошибки и напомнит вычитать крупные UI-изменения через субагента `ru-editor`.
2. **Вручную из терминала:**

```sh
node ~/.agents/tools/ru-text/check.cjs --all src/App.tsx
```

3. **Отметить строки вычитанными** (после ревью):

```sh
node ~/.agents/tools/ru-text/check.cjs --approve "Сохранено" "Задач нет"
```

## Разработка и проверка

```sh
npm run build
npm test
```

## Лицензия

[MIT](LICENSE)
