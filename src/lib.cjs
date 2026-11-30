const fs = require("fs");
const path = require("path");

const CYR = /[А-Яа-яЁё]/;
const B = "(?=[^А-Яа-яЁёA-Za-z]|$)";
const A = "(?:^|[^А-Яа-яЁёA-Za-z])";

const CODE_EXT = new Set([".tsx", ".jsx", ".ts", ".js", ".mjs", ".cjs", ".vue", ".svelte", ".astro", ".html", ".kt", ".kts", ".java", ".swift", ".rs", ".cs", ".py", ".dart"]);
const SKIP_DIRS = /[\\/](\.claude|\.agents|\.planning|\.specify|specs|node_modules|target|dist|build|out|\.git|vendor|coverage|__tests__|tests?|fixtures|mocks?)[\\/]/i;
const SKIP_FILES = /(^|[\\/])(CLAUDE|HANDOFF|AGENTS|MEMORY|DECISIONS|CONTEXT|PROMPT|NOTES|TODO)\.md$|\.(test|spec|stories)\.[a-z]+$/i;

function kind(file) {
  if (!file) return null;
  const f = String(file).replace(/\\/g, "/");
  if (SKIP_DIRS.test("/" + f) || SKIP_FILES.test(f)) return null;
  const ext = path.extname(f).toLowerCase();
  const base = path.basename(f).toLowerCase();
  if (CODE_EXT.has(ext)) return "code";
  if (ext === ".xml" && /\/res\/values/.test(f)) return "xml";
  if (ext === ".json" && (/(locale|i18n|lang|messages|_locales)/i.test(f) || base === "manifest.json" || base === "tauri.conf.json")) return "json";
  if (ext === ".md" || ext === ".mdx") return "doc";
  if (ext === ".txt" && /\/(fastlane|metadata|store|listing)\//i.test(f)) return "doc";
  return null;
}

const SKIP_LINE = /(^|[^\w.])(assert\w*!?|expect|describe|it|test)\s*\(|console\.(log|debug|info|warn|error|trace)|(^|[^\w])log::\w+|logger\.\w+|\bLog\.[diwve]\(|(info|warn|debug|trace|error|println|eprintln|dbg|panic|unreachable|todo)!\s*\(|tracing::/;
const DATA_BEFORE = /(===|!==|==|!=|\bcase|\bincludes\(|startsWith\(|endsWith\(|\bmatches!\(|=>\s*s\s*===)\s*$/;

function stripComment(line) {
  let q = null;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === "\\") i++;
      else if (c === q) q = null;
    } else if (c === '"' || c === "'" || c === "`") q = c;
    else if (c === "/" && line[i + 1] === "/" && (i === 0 || /\s/.test(line[i - 1]))) return line.slice(0, i);
  }
  return line;
}

function flat(s) {
  let prev;
  do {
    prev = s;
    s = s.replace(/\$?\{[^{}]*\}/g, "\u0001");
  } while (s !== prev);
  return s.replace(/\u0001/g, "{…}");
}

function codeStrings(raw) {
  if (/^\s*(\/\/|#(?!\[)|\*|\/\*|--)/.test(raw)) return [];
  if (SKIP_LINE.test(raw)) return [];
  let line = stripComment(raw);
  const out = [];
  line = line.replace(/>([^<>]*[А-Яа-яЁё][^<>]*)</g, (all, seg) => {
    const t = flat(seg).trim();
    if (/^\{[\s\S]*\}$/.test(seg.trim()) && t === "{…}") return all;
    if (!CYR.test(t) || /[;=]\s*$|^\s*[)}]/.test(t)) return all;
    out.push(t);
    return "><";
  });
  const lit = /(["'`])((?:\\.|(?!\1)[^\\])*)\1/g;
  let m;
  while ((m = lit.exec(line))) {
    if (!CYR.test(m[2])) continue;
    if (DATA_BEFORE.test(line.slice(Math.max(0, m.index - 16), m.index))) continue;
    out.push(flat(m[2]).replace(/\\n/g, " ").trim());
  }
  const rest = flat(line.replace(lit, " ")).replace(/<[^>]*>/g, "\n");
  for (const seg of rest.split("\n")) {
    const t = seg.trim();
    if (CYR.test(t) && !/^[\w.$]+\s*[:=(]/.test(t) && !/[;{}()=]/.test(t.replace(/\{…\}/g, ""))) out.push(t);
  }
  return out;
}

function extract(file, text) {
  const k = kind(file);
  if (!k || !CYR.test(text)) return [];
  if (k === "code" && /#\[test\]|\bassert(_eq|_ne)?!|\bmod tests\b/.test(text) && !/#\[cfg\(test\)\]/.test(text)) return [];
  const out = [];
  const lines = text.replace(/#\[cfg\(test\)\][\s\S]*$/, "").split(/\r?\n/);
  let fence = false;
  lines.forEach((line, i) => {
    if (k === "doc") {
      if (/^\s*```/.test(line)) return void (fence = !fence);
      if (fence || !CYR.test(line)) return;
      const t = line.replace(/`[^`]*`/g, "`…`").replace(/\]\([^)]*\)/g, "]").replace(/^\s*([-*>#|]+|\d+\.)\s*/, "").trim();
      if (CYR.test(t)) out.push({ line: i, text: t });
      return;
    }
    if (!CYR.test(line)) return;
    if (k === "xml") {
      for (const m of line.matchAll(/>([^<]*[А-Яа-яЁё][^<]*)</g)) out.push({ line: i, text: m[1].trim() });
      return;
    }
    if (k === "json") {
      for (const m of line.matchAll(/:\s*"((?:\\.|[^"\\])*[А-Яа-яЁё](?:\\.|[^"\\])*)"/g)) out.push({ line: i, text: m[1] });
      return;
    }
    for (const s of codeStrings(line)) if (CYR.test(s) && !CODE_LEAK.test(s)) out.push({ line: i, text: s });
  });
  return out;
}

const CODE_LEAK = /->|\s--\s|\$[A-Za-z_]|`|^return\s/;

const PHRASES = [
  [new RegExp(`^(Сейчас|Пока|Тут|Здесь)\\s+ничего${B}`, "i"), "Протокольное «Сейчас ничего…» — короткий факт: «Нет задач»"],
  [new RegExp(`^Ничего\\s+не\\s+(ждёт|ждет|происходит|делается|делаешь|делаете|в работе)${B}`, "i"), "Отрицание вместо факта («Ничего не ждёт…») — назови состояние"],
  [new RegExp(`^Нечего\\s`, "i"), "«Нечего…» — назови состояние коротко"],
  [/Что-то пошло не так/i, "«Что-то пошло не так» — назови причину и выход"],
  [/^(Ошибка|Внимание|Warning|Error)\s*[:!]/i, "Ярлык «Ошибка:» в начале — сразу суть"],
  [new RegExp(`${A}[Кк]\\s+[a-z]{3,}`), "Гибрид: русский предлог + английское слово («К merge»)"],
  [/(^|\s)(Ready|Done|Pending|Review|Merge|Merged|Draft|Submit|Cancel|Save|Settings|Loading|Error|Warning|Success|Failed|Open|Closed)(?=[\s.,:;!?]|$)/,"Английское слово в русской подписи — живое русское или устоявшийся термин"],
];

const STOP = [
  [new RegExp(`${A}(осуществл\\w*|производит(ся)?|имеет место)${B}`, "i"), "Действие названо существительным: «осуществляется», «производится»"],
  [new RegExp(`${A}(данн(ый|ая|ое|ого|ому|ом)|указанн(ый|ая|ое)|в целях|в случае если|при наличии|не представляется возможным|является|являются|имеется|в настоящ(ее|ий) (время|момент)|в данный момент)${B}`, "i"), "Канцелярит: «данный», «является», «в случае если»…"],
  [new RegExp(`${A}(успешно|пожалуйста|вы можете|ты можешь|просто|обратите внимание|уважаем\\w*)${B}`, "i"), "Пустое слово: «успешно», «пожалуйста», «просто», «можешь»"],
  [new RegExp(`${A}(ой|упс|увы)[,!.\\s]`, "i"), "«Ой», «упс» — назови проблему"],
];

const YO = "еще ее идет ждет живет берет учет придет найдет начнет пойдет подождет отчет счет зеленый черный желтый легкий тяжелый ошибется вернется включен сохранен подключен отключен разрешен запрещен".split(" ");
const YO_RE = new RegExp(`${A}(${YO.join("|")})${B}`, "i");

const EN_OK = new Set("git npm pnpm yarn adb ssh http https localhost wifi email cmd exe json yaml toml csv pdf png jpg svg url api cli id ok px utf mp3 mp4 zip ip dns tcp udp usb html css js ts sql".split(" "));

function check(text, opts = {}) {
  const issues = [];
  const add = (r) => issues.includes(r) || issues.push(r);
  const latin = new Set([...EN_OK, ...(opts.latin || []).map((w) => w.toLowerCase())]);
  if (/(^|[^.\w])\.\.\.(?!\w)|[А-Яа-яЁё]\.\.\./.test(text)) add("Многоточие — один знак «…»");
  if (/"[^"\s][^"]*"/.test(text) && CYR.test(text)) add("Кавычки «ёлочки», внутри „лапки“, не прямые \"\"");
  if (/[А-Яа-яЁё»)"%]\s+[-–]\s+[А-Яа-яЁё«("\d{]/.test(text)) add("Тире «—» с пробелами, не дефис");
  if (/\d(:\d\d)?\s?-\s?\d/.test(text) && !/\d{3,}-\d{2}-\d{2}|\d-[а-яё]/i.test(text)) add("Диапазон чисел — «–» без пробелов (10:00–19:00)");
  if (/\((а|ла|ев|ов|и|ы)\)/.test(text)) add("Склейка форм «(а)», «(ов)» — перестрой фразу или склоняй по числу");
  if (/^[А-ЯЁ][а-яё]+(ов|ев|ей|ач|ок|ек):\s*(\{[^}]*\}|\d+)\.?$/.test(text.trim())) add("«Слово: N» — склоняй по числу («5 задач»)");
  if (/!\s*$/.test(text) && text.length < 80) add("Восклицательный знак в подписи — обычно лишний");
  if (new RegExp(`[^.!?…«„(\\s]\\s+(Вы|Вас|Вам|Ваш[а-я]*)${B}`).test(text)) add("«вы» пишется строчными");
  if (YO_RE.test(text)) add(`Пиши «ё»: «${YO_RE.exec(text)[1]}»`);
  const tokens = text.split(/\s+/).filter(Boolean);
  const caps = tokens.filter((t) => /^[А-ЯЁ][а-яё]/.test(t));
  if (tokens.length >= 3 && tokens.length <= 6 && caps.length >= 3 && /^[А-ЯЁ]/.test(tokens[0]) && !/[.!?]/.test(text)) add("Заглавная только в начале, без Title Case");
  if (/[А-ЯЁ]{4,}\s+[А-ЯЁ]{2,}|^[А-ЯЁ]{5,}[!:]?$/.test(text)) add("КАПС в строке — регистр задаёт CSS");
  if (CYR.test(text) && !/(^|\s)--?[a-z]/.test(text)) {
    const en = (text.replace(/`[^`]*`|\{[^}]*\}|https?:\S+|\S+[./\\_:@]\S+/g, " ").match(/(^|[\s«(])([a-z]{3,})(?=[\s».,:;!?)]|$)/g) ?? [])
      .map((w) => w.trim().replace(/^[«(]/, ""))
      .filter((w) => !latin.has(w));
    if (en.length) add(`Латиница строчными: «${[...new Set(en)].join("», «")}» — живое русское слово или термин из словаря проекта`);
  }
  for (const [re, rule] of PHRASES) if (re.test(text.trim())) add(rule);
  for (const [re, rule] of STOP) if (re.test(text)) add(rule);
  if (opts.tone === "ты") {
    if (new RegExp(`${A}(вы|вас|вам|ваш[а-я]*)${B}`, "i").test(text)) add("Обращение на «ты», а здесь «вы»");
    if (new RegExp(`(^|[.!?…]\\s+)[А-ЯЁ][а-яё]+(йте|ите|ьте)${B}`).test(text)) add("Повелительное на «вы» при обращении на «ты»");
  }
  if (opts.tone === "вы") {
    if (new RegExp(`${A}(ты|тебя|тебе|тобой|твой|твоя|твоё|твои|твоих)${B}`, "i").test(text)) add("Обращение на «вы», а здесь «ты»");
  }
  return issues;
}

const UX = [
  [new RegExp(`${A}(можете|можешь|необходимо|следует|должн(ы|о|а|ен)|придётся|придется)${B}`, "i"), "UX: модальность вместо факта — назови действие или результат"],
  [new RegExp(`${A}(лучш(ий|ая|ее|ие|его|им|ем)|уникальн\\S*|инновацион\\S*|невероятн\\S*|потрясающ\\S*|мощн(ый|ая|ое|ые|ейш\\S*)|удобн(ый|ая|ое|ые)|идеальн\\S*|революц\\S*|молниеносн\\S*|лёгк(ий|ая|ое)|простейш\\S*|супер\\S*)${B}|в один клик`, "i"), "UX: оценка вместо факта — напиши, что делает"],
  [new RegExp(`${A}(производ|осуществл|выполня)[а-яё]*(ется|ются)${B}|${A}(происходит|выполняется)\\s+[а-яё]+(ние|ция|ка)${B}`, "i"), "UX: действие — глаголом («Синхронизируем», не «Происходит синхронизация»)"],
  [/^Не\s+[а-яё]+(йте|ите|ьте)(?=[\s.,!?:]|$)/, "UX: запрет вместо указания — скажи, что делать"],
  [new RegExp(`^(Нажмите|Нажми|Кликните|Кликни|Тапните|Тапни|Щёлкните|Щёлкни)${B}`, "i"), "UX: инструкция к элементу — назови действие («Обновить», не «Нажмите, чтобы обновить»)"],
  [/^(Внимание|Почти готово|Почти всё|Почти все|Успех|Ура|Отлично)\s*[!.]?$/i, "UX: пустой заголовок — скажи, что произошло"],
  [new RegExp(`^(К сожалению|Извините|Простите|Мы сожалеем)${B}`, "i"), "UX: вступление перед сутью — главное первым"],
  [new RegExp(`нельзя\\s+не${B}|${A}не\\s+(мог|могу|можешь|может|можете|могут|могли|смог\\S*)\\s+не${B}|невозможно\\s+не${B}`, "i"), "UX: двойное отрицание — скажи утверждением"],
  [/^(Неверный формат|Обязательное поле|Некорректн[а-яё]+( значение| формат| данные)?|Неверное значение)\.?$/i, "UX: валидация называет правило — дай совет («Проверь адрес: нужен вид …»)"],
];
const PASSIVE = new RegExp(`${A}(был[аои]?|будет|будут)\\s+[А-Яа-яЁё]+([аеёиоуыя]н[аоы]?|ён|ят|[ыи]т[аоы]?)${B}`, "i");
const PASSIVE_OK = /удал|замен|перезапис|заверш|остановлен|безвозвратн/i;

function ux(text, where = "code") {
  const t = String(text).trim();
  const issues = [];
  for (const [re, rule] of UX) if (re.test(t)) issues.push(rule);
  if (PASSIVE.test(t) && !PASSIVE_OK.test(t)) issues.push("UX: страдательный залог — назови, кто действует");
  const words = t.replace(/\{…\}/g, "X").split(/\s+/).filter(Boolean).length;
  const sentences = t.split(/(?<=[.!?…])\s+(?=[А-ЯЁA-Z«])/).length;
  if (where !== "doc" && (words > 20 || sentences > 2)) issues.push(`UX: ${words > 20 ? `${words} слов` : `${sentences} предложения`} в одной строке — одна строка, одна мысль`);
  return issues;
}

const toneOf = (t) => {
  const m = /ru-text:\s*(ты|вы)(?![а-яё])/i.exec(t);
  return m ? m[1].toLowerCase() : null;
};

function project(file) {
  const res = { tone: null, latin: [], root: null, agents: null };
  try {
    for (let d = path.dirname(path.resolve(file)); d && d !== path.dirname(d); d = path.dirname(d)) {
      const j = path.join(d, ".agents", "ru-text.json");
      const c = path.join(d, "AGENTS.md");
      const jOld = path.join(d, ".claude", "ru-text.json");
      const cOld = path.join(d, "CLAUDE.md");
      const cfgFile = fs.existsSync(j) ? j : fs.existsSync(jOld) ? jOld : null;
      const toneFile = fs.existsSync(c) ? c : fs.existsSync(cOld) ? cOld : null;
      if (!cfgFile && !toneFile && !fs.existsSync(path.join(d, ".git"))) continue;
      const cfg = cfgFile ? JSON.parse(fs.readFileSync(cfgFile, "utf8")) : {};
      const tone = cfg.tone === "ты" || cfg.tone === "вы" ? cfg.tone : toneFile ? toneOf(fs.readFileSync(toneFile, "utf8")) : null;
      return { ...res, ...cfg, tone, root: d, agents: toneFile };
    }
  } catch {}
  return res;
}

function bigEnough(items) {
  return items.length >= 3 || items.some((p) => p.text.split(/\s+/).length >= 3);
}

module.exports = { kind, extract, check, ux, project, bigEnough, CYR };
