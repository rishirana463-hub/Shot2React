import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import type { Browser } from "playwright";
import postcss from "postcss";
import tailwindcss from "tailwindcss";

export const previewHeaders = {
  "Content-Security-Policy": "sandbox allow-scripts",
  "X-DNS-Prefetch-Control": "off",
  "Referrer-Policy": "no-referrer",
};

export async function buildPreview(code: string) {
  const resolveDir = fileURLToPath(new URL(".", import.meta.url));
  const bundle = await build({
    stdin: {
      contents: `import {createRoot} from "react-dom/client";
        import App from "./App";
        createRoot(document.getElementById("root")).render(<App/>);`,
      resolveDir,
      loader: "jsx",
    },
    bundle: true,
    write: false,
    minify: true,
    platform: "browser",
    jsx: "automatic",
    logLevel: "silent",
    plugins: [
      {
        name: "isolated-component",
        setup(b) {
          b.onResolve({ filter: /^\.\/App$/ }, ({ importer }) =>
            importer === "<stdin>"
              ? { path: "App.tsx", namespace: "component" }
              : undefined,
          );
          b.onLoad({ filter: /.*/, namespace: "component" }, () => ({
            contents: code,
            loader: "tsx",
            resolveDir,
          }));
          b.onResolve({ filter: /.*/, namespace: "component" }, ({ path }) => {
            if (!["react", "react/jsx-runtime", "lucide-react"].includes(path))
              throw new Error("Unsupported preview import.");
            return undefined;
          });
        },
      },
    ],
  });
  const { css } = await postcss([
    tailwindcss({ content: [{ raw: code, extension: "tsx" }] }),
  ]).process("@tailwind base;@tailwind components;@tailwind utilities;", {
    from: undefined,
  });
  const script = bundle.outputFiles[0].text.replace(
    /<\/script/gi,
    "<\\/script",
  );
  const hash = createHash("sha256").update(script).digest("base64");
  const csp = `default-src 'none'; script-src 'sha256-${hash}'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="${csp}">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Component preview</title><style>${css.replace(/<\/style/gi, "<\\/style")}</style>
    </head><body><div id="root"></div><script>${script}</script></body></html>`;
}

// Forward only known browser diagnostics. Page-controlled strings can include
// source snippets, URLs or data that should never enter the repair prompt.
export class PreviewRuntimeError extends Error {
  constructor(error: Error) {
    const reason =
      /^(?:TypeError: )?(Cannot read properties of (?:undefined|null))\b/.exec(
        error.message,
      )?.[1];
    const kind = [
      "TypeError",
      "ReferenceError",
      "RangeError",
      "SyntaxError",
    ].includes(error.name)
      ? error.name
      : "Error";
    super(
      reason
        ? "TypeError: " + reason
        : kind + ": Component threw during render.",
    );
  }
}

export async function renderPreview(
  browser: Browser,
  html: string,
  viewport: { width: number; height: number },
) {
  const context = await browser.newContext({
    viewport,
    offline: true,
    // The CSP sandbox already denies service workers. Playwright's optional
    // registration shim itself throws on this opaque origin.
    acceptDownloads: false,
    reducedMotion: "reduce",
  });
  try {
    const url = "https://preview.invalid/";
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    await context.route("**/*", (route) => route.abort());
    await context.routeWebSocket("**/*", (socket) => socket.close());
    await context.route(
      url,
      (route) =>
        route.fulfill({
          headers: previewHeaders,
          contentType: "text/html",
          body: html,
        }),
      { times: 1 },
    );
    const crashed = new Promise<never>((_, reject) => {
      page.once("pageerror", (error) => reject(new PreviewRuntimeError(error)));
    });
    await Promise.race([
      crashed,
      page
        .goto(url)
        .then(() =>
          page.locator("#root > *").first().waitFor({ state: "attached" }),
        ),
    ]);
    return page;
  } catch (error) {
    await context.close();
    throw error;
  }
}
