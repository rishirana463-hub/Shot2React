import { createRequire } from "node:module";
import { dirname, join, posix } from "node:path";
import * as parser from "@typescript-eslint/parser";
import { Linter } from "eslint";
import { build, type Loader } from "esbuild";
import ts from "typescript";
import { validateCode, validateModule } from "./validator.js";

const lint = new Linter();
const lintConfig: Linter.Config = {
  files: ["**/*.{js,ts,jsx,tsx}"],
  languageOptions: { parser },
  rules: {
    "no-compare-neg-zero": "error",
    "no-const-assign": "error",
    "no-constant-condition": "error",
    "no-dupe-keys": "error",
    "no-func-assign": "error",
    "no-import-assign": "error",
    "no-unreachable": "error",
    "no-unsafe-finally": "error",
    "use-isnan": "error",
  },
};

type Resolve = (id: string, importer: string) => string;

function moduleResolver(
  files: Map<string, string>,
  typescript: boolean,
): Resolve {
  const extensions = typescript ? [".ts", ".tsx"] : [".js", ".jsx"];
  return (id, importer) => {
    if (/^\.\.?\//.test(id) && !/\.tsx?$/.test(id)) {
      const base = posix.join(posix.dirname(importer), id);
      for (const suffix of ["", ...extensions]) {
        const path = base + suffix;
        if (files.has(path)) return path;
      }
    }
    throw new Error(
      `Cannot import "${id}" from ${importer}. Use a relative project path, react or lucide-react.`,
    );
  };
}

// Trusted declaration files are the only disk inputs to the virtual compiler.
// Never delegate generated paths, references or module lookups to ts.sys.
const requireModule = createRequire(import.meta.url);
const packageDir = (id: string) =>
  dirname(requireModule.resolve(id + "/package.json"));
const react = packageDir("@types/react");
const declarations = new Map([
  ["/react.d.ts", join(react, "index.d.ts")],
  ["/global.d.ts", join(react, "global.d.ts")],
  ["/jsx-runtime.d.ts", join(react, "jsx-runtime.d.ts")],
  ["/prop-types.d.ts", join(packageDir("@types/prop-types"), "index.d.ts")],
  ["/csstype.d.ts", join(packageDir("csstype"), "index.d.ts")],
  [
    "/lucide-react.d.ts",
    join(packageDir("lucide-react"), "dist/lucide-react.d.ts"),
  ],
]);
const tsLib = dirname(requireModule.resolve("typescript"));
const cache = new Map<string, ts.SourceFile>();

function declaration(path: string) {
  const disk =
    declarations.get(path) ??
    (/^\/lib\.[a-z0-9.]+\.d\.ts$/.test(path)
      ? join(tsLib, path.slice(1))
      : undefined);
  if (!disk) return;
  if (!cache.has(path)) {
    const source = ts.sys.readFile(disk);
    if (source === undefined)
      throw new Error(`Missing compiler declaration: ${path}`);
    cache.set(path, ts.createSourceFile(path, source, ts.ScriptTarget.ESNext));
  }
  return cache.get(path);
}

function typeDiagnostics(
  files: Map<string, string>,
  resolve: Resolve,
  typescript: boolean,
) {
  const sources = new Map<string, ts.SourceFile>();
  for (const [name, text] of files)
    sources.set(
      "/" + name,
      ts.createSourceFile("/" + name, text, ts.ScriptTarget.ESNext),
    );
  // Type-check the actual render contract as well as each module body.
  sources.set(
    "/render.tsx",
    ts.createSourceFile(
      "/render.tsx",
      'import App from "./App"; const view = <App/>;',
      ts.ScriptTarget.ESNext,
    ),
  );
  const source = (name: string) => sources.get(name) ?? declaration(name);
  const host: ts.CompilerHost = {
    getSourceFile: source,
    getDefaultLibFileName: () => "/lib.es2022.full.d.ts",
    getCurrentDirectory: () => "/",
    getCanonicalFileName: (name) => name,
    useCaseSensitiveFileNames: () => true,
    getNewLine: () => "\n",
    fileExists: (name) => !!source(name),
    readFile: (name) => source(name)?.text,
    writeFile: () => {},
    resolveModuleNames: (names, from) =>
      names.map((id) => {
        if (id === "react/jsx-runtime")
          return { resolvedFileName: "/jsx-runtime.d.ts" };
        if (id === "./" && from === "/jsx-runtime.d.ts")
          return { resolvedFileName: "/react.d.ts" };
        if (["react", "lucide-react", "csstype", "prop-types"].includes(id))
          return { resolvedFileName: "/" + id + ".d.ts" };
        return { resolvedFileName: "/" + resolve(id, from.slice(1)) };
      }),
  };
  const program = ts.createProgram(
    [...sources.keys()],
    {
      noEmit: true,
      strict: typescript,
      skipLibCheck: true,
      allowJs: true,
      checkJs: true,
      esModuleInterop: true,
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      jsx: ts.JsxEmit.ReactJSX,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      types: [],
    },
    host,
  );
  const diagnostics = ts.getPreEmitDiagnostics(program);
  // Missing exports can leave a JSX tag undefined even when esbuild can
  // transpile it. Keep these link failures separate from type-only warnings.
  const linkErrors = diagnostics.filter(({ code, file, start }) => {
    if (![1192, 2305, 2307, 2459, 2613, 2614, 2724].includes(code))
      return false;
    // Both "import type" and "import { type T }" disappear at runtime.
    if (file && start !== undefined) {
      const erased = (node: ts.Node): boolean =>
        node.pos <= start &&
        start < node.end &&
        (ts.isTypeOnlyImportDeclaration(node) ||
          !!ts.forEachChild(node, erased));
      if (erased(file)) return false;
    }
    return true;
  });
  const blocking = typescript ? linkErrors : diagnostics;
  const message = (blocking.length ? blocking : diagnostics)
    .slice(0, 5)
    .map(({ file, start, messageText, code }) => {
      const pos = file?.getLineAndCharacterOfPosition(start ?? 0);
      const where =
        file && pos
          ? `${file.fileName.slice(1)}:${pos.line + 1}:${pos.character + 1}`
          : "Project";
      return `${where} TS${code}: ${ts.flattenDiagnosticMessageText(messageText, "\n")}`;
    })
    .join("\n");
  if (blocking.length) throw new Error(message);
  return message;
}

export async function checkFiles(
  files: Record<string, string>,
  typescript: boolean,
) {
  const entry = typescript ? "App.tsx" : "App.jsx";
  const modules = new Map(Object.entries(files));
  if (!modules.has(entry) || modules.size > 32)
    throw new Error(`Expected ${entry} and up to 31 supporting files.`);
  const names = new Set<string>();
  let bytes = 0;
  for (const [path, text] of modules) {
    const key = path.toLowerCase().replace(/x$/, "");
    if (
      (path !== entry &&
        !/^(components|hooks|data)\/([a-zA-Z][\w-]*\/)*[a-zA-Z][\w-]*\.[jt]sx?$/.test(
          path,
        )) ||
      !path.match(typescript ? /\.tsx?$/ : /\.jsx?$/) ||
      path.length > 128 ||
      /\/(con|prn|aux|nul|com\d|lpt\d)[./]/i.test(path) ||
      names.has(key) ||
      typeof text !== "string"
    )
      throw new Error(`Invalid or ambiguous generated file path: ${path}`);
    names.add(key);
    bytes += Buffer.byteLength(text);
    if (bytes > 100 * 1024) throw new Error("Generated files exceed 100 KB.");
  }
  const resolve = moduleResolver(modules, typescript);
  for (const [path, text] of modules) {
    try {
      const safe = validateModule(text, path === entry, (id) =>
        resolve(id, path),
      );
      const [error] = lint.verify(safe, [lintConfig], {
        filename: path,
        allowInlineConfig: false,
      });
      if (error)
        throw new Error(
          `${error.line}:${error.column} ${error.ruleId ?? "ESLint"}: ${error.message}`,
        );
      modules.set(path, safe);
    } catch (error) {
      throw new Error(
        `${path}: ${error instanceof Error ? error.message : "Invalid source."}`,
      );
    }
  }
  const output = await build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    logLevel: "silent",
    tsconfigRaw: {},
    format: "esm",
    platform: "neutral",
    charset: "utf8",
    jsx: "preserve",
    plugins: [
      {
        name: "generated",
        setup(plugin) {
          plugin.onResolve({ filter: /.*/ }, ({ kind, path, importer }) =>
            path === "react" || path === "lucide-react"
              ? { path, external: true }
              : {
                  path:
                    kind === "entry-point" ? entry : resolve(path, importer),
                  namespace: "generated",
                },
          );
          plugin.onLoad(
            { filter: /.*/, namespace: "generated" },
            ({ path }) => ({
              contents: modules.get(path),
              loader: posix.extname(path).slice(1) as Loader,
            }),
          );
        },
      },
    ],
  });
  const code = validateCode(output.outputFiles[0].text);
  const warnings = typeDiagnostics(modules, resolve, typescript);
  return {
    files: Object.fromEntries(modules),
    code,
    warnings,
  };
}
