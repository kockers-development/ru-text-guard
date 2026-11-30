const path = require("path");
const os = require("os");
const fs = require("fs");
const { spawnSync } = require("child_process");
const { check, extract } = require("../src/lib.cjs");

let fail = 0;
const ok = (cond, name) => {
  if (!cond) {
    fail++;
    console.log("FAIL " + name);
  }
};
const hits = (t, re) => check(t, { tone: "ты" }).some((i) => re.test(i));
const clean = (t) => check(t, { tone: "ты" }).length === 0;

ok(hits("Сейчас ничего в работе", /Протокольное/), "«Сейчас ничего в работе» ловится");
ok(hits("Ничего не ждёт ревью", /Отрицание/), "«Ничего не ждёт ревью» ловится");
ok(hits("К merge", /Гибрид/), "«К merge» ловится");
ok(hits("Ready к тесту", /Английское/), "«Ready к тесту» ловится");
ok(hits("Данные успешно сохранены...", /Многоточие/) && hits("Данные успешно сохранены...", /Пустое/), "многоточие и «успешно»");
ok(hits("Работаем с 10:00 - 19:00", /Диапазон/), "диапазон через дефис");
ok(hits("Попробуй еще раз", /ё/), "«еще» → «ещё»");
ok(hits("Загрузите файл", /Повелительное/), "повелительное на «вы»");
ok(hits("Задач: {n}", /Слово: N/), "«Задач: {n}» в Rust");
ok(hits("Нажми \"Сохранить\" - и всё", /Кавычки/) && hits("Нажми \"Сохранить\" - и всё", /Тире/), "прямые кавычки и дефис-тире");
ok(hits("Мои Задачи Сегодня", /Title Case/), "Title Case");
for (const t of ["Шаг выключен", "Фильтр сброшен", "Нет задач", "Можно вливать", "Простой режим", "Подключи Jira в мастере — здесь появятся твои задачи", "Обновлено в {…} · Jira читается раз в минуту", "5 задач", "MR без задачи в Jira", "Ждут твоего ревью · {…}"]) ok(clean(t), `чисто: «${t}» → ${check(t, { tone: "ты" }).join("; ")}`);

const { ux } = require("../src/lib.cjs");
const uxHit = (t, re) => ux(t).some((i) => re.test(i));
ok(uxHit("Вы можете проверить обновления", /модальность/), "UX: «можете»");
ok(uxHit("Мощный инструмент для сессий", /оценка/), "UX: реклама");
ok(uxHit("Происходит синхронизация", /глаголом/), "UX: «происходит синхронизация»");
ok(uxHit("Не используйте спецсимволы", /запрет/), "UX: запрет");
ok(uxHit("Нажмите, чтобы обновить", /инструкция/), "UX: «Нажмите»");
ok(uxHit("Внимание!", /пустой заголовок/), "UX: «Внимание!»");
ok(uxHit("К сожалению, не удалось подключиться", /вступление/), "UX: «К сожалению»");
ok(uxHit("Неверный формат", /валидация/), "UX: «Неверный формат»");
ok(uxHit("Настройки были изменены администратором", /страдательный/), "UX: страдательный");
ok(!uxHit("Файл будет удалён с диска", /страдательный/), "UX: «будет удалён» в подтверждении — норма");
for (const t of ["Можно вливать", "Готово", "Не удалось сохранить: нет доступа", "Ничего не найдено", "Скрыть можно из меню проекта", "Не удалять", "Сохранено", "Удалить сессию? Вернуть не получится"]) ok(ux(t).length === 0, `UX чисто: «${t}» → ${ux(t).join("; ")}`);
for (const t of ["Ничего не найдено", "Вернуться к Claude", "Последний: {n}", "Запуск claude --bg в папке проекта"]) ok(clean(t), `без ложной механики: «${t}» → ${check(t, { tone: "ты" }).join("; ")}`);

const ex = (f, code) => extract(f, code).map((x) => x.text);
ok(ex("a/src/X.kt", '    pending > 0 -> "Ждут: $days"').length === 0, "Kotlin-ветка when — не текст");
ok(ex("a/src/X.tsx", 'if (s === "В работе") return;').length === 0, "сравнение со статусом — не текст");
ok(ex("a/src/X.tsx", '  case "Открыто":').length === 0, "case — не текст");
ok(ex("a/src/x.rs", '    tracing::warn!("сбой опроса {e}");').length === 0, "tracing::warn! — лог");
ok(ex("a/src/x.rs", '    info!("сбой");').length === 0, "info! — лог");
ok(ex("a/src/X.tsx", '  console.error("сломалось");').length === 0, "console.error — лог");
ok(ex("a/src/X.tsx", "  foo(); // русский комментарий").length === 0, "хвостовой комментарий");
ok(ex("a/src/X.tsx", '  <button title="Открыть">Открыть в Jira</button>').length === 2, "JSX-текст и атрибут");
ok(ex("a/app/src/main/res/values/strings.xml", '<string name="a">Привет <b>мир</b></string>').length === 2, "XML: все сегменты");
ok(ex("a/src/x.rs", "#[cfg(test)]\nmod tests {\n  let a = \"Пётр Тестов\";\n}").length === 0, "Rust-тесты пропускаются");
ok(ex("a/CLAUDE.md", "Текст - тест").length === 0, "CLAUDE.md — служебный");
ok(ex("a/CONTRIBUTING.md", "Как помочь проекту").length === 1, "любой .md в репо — документ");

const hook = path.join(os.homedir(), ".agents", "legacy-hooks", "ru-text-guard.js");
const sid = "selftest-" + process.pid;
const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "ru-text-"));
fs.mkdirSync(path.join(cwd, ".git"));
const run = (o) => spawnSync(process.execPath, [hook], { input: JSON.stringify({ session_id: sid, cwd, ...o }), encoding: "utf8" }).stdout;
const deny = (command) => /deny/.test(run({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command } }));
ok(!deny("git commit -m \"$(cat <<'EOF'\nfix(ui): доска — MR по ветке\n\n- список MR в панели\n- доступ к docker\nEOF\n)\""), "многопунктовый коммит и «к docker» проходят");
ok(deny('git commit -am "поправил доску - осуществлена доработка"'), "-am с дефисом и канцеляритом — блок");
ok(deny('git -C repo commit -m "колонка к merge"'), "git -C … commit проверяется");
ok(!deny('git log main...HEAD -m "текст"'), "не коммит — не проверяется");

const f = path.join(cwd, "src", "Board.tsx");
run({ hook_event_name: "PostToolUse", tool_name: "Edit", tool_input: { file_path: f, old_string: "x", new_string: "<b>Закрыть</b>" } });
ok(!run({ hook_event_name: "Stop" }), "одно короткое слово — без остановки");
run({ hook_event_name: "PostToolUse", tool_name: "Edit", tool_input: { file_path: f, old_string: "x", new_string: '{ name: "К merge", empty: "Сейчас ничего в работе" }' } });
ok(/block/.test(run({ hook_event_name: "Stop" }) || ""), "очередь с нарушениями — остановка");
ok(!run({ hook_event_name: "Stop" }), "повторно не останавливает");
run({ hook_event_name: "PostToolUse", tool_name: "Agent", tool_input: { subagent_type: "ru-editor", prompt: "Вычитай Board.tsx" }, tool_response: "| Board.tsx:1 | К merge | Можно вливать | словарь |" });
run({ hook_event_name: "PostToolUse", tool_name: "Edit", tool_input: { file_path: f, old_string: "x", new_string: '{ name: "Можно вливать", empty: "Нет задач" }' } });
ok(!run({ hook_event_name: "Stop" }), "после вычитки правки по таблице не останавливают");
const g = path.join(cwd, "src", "Other.tsx");
run({ hook_event_name: "PostToolUse", tool_name: "Edit", tool_input: { file_path: g, old_string: "x", new_string: '<p>Здесь появятся задачи из Jira, когда подключишь доступ</p>' } });
ok(/block/.test(run({ hook_event_name: "Stop" }) || ""), "новый экран после вычитки другого — снова в очереди");

const sid2 = sid + "-b";
const run2 = (o) => spawnSync(process.execPath, [hook], { input: JSON.stringify({ session_id: sid2, cwd, ...o }), encoding: "utf8" }).stdout;
const h = path.join(cwd, "src", "Moved.tsx");
const moved = run2({ hook_event_name: "PostToolUse", tool_name: "Edit", tool_input: { file_path: h, old_string: '<button title="Удалить сессию насовсем - без копии">', new_string: '<button data-tip="Удалить сессию насовсем - без копии">' } });
ok(!moved, "текст не изменился, сменился атрибут — не новая строка");
const outside = fs.mkdtempSync(path.join(os.tmpdir(), "ru-text-out-"));
const loose = run2({ hook_event_name: "PostToolUse", tool_name: "Write", tool_input: { file_path: path.join(outside, "prune.cjs"), content: 'const a = ["Сортировка", "Снять выбор", "Удалить сессию"];' } });
ok(!loose, "скрипт вне репозитория — не интерфейс");
ok(!run2({ hook_event_name: "Stop" }), "после переноса и скрипта — без остановки");

for (const s of [sid, sid2]) for (const ext of ["pending.jsonl", "reviewed.jsonl", "meta.json"]) fs.rmSync(path.join(os.homedir(), ".agents", "state", "ru-text", `${s}.${ext}`), { force: true });
fs.rmSync(cwd, { recursive: true, force: true });
fs.rmSync(outside, { recursive: true, force: true });
console.log(fail ? `Провалено: ${fail}` : "ru-text: все проверки прошли");
process.exit(fail ? 1 : 0);
