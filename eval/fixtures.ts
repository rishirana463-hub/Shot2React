import { chromium } from "@playwright/test";
import { readFile, mkdir } from "node:fs/promises";
import path from "node:path";
const cases = JSON.parse(
  await readFile(new URL("./cases.json", import.meta.url), "utf8"),
);
const browser = await chromium.launch();
const css = `*{box-sizing:border-box}body{margin:0;padding:32px;background:#f6f5f0;color:#243c32;font:16px Arial,sans-serif}h1{font-size:clamp(30px,4vw,56px);letter-spacing:-1.5px;line-height:1.08}h2{font-size:24px}p{line-height:1.7;color:#56665e}nav{display:flex;align-items:center;justify-content:space-between;gap:20px;margin-bottom:32px}button{border:0;border-radius:24px;padding:14px 24px;background:#315c47;color:white;font:inherit}input,textarea{display:block;padding:14px;border:1px solid #bbc7bd;border-radius:8px;background:white;font:inherit;width:100%;margin:8px 0 22px}label{display:block;margin:20px 0}section{background:white;padding:28px;border-radius:16px;margin:20px 0}.grid{display:flex;gap:24px}.grid>section{flex:1}.accent{background:#d9e5d1}.narrow{max-width:420px;margin:40px auto}.serif{font-family:Georgia,serif}header{text-align:center;padding:24px 0}aside{float:left;width:210px;height:650px;border-right:1px solid #c9d1ca;line-height:2;padding:20px}aside+article{margin-left:240px}article{background:#f9faf7;padding:20px;border-radius:12px;margin:16px 0}table{border-collapse:collapse;width:100%;background:white;margin-top:24px}th,td{text-align:left;padding:24px;border-bottom:1px solid #dde4df}small{font-size:12px;letter-spacing:1px;color:#486b55}.bars{height:220px;display:flex;align-items:flex-end;gap:25px}.bars i{background:#759b80;flex:1;border-radius:8px 8px 0 0}.bubble{padding:16px;background:#e8eee5;border-radius:18px;max-width:70%;margin:30px 0}.reply{margin-left:auto;background:#315c47;color:white}footer{margin-top:100px;display:flex;gap:10px}.orb{width:120px;height:120px;border-radius:50%;background:#91af87;margin:24px auto;box-shadow:20px 12px 0 #c6d6b9}.product-art{height:250px;display:grid;place-items:center;background:#d6dfc6;font:64px Georgia;border-radius:12px}.peach{background:#e4d6c5}.avatar{background:#315c47;color:white;border-radius:50%;width:90px;height:90px;margin:auto;display:grid;place-items:center;font-size:28px}hr{border:0;border-top:1px solid #dde4df}@media(max-width:500px){body{padding:22px}.grid{display:block}h1{font-size:36px}button{padding:12px 18px}}`;
try {
  for (const c of cases) {
    if (process.argv[2] && c.id !== process.argv[2]) continue;
    const page = await browser.newPage({
      viewport: { width: c.width, height: c.height },
      deviceScaleFactor: 1,
    });
    await page.setContent(
      `<html lang="en"><head><style>${css}${c.theme === "dark" ? "body{background:#182b24;color:#eaf0e8}article{background:#203a2f}p{color:#b6c9ba}" : ""}</style></head><body>${c.html}</body></html>`,
    );
    const target = path.resolve("eval", c.screenshot);
    await mkdir(path.dirname(target), { recursive: true });
    await page.screenshot({ path: target });
    await page.close();
  }
  console.log(
    `Created ${process.argv[2] ?? cases.length} screenshot fixture(s).`,
  );
} finally {
  await browser.close();
}
