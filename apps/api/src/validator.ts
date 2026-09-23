import { parse } from "@babel/parser";
import generatorModule from "@babel/generator";
import * as t from "@babel/types";
const generate = (generatorModule as any).default || generatorModule;
const banned = new Set([
  "eval",
  "Function",
  "fetch",
  "XMLHttpRequest",
  "WebSocket",
  "importScripts",
  "localStorage",
  "sessionStorage",
  "document",
  "window",
  "globalThis",
  "self",
  "top",
  "parent",
  "opener",
  "postMessage",
  "navigator",
  "location",
  "setTimeout",
  "setInterval",
  "Worker",
  "SharedWorker",
  "require",
  "dangerouslySetInnerHTML",
  "innerHTML",
  "outerHTML",
  "cookie",
  "constructor",
  "__proto__",
]);
const elements = new Set([
  "script",
  "iframe",
  "object",
  "embed",
  "link",
  "style",
  "base",
  "meta",
]);
export function validateCode(raw: string): string {
  const code = raw
    .trim()
    .replace(/^```(?:jsx|tsx|javascript|typescript|js|ts)?\s*\n?/i, "")
    .replace(/\n?```\s*$/, "")
    .trim();
  if (Buffer.byteLength(code) > 100 * 1024)
    throw new Error("Generated component exceeds 100 KB.");
  const ast = parse(code, {
    sourceType: "module",
    plugins: ["jsx", "typescript"],
  });
  let defaultExport = false;
  function visit(node: any) {
    if (!node || typeof node !== "object") return;
    if (node.type === "ExportDefaultDeclaration") defaultExport = true;
    if (
      node.type === "ImportDeclaration" &&
      !["react", "lucide-react"].includes(node.source.value)
    )
      throw new Error("Only React and lucide-react imports are supported.");
    if (
      node.type === "ImportExpression" ||
      node.type === "Import" ||
      node.type === "ExportAllDeclaration" ||
      (node.type === "ExportNamedDeclaration" && node.source)
    )
      throw new Error("Dynamic imports and re-exports are not supported.");
    if (
      (node.type === "Identifier" || node.type === "JSXIdentifier") &&
      banned.has(node.name)
    )
      throw new Error(`Unsupported API: ${node.name}`);
    if (
      node.type === "MemberExpression" &&
      node.computed &&
      !t.isNumericLiteral(node.property)
    )
      throw new Error("Computed property access is not supported in previews.");
    if (
      node.type === "JSXOpeningElement" &&
      elements.has(node.name?.name?.toLowerCase())
    )
      throw new Error("Embedded documents and scripts are not supported.");
    if (node.type === "JSXSpreadAttribute")
      throw new Error("Use explicit JSX attributes.");
    if (node.type === "JSXAttribute") {
      const name = node.name.name;
      if (["srcDoc", "srcSet"].includes(name))
        throw new Error(`Unsupported attribute: ${name}`);
      if (["href", "src", "action", "formAction", "xlinkHref"].includes(name)) {
        const value = t.isStringLiteral(node.value)
          ? node.value.value
          : t.isJSXExpressionContainer(node.value) &&
              t.isStringLiteral(node.value.expression)
            ? node.value.expression.value
            : null;
        node.value = t.stringLiteral(value?.startsWith("#") ? value : "#");
      }
      if (name === "target") node.value = t.stringLiteral("_self");
    }
    for (const [key, value] of Object.entries(node)) {
      if (["loc", "start", "end", "comments", "tokens"].includes(key)) continue;
      if (Array.isArray(value)) value.forEach(visit);
      else if (value && typeof value === "object") visit(value);
    }
  }
  visit(ast);
  if (!defaultExport)
    throw new Error("The component must have a default export.");
  return generate(ast, { comments: false }).code;
}
