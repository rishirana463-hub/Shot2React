import type { Version } from "@shot2react/shared";

export type Framework = "vite" | "next";

export function projectName(title: string) {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "my-component"
  );
}

const json = (value: unknown) => JSON.stringify(value, null, 2) + "\n";

export function buildProjectFiles(
  version: Version,
  title: string,
  framework: Framework = "vite",
): Record<string, string> {
  const ts = version.options.typescript,
    ext = ts ? "tsx" : "jsx",
    entry = `App.${ext}`,
    next = framework === "next";
  const files: Record<string, string> = {
    "package.json": json({
      name: projectName(title),
      version: "1.0.0",
      private: true,
      type: "module",
      scripts: {
        ...(next
          ? { dev: "next dev", build: "next build", start: "next start" }
          : { dev: "vite", build: "vite build", preview: "vite preview" }),
        lint: "eslint src",
      },
      dependencies: {
        react: "18.3.1",
        "react-dom": "18.3.1",
        "lucide-react": "0.468.0",
        ...(next ? { next: "^16.5.3" } : {}),
      },
      devDependencies: {
        ...(!next && { vite: "^6.4.0", "@vitejs/plugin-react": "^4.3.4" }),
        tailwindcss: "^3.4.17",
        postcss: "^8.4.49",
        autoprefixer: "^10.4.20",
        eslint: "^10.17.0",
        ...(ts && {
          typescript: "^5.7.2",
          "@typescript-eslint/parser": "^8.76.0",
          "@types/react": "^18.3.12",
          "@types/react-dom": "^18.3.1",
          ...(next && { "@types/node": "^22.10.0" }),
        }),
      },
    }),
    "eslint.config.js": `${ts ? "import parser from '@typescript-eslint/parser';\n\n" : ""}export default [{
  files: ['src/**/*.{js,jsx,ts,tsx}'],
  languageOptions: { ${ts ? "parser" : "parserOptions: { ecmaFeatures: { jsx: true } }"} },
  rules: {
    'no-const-assign': 'error',
    'no-dupe-keys': 'error',
    'no-import-assign': 'error',
    'no-unreachable': 'error',
    'no-unsafe-finally': 'error',
    'use-isnan': 'error',
  },
}];
`,
    "tailwind.config.js":
      "export default { content: ['./src/**/*.{js,jsx,ts,tsx}'], theme: { extend: {} }, plugins: [] };\n",
    "postcss.config.mjs":
      "export default { plugins: { tailwindcss: {}, autoprefixer: {} } };\n",
    "src/index.css":
      "@tailwind base;\n@tailwind components;\n@tailwind utilities;\n",
    ".gitignore": "node_modules/\ndist/\n.next/\n.env*\n!.env.example\n",
    ".env.example": `# No variables are required. Never put secrets in ${next ? "NEXT_PUBLIC_" : "VITE_"} variables.\n`,
    "README.md": `# ${projectName(title)}

React + Tailwind starter for ${next ? "Next.js (Pages Router)" : "Vite"}, exported from Shot2React.

Review the generated source in src/${entry} before running or publishing.
No environment variables are required. See .env.example for configuration guidance.

## Local development

Use Node.js 22.13+ or 24+.

    npm install
    npm run dev

## Check and build

    npm run lint
    npm run build
    npm run ${next ? "start" : "preview"}
`,
  };

  for (const [name, source] of Object.entries(
    version.files ?? { [entry]: version.code },
  )) {
    if (
      name !== entry &&
      !/^(components|hooks|data)\/(?:[a-zA-Z][\w-]*\/)*[a-zA-Z][\w-]*\.[jt]sx?$/.test(
        name,
      )
    )
      throw new Error("Invalid source file path.");
    files["src/" + name] = source;
  }

  if (next) {
    files[`src/pages/index.${ext}`] = `import dynamic from 'next/dynamic';

export default dynamic(() => import('../App'), { ssr: false });
`;
    files[`src/pages/_app.${ext}`] =
      `${ts ? "import type { AppProps } from 'next/app';\n" : ""}import '../index.css';

export default function MyApp({ Component, pageProps }${ts ? ": AppProps" : ""}) {
  return <Component {...pageProps} />;
}
`;
  } else {
    files["index.html"] =
      `<!doctype html><html lang="en"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>${projectName(title)}</title></head><body><div id="root"></div><script type="module" src="/src/main.${ext}"></script></body></html>`;
    files["vite.config.js"] = `import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({ plugins: [react()] });
`;
    files[`src/main.${ext}`] = `import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

createRoot(document.getElementById('root')${ts ? "!" : ""}).render(<React.StrictMode><App /></React.StrictMode>);
`;
  }
  if (ts)
    files["tsconfig.json"] = json({
      compilerOptions: {
        target: "ES2022",
        module: "ESNext",
        moduleResolution: "Bundler",
        jsx: "react-jsx",
        noEmit: true,
        strict: true,
        esModuleInterop: true,
        skipLibCheck: true,
        ...(next && {
          isolatedModules: true,
          resolveJsonModule: true,
          incremental: true,
          lib: ["dom", "dom.iterable", "esnext"],
          allowJs: true,
        }),
      },
      include: next ? ["next-env.d.ts", "src", ".next/types/**/*.ts"] : ["src"],
      exclude: ["node_modules"],
    });
  return files;
}
