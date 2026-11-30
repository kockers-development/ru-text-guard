import { createRequire } from "node:module";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

const require = createRequire(import.meta.url);
const lib = require("./lib.cjs");
const { kind, extract, check, ux, project, bigEnough, CYR } = lib;

const STATE_DIRS = [
  process.env.ANTIGRAVITY_PLUGIN_DATA || path.join(os.homedir(), ".gemini", "antigravity", "plugin_data", "ru-text-guard"),
  path.join(os.homedir(), ".agents", "state", "ru-text"),
];

const norm = (s) => String(s).replace(/\s+/g, " ").trim();
const hash = (s) => crypto.createHash("sha1").update(norm(s)).digest("hex").slice(0, 16);

function readApproved() {
  const recent = Date.now() - 3 * 24 * 3600 * 1000;
  const set = new Set();
  for (const dir of STATE_DIRS) {
    try {
      const rows = fs.readFileSync(path.join(dir, "approved.jsonl"), "utf8").split("\n").filter(Boolean);
      for (const row of rows) {
        try {
          const item = JSON.parse(row);
          if ((!item.at || item.at > recent) && item.h) set.add(item.h);
        } catch {}
      }
    } catch {}
  }
  return set;
}

function onlyNew(filePath, added, removed) {
  const had = new Set(extract(filePath, removed).map((it) => norm(it.text)));
  return extract(filePath, added).filter((it) => !had.has(norm(it.text)));
}

function gitAdded(cwd) {
  try {
    const root = execFileSync("git", ["-C", cwd, "rev-parse", "--show-toplevel"], {
      encoding: "utf8",
      timeout: 3000,
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    const diff = execFileSync("git", ["-C", root, "diff", "HEAD", "-U0", "--no-color", "--no-ext-diff"], {
      encoding: "utf8",
      timeout: 4000,
      maxBuffer: 8 << 20,
      stdio: ["ignore", "pipe", "ignore"],
    });
    const res = [];
    let cur = null;
    let buf = [];
    let gone = [];
    const flush = () => {
      if (cur && buf.length) {
        for (const it of onlyNew(cur, buf.join("\n"), gone.join("\n"))) {
          res.push({ file: cur, text: it.text });
        }
      }
      buf = [];
      gone = [];
    };
    for (const line of diff.split("\n")) {
      if (line.startsWith("diff --git ")) flush();
      else if (line.startsWith("+++ ")) {
        const rel = line.slice(4).replace(/^b\//, "");
        cur = rel === "/dev/null" ? null : path.join(root, rel);
        if (cur && (!kind(cur) || kind(cur) === "doc")) cur = null;
      } else if (line.startsWith("--- ")) continue;
      else if (cur && line.startsWith("+")) buf.push(line.slice(1));
      else if (cur && line.startsWith("-")) gone.push(line.slice(1));
    }
    flush();
    return res;
  } catch {
    return [];
  }
}

export function evaluateWorkspace(cwd) {
  if (!cwd) return null;
  const approved = readApproved();
  const pending = gitAdded(cwd).filter((item) => {
    if (!CYR.test(item.text)) return false;
    const pr = project(item.file);
    return Boolean(pr.root) && !approved.has(hash(item.text));
  });
  if (!pending.length) return null;

  const mech = [];
  const hints = [];
  for (const item of pending) {
    const pr = project(item.file);
    const issues = check(item.text, { tone: pr.tone, latin: pr.latin });
    if (issues.length) mech.push(`${path.basename(item.file)}: «${item.text.slice(0, 70)}» → ${issues.join("; ")}`);
    const soft = ux(item.text, kind(item.file));
    if (soft.length) hints.push(`${path.basename(item.file)}: «${item.text.slice(0, 60)}» → ${soft.join("; ")}`);
  }

  if (!mech.length && !bigEnough(pending)) return null;

  const files = [...new Set(pending.map((p) => path.basename(p.file)))];
  const lines = [
    `ru-text-guard: в git diff ${pending.length} новых русских строк (${files.slice(0, 4).join(", ")}${files.length > 4 ? "…" : ""}).`,
  ];
  if (mech.length) {
    lines.push("Механические нарушения (исправь по скиллу ru-text):", ...mech.slice(0, 6).map((x) => `- ${x}`));
  }
  if (hints.length) {
    lines.push("UX-подсказки:", ...hints.slice(0, 3).map((x) => `- ${x}`));
  }
  lines.push("Если это UI-текст для пользователей — перед завершением вычитай его через субагента ru-editor (или скилл ru-text) и отметь строки через check.cjs --approve.");
  return lines.join("\n");
}

function readStdin() {
  try {
    return JSON.parse(fs.readFileSync(0, "utf8"));
  } catch {
    return {};
  }
}

function main() {
  const payload = readStdin();
  const cwd = payload.cwd || payload.workspacePath || (Array.isArray(payload.workspacePaths) ? payload.workspacePaths[0] : "") || process.cwd();
  const notice = evaluateWorkspace(cwd);
  if (!notice) {
    process.stdout.write("{}");
    return;
  }
  process.stdout.write(JSON.stringify({
    injectSteps: [{ systemMessage: { systemMessage: notice } }],
  }));
}

if (process.argv[2] === "pre-invocation") {
  main();
}
