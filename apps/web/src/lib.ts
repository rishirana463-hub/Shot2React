import JSZip from "jszip";
import type { Version } from "@shot2react/shared";
export class HttpError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}
export async function api<T = any>(
  url: string,
  options: RequestInit = {},
): Promise<T> {
  const res = await fetch("/api" + url, {
    credentials: "include",
    ...options,
    headers: {
      ...(options.body instanceof FormData
        ? {}
        : { "Content-Type": "application/json" }),
      ...options.headers,
    },
  });
  const body = await res.json();
  if (!res.ok)
    throw new HttpError(
      body.error?.message || "Something went wrong.",
      res.status,
    );
  return body;
}
export const json = (body: unknown, method = "POST"): RequestInit => ({
  method,
  body: JSON.stringify(body),
});
export const date = (s: string) =>
  new Date(s).toLocaleDateString(undefined, { month: "short", day: "numeric" });
export async function copy(text: string) {
  await navigator.clipboard.writeText(text);
}
export function buildProjectZip(version: Version, title: string) {
  const zip = new JSZip(),
    ts = version.options.typescript,
    ext = ts ? "tsx" : "jsx";
  zip.file(
    "package.json",
    JSON.stringify(
      {
        name: title.toLowerCase().replace(/[^a-z0-9-]/g, "-") || "my-component",
        version: "1.0.0",
        private: true,
        type: "module",
        scripts: { dev: "vite", build: "vite build", preview: "vite preview" },
        dependencies: {
          react: "18.3.1",
          "react-dom": "18.3.1",
          "lucide-react": "0.468.0",
        },
        devDependencies: {
          vite: "^6.4.0",
          "@vitejs/plugin-react": "^4.3.4",
          tailwindcss: "^3.4.17",
          postcss: "^8.4.49",
          autoprefixer: "^10.4.20",
          ...(ts
            ? {
                typescript: "^5.7.2",
                "@types/react": "^18.3.12",
                "@types/react-dom": "^18.3.1",
              }
            : {}),
        },
      },
      null,
      2,
    ),
  );
  zip.file(
    "index.html",
    `<!doctype html><html lang="en"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>My component</title></head><body><div id="root"></div><script type="module" src="/src/main.${ext}"></script></body></html>`,
  );
  zip.file(
    "vite.config.js",
    "import {defineConfig} from 'vite';\nimport react from '@vitejs/plugin-react';\nexport default defineConfig({plugins:[react()]});",
  );
  zip.file(
    "tailwind.config.js",
    "export default {content:['./index.html','./src/**/*.{js,jsx,ts,tsx}'],theme:{extend:{}},plugins:[]};",
  );
  zip.file(
    "postcss.config.js",
    "export default {plugins:{tailwindcss:{},autoprefixer:{}}};",
  );
  zip.file(
    "src/index.css",
    "@tailwind base;\n@tailwind components;\n@tailwind utilities;",
  );
  const files = version.files ?? { [`App.${ext}`]: version.code };
  for (const [name, source] of Object.entries(files)) {
    zip.file("src/" + name, source);
  }
  zip.file(
    `src/main.${ext}`,
    `import React from 'react';\nimport {createRoot} from 'react-dom/client';\nimport App from './App';\nimport './index.css';\ncreateRoot(document.getElementById('root')${ts ? "!" : ""}).render(<React.StrictMode><App/></React.StrictMode>);`,
  );
  if (ts)
    zip.file(
      "tsconfig.json",
      JSON.stringify(
        {
          compilerOptions: {
            target: "ES2022",
            module: "ESNext",
            moduleResolution: "Bundler",
            jsx: "react-jsx",
            strict: true,
            esModuleInterop: true,
            skipLibCheck: true,
          },
          include: ["src"],
        },
        null,
        2,
      ),
    );
  zip.file(
    "README.md",
    "# " +
      title +
      "\n\nAI-generated React + Tailwind starter, exported from Shot2React.\n\n## Run\n\nUse Node.js 22 or newer.\n\n```sh\nnpm install\nnpm run dev\n```\n\nBuild with `npm run build`. Review generated code before publishing.\n",
  );
  return zip;
}
export async function exportProject(version: Version, title: string) {
  const blob = await buildProjectZip(version, title).generateAsync({
    type: "blob",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download =
    (title.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "component") + ".zip";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export async function sampleImage(): Promise<File> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1100" height="800"><rect width="1100" height="800" fill="#f4f3eb"/><g fill="#293e32" font-family="Georgia"><text x="65" y=" seventy" font-size="25"> </text><text x="65" y=" seventy" font-size="25"> </text><text x="65" y="70" font-size="25">✳ form &amp; field</text><text x="750" y="70" font-family="Arial" font-size="15">Our work     The studio     Let's talk ↗</text><path d="M65 100H1035" stroke="#b8c1b4"/><text x="65" y="175" font-family="Arial" font-size="13" letter-spacing="3">INDEPENDENT DESIGN STUDIO · EST. 2024</text><text x="65" y="270" font-size="78">Good things</text><text x="65" y="355" font-size="78">grow from <tspan font-style="italic">great design.</tspan></text><text x="65" y="409" font-family="Arial" font-size="17">We turn thoughtful ideas into brands and digital</text><text x="65" y="436" font-family="Arial" font-size="17">experiences that feel a little more human.</text><rect x="65" y="469" width="205" height="46" rx="23" fill="#2f5843"/><text x="89" y="499" font-family="Arial" fill="white" font-size="15">Explore our work      →</text><rect x="65" y="560" width="470" height="175" rx="18" fill="#d6dfc6"/><rect x="555" y="560" width="480" height="175" rx="18" fill="#e4d6c5"/><text x="92" y="600" font-family="Arial" font-size="12">BRAND STRATEGY · IDENTITY</text><text x="92" y="693" font-size="66">bloom®</text><text x="584" y="600" font-family="Arial" font-size="12">DIGITAL EXPERIENCE</text><text x="584" y="693" font-size="57" font-style="italic">slow living.</text><text x="65" y="778" font-size="12" font-family="Arial">Thoughtful by nature.</text></g></svg>`;
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = 1100;
    canvas.height = 800;
    canvas.getContext("2d")!.drawImage(image, 0, 0);
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("Could not create sample."))),
        "image/png",
      ),
    );
    return new File([blob], "form-and-field.png", { type: "image/png" });
  } finally {
    URL.revokeObjectURL(url);
  }
}
