import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const result = spawnSync(
  process.execPath,
  [
    require.resolve("prisma/build/index.js"),
    "migrate",
    "deploy",
    "--schema",
    fileURLToPath(new URL("./prisma/schema.prisma", import.meta.url)),
  ],
  { stdio: "inherit", windowsHide: true },
);
if (result.error) console.error(result.error.message);
process.exit(result.status ?? 1);
