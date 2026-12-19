import { describe, expect, it } from "vitest";
import { validateCode } from "../apps/api/src/validator";

describe("generated code guard", () => {
  it("normalizes fences and external links", () => {
    const code = validateCode(
      '```jsx\nexport default function App(){return <a href="https://example.com" target="_blank">Open</a>}\n```',
    );
    expect(code).toContain('href="#"');
    expect(code).toContain('target="_self"');
  });
  it("rejects network access and non-whitelisted imports", () => {
    expect(() =>
      validateCode(
        "import x from 'lodash'; export default function App(){return <div/>}",
      ),
    ).toThrow();
    expect(() =>
      validateCode(
        'export default function App(){return <button onClick={()=>fetch("/")}>x</button>}',
      ),
    ).toThrow();
  });

  it.each([
    'event.currentTarget.style.setProperty("color", "blue")',
    'event.currentTarget.classList.add("hidden")',
    "event.currentTarget.animate([{ opacity: 0 }])",
    'event.currentTarget.toggleAttribute("hidden")',
    'event.currentTarget.insertAdjacentElement("afterend", event.target)',
    "event.currentTarget.form.submit()",
    "const { setProperty: update } = event.currentTarget.style",
    'const { "setNamedItem": update } = event.currentTarget.attributes',
    '[event.currentTarget.href] = ["#"]',
    '(event.currentTarget.src as string) = "placeholder"',
    "for (event.currentTarget.src of []) {}",
    "event.currentTarget.tabIndex++",
    "delete event.currentTarget.value",
    'location = "#other"',
  ])("rejects DOM and global mutation in event handlers: %s", (statement) => {
    expect(() =>
      validateCode(
        `export default () => <button onClick={event => {${statement}}}/>`,
      ),
    ).toThrow(/unsupported|mutat|local/i);
  });

  it.each([
    "declare const document: Document",
    "declare function fetch(url: string): void",
    "declare class Image {}",
  ])("rejects ambient value declarations: %s", (declaration) => {
    expect(() =>
      validateCode(`${declaration}; export default () => <main/>`),
    ).toThrow(/ambient|declar/i);
  });

  it.each([
    '<a attributionSrc="/event" href="#content"/>',
    '<img alt="" lowsrc="/preview"/>',
    '<svg><path clip-path="url(/mask)"/></svg>',
    '<svg><path marker-end="url(/arrow)"/></svg>',
    '<svg><path maskImage="url(/mask)"/></svg>',
    '<div className={`${"bg-[u"}${"rl(/photo)]"}`}/>',
  ])("rejects network-bearing markup: %s", (element) => {
    expect(() => validateCode(`export default () => ${element}`)).toThrow(
      /attribute|static/i,
    );
  });

  it("preserves a capture handler that already cancels submission before updating state", () => {
    const code = validateCode(`import { useState } from "react";
      export default function App() {
        const [count, setCount] = useState(0);
        return <form onSubmitCapture={e => { e.preventDefault(); setCount(count + 1); }} />;
      }`);
    expect(code).toContain("setCount(count + 1)");
    expect(validateCode(code)).toBe(code);
  });

  it("rejects a handler that overrides form cancellation", () => {
    expect(() =>
      validateCode(
        "export default () => <form onSubmitCapture={e => e.stopPropagation()} />",
      ),
    ).toThrow(/onSubmit/);
  });

  it("prevents native form submission while preserving local UI events and anchors", async () => {
    const { checkFiles } = await import("../apps/api/src/check-files");
    const { code, files } = await checkFiles(
      {
        "App.tsx": `import { useState } from "react";
        export default function App() {
          const [name, setName] = useState("");
          return <form action="/signup" onSubmit={e => { e.preventDefault(); setName(""); }}>
            <input value={name} onChange={e => setName(e.currentTarget.value)}/>
            <button formAction="/save" formTarget="_blank">Save</button>
            <a href="#terms">Terms</a>
          </form>;
        }`,
      },
      true,
    );
    for (const source of [files["App.tsx"], code]) {
      expect(source).toMatch(
        /onSubmitCapture=\{\w+ => \w+\.preventDefault\(\)\}/,
      );
      expect(source).toContain("onSubmit={");
      expect(source).toContain("setName(e.currentTarget.value)");
      expect(source).toContain('href="#terms"');
      expect(source).not.toMatch(/\/signup|\/save|_blank/);
      expect(validateCode(source)).toBe(source);
    }
  }, 15_000);
});
