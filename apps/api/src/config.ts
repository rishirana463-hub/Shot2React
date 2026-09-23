import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
export const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../..",
);
dotenv.config({ path: path.join(root, ".env") });
const schema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  PORT: z.coerce.number().default(3001),
  WEB_ORIGIN: z.string().url().default("http://127.0.0.1:5173"),
  DATABASE_URL: z.string().optional(),
  SESSION_SECRET: z.string().min(32).optional(),
  LLM_PROVIDER: z.enum(["fake", "gemini"]).default("fake"),
  LLM_MODEL: z.string().default("gemini-2.5-flash"),
  LLM_API_KEY: z.string().optional(),
  FREE_DAILY_LIMIT: z.coerce.number().int().positive().default(10),
  GLOBAL_DAILY_GENERATION_CAP: z.coerce.number().int().positive().default(1000),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  GOOGLE_CALLBACK_URL: z.string().optional(),
  STORAGE_ENDPOINT: z.string().optional(),
  STORAGE_BUCKET: z.string().optional(),
  STORAGE_ACCESS_KEY_ID: z.string().optional(),
  STORAGE_SECRET_ACCESS_KEY: z.string().optional(),
});
export const config = schema.parse(process.env);
if (config.LLM_PROVIDER === "gemini" && !config.LLM_API_KEY)
  throw new Error("LLM_API_KEY is required for Gemini.");
if (
  config.NODE_ENV === "production" &&
  (!config.SESSION_SECRET ||
    !config.DATABASE_URL ||
    !config.STORAGE_BUCKET ||
    config.LLM_PROVIDER === "fake")
)
  throw new Error(
    "Production requires SESSION_SECRET, DATABASE_URL, S3 storage, and a real AI provider.",
  );
export const dataDir = process.env.DATA_DIR || path.join(root, ".data");
