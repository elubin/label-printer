import { access } from "node:fs/promises";
import { constants } from "node:fs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

for (const file of ["src/index.js", "src/health.js", "src/cups-info.js"]) {
  await execFileAsync("node", ["--check", file]);
}

await access("drivers/Linux-driver-2054n_v4.deb", constants.R_OK);
console.log("smoke ok");