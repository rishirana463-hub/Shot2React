import { randomUUID } from "node:crypto";
import path from "node:path";
import argon2 from "argon2";
import { credentials, optionsSchema } from "@shot2react/shared";
import { config, root } from "./config.js";

if (
  config.NODE_ENV !== "development" ||
  config.DATABASE_URL ||
  config.STORAGE_BUCKET ||
  config.LLM_PROVIDER !== "fake"
)
  throw new Error(
    "Seeding requires local sample mode, embedded Postgres and disk storage.",
  );

const email = "sample@example.test";
const login = credentials.safeParse({
  email,
  password: process.env.SEED_PASSWORD,
});
if (!login.success)
  throw new Error(
    "Set SEED_PASSWORD to a local password of 10–128 characters.",
  );

// Resolve relative DATA_DIR values exactly as npm run dev -w apps/api does.
process.chdir(path.join(root, "apps/api"));
const { createDatabase } = await import("./db.js");
const { putImage, deleteImage } = await import("./storage.js");
const hash = await argon2.hash(login.data.password, { type: argon2.argon2id });
const db = await createDatabase();
const imageKey = randomUUID() + ".webp";
let created: boolean;
try {
  created = await db.transaction(async (tx) => {
    const userId = randomUUID();
    const user = await tx.query(
      `INSERT INTO users(id,email,password_hash,name) VALUES($1,$2,$3,'Sample Creator')
       ON CONFLICT(email) DO NOTHING RETURNING id`,
      [userId, email, hash],
    );
    if (!user.rows.length) return false;

    const { default: sharp } = await import("sharp");
    const { sampleCode } = await import("./llm.js");
    const { validateCode } = await import("./validator.js");
    const projectId = randomUUID();
    const { data, info } = await sharp(
      path.join(root, "eval/screenshots/hero-editorial.png"),
    )
      .webp({ quality: 88 })
      .toBuffer({ resolveWithObject: true });
    await putImage(imageKey, data);
    await tx.query(
      `INSERT INTO projects(id,user_id,title,image_key,image_width,image_height)
       VALUES($1,$2,'Sample studio',$3,$4,$5)`,
      [projectId, userId, imageKey, info.width, info.height],
    );
    await tx.query(
      `INSERT INTO generations(id,project_id,user_id,version_no,options,status,model,code)
       VALUES($1,$2,$3,1,$4,'succeeded','sample-provider',$5)`,
      [
        randomUUID(),
        projectId,
        userId,
        JSON.stringify(optionsSchema.parse({})),
        validateCode(sampleCode()),
      ],
    );
    return true;
  });
} catch (error) {
  await deleteImage(imageKey);
  throw error;
} finally {
  await db.close();
}
console.log(
  created
    ? `Created a local sample project. Run npm run dev and sign in as ${email} with SEED_PASSWORD.`
    : `${email} already exists. No changes made.`,
);
