import fs from "node:fs";
import path from "node:path";

fs.mkdirSync("dist", { recursive: true });
for (const file of ["hook.mjs", "lib.cjs", "check.cjs"]) {
  fs.copyFileSync(path.join("src", file), path.join("dist", file));
}
