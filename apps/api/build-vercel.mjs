import { build } from "esbuild";
import { fileURLToPath } from "node:url";

// Bundle workspace TypeScript before Vercel traces the Node function.
// Native dependencies (sharp, argon2, esbuild) stay in node_modules.
await build({
  absWorkingDir: fileURLToPath(new URL(".", import.meta.url)),
  entryPoints: ["src/vercel.ts"],
  outfile: "../web/.server/handler.mjs",
  platform: "node",
  format: "esm",
  target: "node22",
  bundle: true,
  packages: "external",
  alias: { "@shot2react/shared": "../../packages/shared/src/index.ts" },
});
