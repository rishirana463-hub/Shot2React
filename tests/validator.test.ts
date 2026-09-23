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
});
