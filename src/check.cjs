const fs = require("fs");
const path = require("path");
const { kind, extract, check, ux, project } = require("./lib.cjs");

const args = process.argv.slice(2);

if (args[0] === "--ack") {
  const crypto = require("crypto");
  const pending = args[1];
  if (!pending || !/\.pending\.jsonl$/.test(pending) || !fs.existsSync(pending)) {
    console.log("Укажи путь очереди из сообщения хука: …/state/ru-text/<сессия>.pending.jsonl");
    process.exit(1);
  }
  const hash = (s) => crypto.createHash("sha1").update(String(s).replace(/\s+/g, " ").trim()).digest("hex").slice(0, 16);
  const rows = fs.readFileSync(pending, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  fs.appendFileSync(pending.replace(/\.pending\.jsonl$/, ".reviewed.jsonl"), rows.map((r) => JSON.stringify({ h: hash(r.text) })).join("\n") + "\n");
  fs.appendFileSync(path.join(path.dirname(pending), "journal.jsonl"), JSON.stringify({ at: new Date().toISOString(), ev: "ack", n: rows.length }) + "\n");
  console.log(`Отмечено вычитанными: ${rows.length}`);
  process.exit(0);
}
if (args[0] === "--approve") {
  const crypto = require("crypto");
  const os = require("os");
  const hash = (s) => crypto.createHash("sha1").update(String(s).replace(/\s+/g, " ").trim()).digest("hex").slice(0, 16);
  const texts = args.slice(1).map((s) => s.trim()).filter(Boolean);
  if (!texts.length) {
    console.log("Передай строки «стало» аргументами: --approve \"строка 1\" \"строка 2\"");
    process.exit(1);
  }
  const dir = path.join(os.homedir(), ".agents", "state", "ru-text");
  fs.mkdirSync(dir, { recursive: true });
  const at = Date.now();
  fs.appendFileSync(path.join(dir, "approved.jsonl"), texts.map((t) => JSON.stringify({ h: hash(t), at })).join("\n") + "\n");
  fs.appendFileSync(path.join(dir, "journal.jsonl"), JSON.stringify({ at: new Date().toISOString(), ev: "approve", n: texts.length }) + "\n");
  console.log(`Одобрено строк: ${texts.length}`);
  process.exit(0);
}

const all = args.includes("--all");
const files = args.filter((a) => !a.startsWith("--"));

function report(label, items, opts, where) {
  let n = 0;
  for (const it of items) {
    const issues = [...check(it.text, opts), ...ux(it.text, where)];
    if (!issues.length && !all) continue;
    n++;
    console.log(`${label}:${it.line + 1} | ${it.text}${issues.length ? `\n    → ${issues.join("\n    → ")}` : ""}`);
  }
  return n;
}

const plain = (text) => text.split(/\r?\n/).map((s, i) => ({ line: i, text: s.trim() })).filter((x) => /[А-Яа-яЁё]/.test(x.text));

if (!files.length || files[0] === "-") {
  report("stdin", plain(fs.readFileSync(0, "utf8")), project(path.join(process.cwd(), "x")), "code");
  process.exit(0);
}

let total = 0;
for (const f of files) {
  const abs = path.resolve(f);
  if (!fs.existsSync(abs)) continue;
  const text = fs.readFileSync(abs, "utf8");
  const items = kind(abs) ? extract(abs, text) : /\.(tsx?|jsx?|mjs|cjs|vue|svelte|rs|kt|kts|java|swift|cs|py|dart|json|xml)$/i.test(abs) ? [] : plain(text);
  total += report(path.relative(process.cwd(), abs) || f, items, project(abs), kind(abs) ?? "doc");
}
if (!total && !all) console.log("Механических нарушений и UX-подсказок нет. Стиль, смысл и термины смотрит агент ru-editor.");
