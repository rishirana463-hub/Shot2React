import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import JSZip from "jszip";
import path from "node:path";

test("an owner can export their references and must confirm project and account deletion", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const email = "private-" + Date.now() + "@example.test";
  const reg = await page.request.post("/api/auth/register", {
    data: { email, name: "Owner", password: "browser-test-password" },
  });
  expect(reg.status()).toBe(201);
  const files = new FormData();
  files.set("title", "Private screenshots");
  for (const name of ["mobile-shop", "mobile-profile"]) {
    files.append(
      "image",
      new Blob(
        [
          new Uint8Array(
            await readFile(path.resolve("eval/screenshots/" + name + ".png")),
          ),
        ],
        { type: "image/png" },
      ),
      name + ".png",
    );
  }
  const res = await page.request.post("/api/projects", { multipart: files });
  expect(res.status()).toBe(201);
  const { id } = await res.json();
  await page.goto("/settings");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: /Download my data/ }).click();
  const archive = await JSZip.loadAsync(
    await readFile(await (await download).path()),
  );
  const manifest = await archive.file("account.json")!.async("string");
  expect(manifest).toContain(email);
  expect(manifest).not.toMatch(
    /password_hash|image_key|google_id|session_secret/,
  );
  for (const index of [0, 1]) {
    const image = await archive
      .file(`screenshots/${id}/${index}.webp`)!
      .async("nodebuffer");
    expect(image.toString("ascii", 8, 12)).toBe("WEBP");
  }
  await page.goto("/app");
  const remove = page.getByRole("button", {
    name: "Delete Private screenshots",
  });
  await remove.click();
  await page.keyboard.press("Escape");
  await expect(remove).toBeFocused();
  expect((await page.request.get("/api/projects/" + id)).status()).toBe(200);
  await remove.click();
  await page
    .getByRole("button", { name: "Delete project", exact: true })
    .click();
  await expect(remove).toHaveCount(0);
  expect((await page.request.get("/api/projects/" + id)).status()).toBe(404);
  await page.goto("/settings");
  await page
    .getByRole("button", { name: "Delete account", exact: true })
    .click();
  const confirm = page.getByRole("button", { name: "Delete everything" });
  await expect(confirm).toBeDisabled();
  await page.getByLabel("Confirmation").fill("DELETE");
  await confirm.click();
  await expect(page).toHaveURL(/\/$/);
  expect((await page.request.get("/api/me")).status()).toBe(401);
  await page.goto("/settings");
  await expect(page).toHaveURL(/\/login/);
  expect(errors).toEqual([]);
});
