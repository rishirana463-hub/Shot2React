import { parse, parseExpression } from "@babel/parser";
import { generate } from "@babel/generator";
import traverseModule, { type NodePath } from "@babel/traverse";
import * as t from "@babel/types";

const traverse =
  "default" in traverseModule
    ? (traverseModule.default as typeof traverseModule)
    : traverseModule;

// Never send the screenshot or a user-controlled URL to an image host.
const placeholder =
  "data:image/svg+xml;base64," +
  Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><path fill="#e5e7eb" d="M0 0h400v300H0z"/><circle fill="#fff" cx="292" cy="84" r="30"/><path fill="#cbd5e1" d="m0 240 125-120 95 90 60-50 120 100v40H0z"/></svg>',
  ).toString("base64");

const globals = new Set([
  "Array",
  "Boolean",
  "Date",
  "Error",
  "Infinity",
  "Intl",
  "JSON",
  "Map",
  "Math",
  "NaN",
  "Number",
  "Object",
  "RegExp",
  "Set",
  "String",
  "undefined",
  "isFinite",
  "isNaN",
  "parseFloat",
  "parseInt",
]);
const blocked = new Set([
  "constructor",
  "__proto__",
  "prototype",
  "dangerouslySetInnerHTML",
  "createElement",
  "createFactory",
  "cloneElement",
  "createLucideIcon",
  "innerHTML",
  "outerHTML",
  "ownerDocument",
  "defaultView",
  "nativeEvent",
  "view",
  "composedPath",
  "getRootNode",
  "setAttribute",
  "setAttributeNS",
  "insertAdjacentHTML",
  "setHTML",
  "setHTMLUnsafe",
  "assign",
  "defineProperty",
  "defineProperties",
  "getPrototypeOf",
  "setPrototypeOf",
  "getOwnPropertyDescriptors",
  "getOwnPropertyDescriptor",
  "__lookupGetter__",
  "__lookupSetter__",
]);
// A React event exposes live DOM nodes even without browser globals. Check
// property reads and destructuring so aliases cannot hide a subsequent call.
const domMutators = new Set([
  "setAttributeNode",
  "setAttributeNodeNS",
  "setNamedItem",
  "setNamedItemNS",
  "toggleAttribute",
  "setProperty",
  "attributeStyleMap",
  "classList",
  "animate",
  "insertRule",
  "addRule",
  "insertAdjacentElement",
  "insertBefore",
  "appendChild",
  "replaceChild",
  "replaceChildren",
  "replaceWith",
  "append",
  "prepend",
  "before",
  "after",
  "submit",
  "requestSubmit",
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
  "frame",
  "frameset",
  "portal",
  "foreignobject",
  "image",
  "feimage",
  "use",
  "animate",
  "animatemotion",
  "animatetransform",
  "set",
  "audio",
  "video",
  "source",
  "track",
]);
const attributes = new Set([
  "srcdoc",
  "srcset",
  "imagesrcset",
  "attributionsrc",
  "dynsrc",
  "lowsrc",
  "poster",
  "ping",
  "background",
  "dangerouslysetinnerhtml",
  "ref",
  "is",
  "iconnode",
  "xmlbase",
  "manifest",
]);
const cssAttributes = new Set([
  "classname",
  "class",
  "fill",
  "stroke",
  "filter",
  "mask",
  "maskimage",
  "backgroundimage",
  "borderimage",
  "borderimagesource",
  "liststyleimage",
  "offsetpath",
  "shapeoutside",
  "clippath",
  "cursor",
  "marker",
  "markerstart",
  "markerend",
  "markermid",
]);

// Only allow entire static utility tokens, including branches in state-driven
// templates. Joining arbitrary fragments could hide a network-bearing CSS value.
function safeCss(node: t.Node | null | undefined): boolean {
  if (t.isConditionalExpression(node))
    return safeCss(node.consequent) && safeCss(node.alternate);
  if (t.isLogicalExpression(node, { operator: "&&" }))
    return safeCss(node.right);
  if (t.isNullLiteral(node) || t.isIdentifier(node, { name: "undefined" }))
    return true;
  if (t.isTemplateLiteral(node))
    return (
      node.quasis.every(({ value: { cooked } }, i) => {
        const first = i === 0,
          last = i === node.expressions.length;
        if (typeof cooked !== "string") return false;
        if (!cooked) return first || last;
        return (
          (first || /^\s/.test(cooked)) &&
          (last || /\s$/.test(cooked)) &&
          safeCss(t.stringLiteral(cooked))
        );
      }) && node.expressions.every(safeCss)
    );
  return (
    t.isStringLiteral(node) &&
    !/\\|\/\*|[{};@]|(?:url|image(?:-set)?|src)\s*\(/i.test(node.value)
  );
}

function checkAttribute({ node, parent }: NodePath<t.JSXAttribute>) {
  if (!t.isJSXIdentifier(node.name))
    throw new Error("Use plain JSX attributes.");
  const name = node.name.name.toLowerCase();
  const value = t.isJSXExpressionContainer(node.value)
    ? node.value.expression
    : node.value;
  if (name === "style")
    throw new Error(
      `${node.loc?.start.line}:${(node.loc?.start.column ?? 0) + 1}: Unsupported attribute: style. Use literal Tailwind utilities or numeric SVG geometry attributes.`,
    );
  // Local SVG paint references cannot fetch a remote image.
  if (
    (name === "fill" || name === "stroke") &&
    t.isStringLiteral(value) &&
    /^url\(#[A-Za-z_][\w.-]*\)$/.test(value.value)
  )
    return;
  if (attributes.has(name)) throw new Error(`Unsupported attribute: ${name}`);
  if (cssAttributes.has(name.replaceAll("-", "")) && !safeCss(value))
    throw new Error(
      `${node.loc?.start.line ?? 1}:${(node.loc?.start.column ?? 0) + 1}: Use static Tailwind classes or literal CSS values for ${name}.`,
    );
  if (name === "src") {
    if (
      !t.isJSXOpeningElement(parent) ||
      !t.isJSXIdentifier(parent.name, { name: "img" })
    )
      throw new Error("Only image placeholders may use src.");
    node.value = t.stringLiteral(placeholder);
  }
  if (["href", "action", "formaction", "xlinkhref"].includes(name))
    node.value = t.stringLiteral(
      t.isStringLiteral(value) && value.value.startsWith("#")
        ? value.value
        : "#",
    );
  if (name === "target" || name === "formtarget")
    node.value = t.stringLiteral("_self");
}

function cancelsSubmission(value: t.JSXAttribute["value"]) {
  if (!t.isJSXExpressionContainer(value)) return false;
  const handler = value.expression;
  if (
    !t.isArrowFunctionExpression(handler) ||
    !t.isIdentifier(handler.params[0])
  )
    return false;
  const first = t.isBlockStatement(handler.body)
    ? handler.body.body[0]
    : handler.body;
  const call = t.isExpressionStatement(first) ? first.expression : first;
  return (
    t.isCallExpression(call) &&
    call.arguments.length === 0 &&
    t.isMemberExpression(call.callee, { computed: false }) &&
    t.isIdentifier(call.callee.object, { name: handler.params[0].name }) &&
    t.isIdentifier(call.callee.property, { name: "preventDefault" })
  );
}

// A form with action="#" still sends its fields to the preview host. Cancel
// in capture and leave the component's onSubmit handler intact.
const preventSubmission = parseExpression("event => event.preventDefault()");
function protectForm(node: t.JSXOpeningElement) {
  const existing = node.attributes.filter(
    (a): a is t.JSXAttribute =>
      t.isJSXAttribute(a) &&
      t.isJSXIdentifier(a.name, { name: "onSubmitCapture" }),
  );
  if (!existing.length) {
    node.attributes.push(
      t.jsxAttribute(
        t.jsxIdentifier("onSubmitCapture"),
        t.jsxExpressionContainer(t.cloneNode(preventSubmission)),
      ),
    );
  } else if (existing.length > 1 || !cancelsSubmission(existing[0].value))
    throw new Error("Use onSubmit for local form handlers.");
}

function checkTag({ node, scope }: NodePath<t.JSXOpeningElement>) {
  if (!t.isJSXIdentifier(node.name))
    throw new Error("Use static JSX tag names.");
  const name = node.name.name;
  if (/^[A-Z]/.test(name)) {
    const binding = scope.getBinding(name);
    const path = binding?.path;
    if (path?.isImportSpecifier() || path?.isImportDefaultSpecifier()) return;
    if (
      binding?.constant &&
      (path?.isFunctionDeclaration() ||
        (path?.isVariableDeclarator() &&
          (t.isArrowFunctionExpression(path.node.init) ||
            t.isFunctionExpression(path.node.init))))
    )
      return;
    throw new Error(
      `Use an imported icon or function component for <${name}>.`,
    );
  }
  if (elements.has(name.toLowerCase()) || name.includes("-"))
    throw new Error(`Unsupported element: ${name}`);
  if (name.toLowerCase() === "form") protectForm(node);
  if (name === "img") {
    if (
      !node.attributes.some(
        (a) =>
          t.isJSXAttribute(a) && t.isJSXIdentifier(a.name, { name: "alt" }),
      )
    )
      throw new Error("Provide alt text for images.");
    if (
      !node.attributes.some(
        (a) =>
          t.isJSXAttribute(a) && t.isJSXIdentifier(a.name, { name: "src" }),
      )
    )
      node.attributes.push(
        t.jsxAttribute(t.jsxIdentifier("src"), t.stringLiteral(placeholder)),
      );
  }
}

export function validateCode(raw: string): string {
  return validateModule(raw, true);
}

export function validateModule(
  raw: string,
  entry: boolean,
  resolveImport?: (id: string) => void,
): string {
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
  traverse(ast, {
    ExportDefaultDeclaration({ node }) {
      if (
        !t.isIdentifier(node.declaration) &&
        !t.isFunctionDeclaration(node.declaration) &&
        !t.isArrowFunctionExpression(node.declaration)
      )
        throw new Error("Use a default function component export.");
      defaultExport = true;
    },
    ExportNamedDeclaration({ node }) {
      if (node.source) throw new Error("Re-exports are not supported.");
      if (
        node.specifiers.some(
          (s) =>
            t.isExportSpecifier(s) &&
            t.isIdentifier(s.exported, { name: "default" }),
        )
      )
        defaultExport = true;
    },
    ImportDeclaration({ node }) {
      const id = node.source.value;
      if (id !== "react" && id !== "lucide-react") {
        if (!resolveImport)
          throw new Error("Only React and lucide-react imports are supported.");
        resolveImport(id);
      }
      for (const specifier of node.specifiers)
        if (
          t.isImportSpecifier(specifier) &&
          (!t.isIdentifier(specifier.imported) ||
            (id === "lucide-react" && specifier.imported.name === "Icon"))
        )
          throw new Error("Use named icon imports.");
    },
    "Import|ImportExpression|ExportAllDeclaration|TSImportEqualsDeclaration|TSImportType|TSModuleDeclaration|MetaProperty"() {
      throw new Error("Dynamic imports and re-exports are not supported.");
    },
    "ThisExpression|JSXSpreadAttribute|WithStatement"() {
      throw new Error("Use explicit JSX attributes and local state.");
    },
    "TSDeclareFunction|VariableDeclaration|ClassDeclaration|TSEnumDeclaration"({
      node,
    }) {
      if (t.isTSDeclareFunction(node) || ("declare" in node && node.declare))
        throw new Error("Ambient declarations are not supported in previews.");
    },
    "AssignmentExpression|UpdateExpression|ForInStatement|ForOfStatement"({
      node,
      scope,
    }) {
      if (
        !t.isAssignmentExpression(node) &&
        !t.isUpdateExpression(node) &&
        !t.isForXStatement(node)
      )
        return;
      const target = t.isUpdateExpression(node) ? node.argument : node.left;
      if (t.isVariableDeclaration(target)) return;
      if (!t.isIdentifier(target) || !scope.getBinding(target.name))
        throw new Error(
          "Only assign local variables. Use state setters instead of mutating properties.",
        );
    },
    UnaryExpression({ node }) {
      if (node.operator === "delete")
        throw new Error("Property deletion is unsupported in previews.");
    },
    ReferencedIdentifier({ node, parent, scope }) {
      if (
        t.isJSXIdentifier(node) ||
        t.isTSType(parent) ||
        t.isTSTypeAliasDeclaration(parent) ||
        t.isTSInterfaceDeclaration(parent) ||
        t.isTSQualifiedName(parent) ||
        t.isTSExpressionWithTypeArguments(parent)
      )
        return;
      if (!scope.getBinding(node.name) && !globals.has(node.name))
        throw new Error(`Unsupported or undefined global: ${node.name}`);
    },
    Identifier({ node }) {
      if (blocked.has(node.name))
        throw new Error(`Unsupported API: ${node.name}`);
    },
    "ObjectProperty|ObjectMethod"({ node, parent }) {
      if (
        (t.isObjectProperty(node) || t.isObjectMethod(node)) &&
        (node.computed ||
          (t.isStringLiteral(node.key) && blocked.has(node.key.value)))
      )
        throw new Error("Use plain property names.");
      if (t.isObjectProperty(node) && t.isObjectPattern(parent)) {
        const name = t.isIdentifier(node.key)
          ? node.key.name
          : t.isStringLiteral(node.key)
            ? node.key.value
            : null;
        if (name && domMutators.has(name))
          throw new Error(`Unsupported DOM API: ${name}`);
      }
    },
    "MemberExpression|OptionalMemberExpression"({ node }) {
      if (!t.isMemberExpression(node) && !t.isOptionalMemberExpression(node))
        return;
      if (node.computed && !t.isNumericLiteral(node.property))
        throw new Error(
          "Computed property access is not supported in previews.",
        );
      if (t.isIdentifier(node.property) && domMutators.has(node.property.name))
        throw new Error(`Unsupported DOM API: ${node.property.name}`);
    },
    JSXOpeningElement: checkTag,
    JSXAttribute: checkAttribute,
  });
  if (entry && !defaultExport)
    throw new Error("The component must have a default export.");
  return generate(ast, { comments: false }).code;
}
