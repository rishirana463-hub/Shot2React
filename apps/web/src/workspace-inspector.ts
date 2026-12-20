import { parse } from "@babel/parser";

// Only annotate actual DOM opening tags in the already checked preview copy.
// JSX-looking text in strings, comments, TS types and custom props stays intact.
export function instrumentPreview(code: string) {
  try {
    const ast = parse(code, {
      sourceType: "module",
      plugins: ["jsx", "typescript"],
    });
    const tags: { offset: number; line: number }[] = [];
    const queue: unknown[] = [ast.program];
    while (queue.length) {
      const item = queue.pop();
      if (!item || typeof item !== "object") continue;
      if (
        "type" in item &&
        item.type === "JSXOpeningElement" &&
        "name" in item
      ) {
        const name = item.name as {
          type: string;
          name: string;
          end: number;
          loc: { start: { line: number } };
        };
        if (name.type === "JSXIdentifier" && /^[a-z]/.test(name.name))
          tags.push({ offset: name.end, line: name.loc.start.line });
      }
      queue.push(...Object.values(item));
    }
    let start = 0,
      result = "";
    for (const { offset, line } of tags.sort((a, b) => a.offset - b.offset)) {
      result += code.slice(start, offset) + ' data-shot-line="' + line + '"';
      start = offset;
    }
    return result + code.slice(start);
  } catch {
    return code;
  }
}

// This static module is bundled *inside Sandpack* and never runs in the editor.
// The bridge only accepts positive integer line numbers or zero to clear.
export const inspectorModule = (linked: boolean) => `
const root = document.getElementById('root');
if (${linked}) {
const editorOrigin=${JSON.stringify(window.location.origin)};
const style = document.createElement("style");
style.textContent = '[data-shot-active]{outline:3px solid #ff512b!important;outline-offset:-3px!important;}';
document.head.append(style);
let active;
function mark(el) {
  if (active === el) return;
  active?.removeAttribute('data-shot-active');
  active = el;
  active?.setAttribute('data-shot-active','');
}
function inspect(el) {
  if (active === el) return;
  mark(el);
  parent.postMessage({type:'s2r:line',line:Number(el?.dataset.shotLine || 0)},editorOrigin);
}
// Scrolling to a keyboard selection can move another element under a stationary pointer.
for (const type of ['pointermove','focusin'])
  root.addEventListener(type, e=>inspect(e.target.closest('[data-shot-line]')));
for (const type of ['pointerleave','focusout'])
  root.addEventListener(type, ()=>inspect(null));
window.addEventListener('message',({source,data,origin})=>{
  if (origin !== editorOrigin || source !== parent || data?.type !== 's2r:line' || !Number.isSafeInteger(data.line) || data.line < 0) return;
  mark(data.line ? root.querySelector('[data-shot-line="'+data.line+'"]') : null);
  active?.scrollIntoView({block:"nearest",inline:"nearest"});
});
}
if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const reveal = new MutationObserver(()=>{
    if (!root.firstElementChild) return;
    reveal.disconnect();
    const blocks = root.querySelectorAll('header,nav,section,article,aside,footer');
    Array.from(blocks.length ? blocks : root.firstElementChild.children).slice(0,16).forEach((block,i)=>
      block.animate([{translate:"0 18px"},{translate:"0 0"}],
        {duration:360,delay:Math.min(i,9)*55,easing:"cubic-bezier(.18,.7,.18,1)",fill:"backwards"}));
  });
  reveal.observe(root,{childList:true,subtree:true});
}
`;
