import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { evaluateWorkspace } from "../src/hook.mjs";

test("evaluateWorkspace detects mechanical Russian issues in git diff", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ru-text-guard-test-"));
  try {
    execFileSync("git", ["init"], { cwd: dir, stdio: "ignore" });
    execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: dir, stdio: "ignore" });
    execFileSync("git", ["config", "user.name", "Test"], { cwd: dir, stdio: "ignore" });
    fs.writeFileSync(path.join(dir, "AGENTS.md"), "ru-text: ты\n", "utf8");
    fs.writeFileSync(path.join(dir, "app.js"), "export const title = 'Ok';\n", "utf8");
    execFileSync("git", ["add", "."], { cwd: dir, stdio: "ignore" });
    execFileSync("git", ["commit", "-m", "init"], { cwd: dir, stdio: "ignore" });

    assert.equal(evaluateWorkspace(dir), null);

    fs.writeFileSync(
      path.join(dir, "app.js"),
      "export const title = 'Загрузка...';\nexport const msg = 'Вы можете сохранить сейчас';\n",
      "utf8",
    );
    const notice = evaluateWorkspace(dir);
    assert.ok(notice);
    assert.match(notice, /ru-text-guard:/);
    assert.match(notice, /app\.js/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
