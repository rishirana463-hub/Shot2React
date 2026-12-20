import { describe, expect, it } from "vitest";
import { validateCode } from "../apps/api/src/validator";

const app = "export default function App(){return <main>Hello</main>}";

describe("generated source safety", () => {
  it.each([
    'const Tag = "script"; return <Tag/>',
    'return React.createElement("script")',
    'return <button onClick={() => open("https://example.test")}/>',
    'return <button onClick={() => new EventSource("/")}/>',
    "return <button onClick={() => new Image()}/>",
    "return <button onClick={e => e.currentTarget.ownerDocument}/>",
    'return <button onClick={e => e.currentTarget.src = "/x"}/>',
    'return <button onClick={() => Reflect.get({}, "constructor")}/>',
    "return <button onClick={() => ({}).constructor}/>",
    'return <button onClick={() => ({})?.["constructor"]}/>',
    'return <button onClick={() => import("./a")}/>',
    'return <iframe srcDoc="a"/>',
    'return <div dangerouslySetInnerHTML={{ __html: "x" }}/>',
    'return <svg><animate attributeName="href"/></svg>',
    'return <a ping="/x" href="#x"/>',
    'return <div style={{ backgroundImage: "url(/x)" }}/>',
    'return <div className="bg-[url(https://example.test)]"/>',
    "return <div className=\"bg-[image-set('//example.test')]\"/>",
    'return <div className={"bg-[u" + "rl(/x)]"}/>',
    'return <div className={`bg-[u${"rl(/x)"}]`}/>',
    'return <svg><path fill="url(https://example.test)"/></svg>',
    'return <img src="placeholder"/>',
  ])("rejects unsafe or invalid JSX before preview: %s", (body) => {
    expect(() =>
      validateCode(`export default function App(){${body}}`),
    ).toThrow();
  });

  it("retains state-driven classes, icon names and local fragments with a fixed safe image", () => {
    const code = validateCode(`import { Image } from "lucide-react";
      import { useState } from "react";
      export default function App(){
        const [open,setOpen] = useState(false);
        return <main className={\`p-4 \${open ? "bg-[#ddd]" : "bg-stone-100"}\`}>
          <button onClick={() => setOpen(!open)}><Image /></button>
          <a href="#work">Work</a>
          <img alt="Postcard" src="https://example.test/image"/>
        </main>
      }`);
    expect(code).toContain('href="#work"');
    expect(code).toContain('src="data:image/svg+xml');
    expect(code).not.toContain("example.test");
    expect(validateCode(code)).toBe(code);
  });
});

describe("static project checks", () => {
  it("links typed sibling imports and emits sanitized source plus standalone JSX", async () => {
    const { checkFiles } = await import("../apps/api/src/check-files");
    const result = await checkFiles(
      {
        "App.tsx":
          'import Card from "./components/Card"; export default function App(){return <Card/>}',
        "components/Card.tsx": `import { useTitle } from "../hooks/useTitle";
        import { Leaf } from "lucide-react";
        export default function Card() {
          const title: string = useTitle();
          return <a href="https://example.test"><Leaf />{title}</a>;
        }`,
        "hooks/useTitle.ts":
          'import { title } from "../data/items"; export function useTitle() {return title}',
        "data/items.ts": 'export const title = "Spring"',
      },
      true,
    );
    expect(result.files["components/Card.tsx"]).toContain('href="#"');
    expect(result.files["components/Card.tsx"]).toContain("title: string");
    expect(result.code).toContain("Spring");
    expect(result.code).toContain("lucide-react");
    expect(result.code).not.toMatch(
      /example\.test|components\/|\.\.\/|: string/,
    );
    expect(validateCode(result.code)).toBe(result.code);
  }, 15_000);

  it("supports JS data modules and JSX state with a named default export", async () => {
    const { checkFiles } = await import("../apps/api/src/check-files");
    const { code } = await checkFiles(
      {
        "App.jsx": `import { useState } from "react";
        import { label } from "./data/items";
        function App() {
          const [text, setText] = useState(label);
          return <input aria-label="Search" value={text} onChange={e => setText(e.target.value)} />;
        }
        export { App as default };`,
        "data/items.js": 'export const label = "Search"',
      },
      false,
    );
    expect(code).toContain("setText");
    expect(code).not.toContain("./data");
  });

  it("rejects explicit TypeScript extensions unsupported by the exported starter", async () => {
    const { checkFiles } = await import("../apps/api/src/check-files");
    await expect(
      checkFiles(
        {
          "App.tsx":
            'import Card from "./components/Card.tsx"; export default function App(){return <Card/>}',
          "components/Card.tsx":
            "export default function Card(){return <section/>}",
        },
        true,
      ),
    ).rejects.toThrow(/Card\.tsx/);
  });

  it.each([
    [
      "App.tsx",
      "export default function App(){ return <MissingCard/> }",
      /MissingCard/,
    ],
    [
      "App.jsx",
      "export default function App(){ return <MissingCard/> }",
      /MissingCard/,
    ],
    [
      "App.jsx",
      "export default function App(){ return <b>{0 === -0}</b> }",
      /no-compare-neg-zero/,
    ],
    [
      "App.jsx",
      'import X from "./not-found"; export default function App(){return <X/>}',
      /not-found/,
    ],
    [
      "App.tsx",
      'import { WrongName } from "lucide-react"; export default function App(){return <WrongName/>}',
      /WrongName/,
    ],
    ["App.tsx", 'import "../App"; ' + app, /App/],
    ["App.jsx", 'import "node:fs"; ' + app, /import/i],
    ["App.tsx", 'import x = require("node:fs"); ' + app, /import|require/i],
    ["App.tsx", 'type X = typeof import("node:fs"); ' + app, /import/i],
    ["App.jsx", 'export default "script"', /default|JSX/i],
    [
      "App.tsx",
      "// @ts-nocheck\nexport default function App(){ return <Missing/> }",
      /Missing/,
    ],
  ] as const)(
    "returns actionable errors for %s — %s",
    async (path, source, error) => {
      const { checkFiles } = await import("../apps/api/src/check-files");
      await expect(
        checkFiles({ [path]: source }, path === "App.tsx"),
      ).rejects.toThrow(error);
    },
  );

  it.each([
    "../bad.ts",
    "components/../bad.ts",
    "/App.tsx",
    "App.jsx",
    "data/CON.ts",
    "components/X.jsx",
    "data\\foo.ts",
    "hooks/unused.ts",
  ])("rejects invalid paths or unsafe dormant files (%s)", async (path) => {
    const { checkFiles } = await import("../apps/api/src/check-files");
    await expect(
      checkFiles(
        { "App.tsx": app, [path]: 'export const x = fetch("/")' },
        true,
      ),
    ).rejects.toThrow(path === "hooks/unused.ts" ? /fetch/ : /path|file/i);
  });
});

it("reports strict prop and assignment warnings separately from TSX transpilation", async () => {
  const { checkFiles } = await import("../apps/api/src/check-files");
  const result = await checkFiles(
    {
      "App.tsx":
        "export default function App(props: { name:string }){ const n:number='bad'; return <div>{n}{props.name}</div> }",
    },
    true,
  );
  expect(result.code).toContain("bad");
  expect(result.warnings).toMatch(/App.tsx.*TS2322/);
  expect(result.warnings).toContain("name");
});

it("allows local SVG gradient paint while rejecting external paint servers", () => {
  const paint = (url: string) =>
    validateCode(
      'export default function App(){return <svg><circle fill="url(' +
        url +
        ')" /></svg>}',
    );
  expect(paint("#vinyl")).toContain("url(#vinyl)");
  expect(() => paint("https://example.test/#vinyl")).toThrow();
});

it("keeps missing type-only exports as warnings when the import is erased", async () => {
  const { checkFiles } = await import("../apps/api/src/check-files");
  const result = await checkFiles(
    {
      "App.tsx":
        "import type { AbsentProps } from 'react'; export default function App(props: AbsentProps){ return <main>Ready</main> }",
    },
    true,
  );
  expect(result.code).not.toContain("AbsentProps");
  expect(result.warnings).toContain("AbsentProps");
});
