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
  LLM_PROVIDER: z.enum(["fake", "gemini"]).optional(),
  LLM_MODEL: z.string().trim().min(1).default("gemini-3.5-flash-lite"),
  LLM_FALLBACK_MODEL: z
    .string()
    .trim()
    .regex(/^(gemini-[a-z0-9.-]+)?$/)
    .optional(),
  LLM_API_KEY: z.string().trim().optional(),
  LLM_INPUT_USD_PER_MILLION: z.coerce
    .number()
    .finite()
    .nonnegative()
    .optional(),
  LLM_OUTPUT_USD_PER_MILLION: z.coerce
    .number()
    .finite()
    .nonnegative()
    .optional(),
  FREE_DAILY_LIMIT: z.coerce.number().int().positive().default(10),
  GLOBAL_DAILY_GENERATION_CAP: z.coerce.number().int().positive().default(1000),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  GOOGLE_CALLBACK_URL: z.string().optional(),
  STORAGE_ENDPOINT: z.string().optional(),
  STORAGE_BUCKET: z.string().optional(),
  BLOB_STORE_ID: z.string().optional(),
  STORAGE_ACCESS_KEY_ID: z.string().optional(),
  STORAGE_SECRET_ACCESS_KEY: z.string().optional(),
});
export function resolveProvider(provider?: "fake" | "gemini", key?: string) {
  if (key?.trim()) return "gemini";
  if (provider === "gemini")
    throw new Error("LLM_API_KEY is required for Gemini.");
  return "fake";
}
const parsed = schema.safeParse(process.env);
if (!parsed.success)
  throw new Error(
    "Invalid configuration for " +
      parsed.error.issues.map((issue) => issue.path.join(".")).join(", "),
  );
const settings = parsed.data;
export const config = {
  ...settings,
  LLM_PROVIDER: resolveProvider(settings.LLM_PROVIDER, settings.LLM_API_KEY),
};
export function generationCost(
  input: number,
  output: number,
  inputRate?: number,
  outputRate?: number,
) {
  if (inputRate === undefined || outputRate === undefined) return null;
  return (input * inputRate + output * outputRate) / 1_000_000;
}
export function estimatedCost(input: number, output: number) {
  const standard = config.LLM_MODEL === "gemini-3.5-flash-lite";
  return generationCost(
    input,
    output,
    config.LLM_INPUT_USD_PER_MILLION ?? (standard ? 0.3 : undefined),
    config.LLM_OUTPUT_USD_PER_MILLION ?? (standard ? 2.5 : undefined),
  );
}
if (
  config.NODE_ENV === "production" &&
  (!config.SESSION_SECRET ||
    config.SESSION_SECRET.startsWith("replace-with-") ||
    !config.WEB_ORIGIN.startsWith("https://") ||
    new URL(config.WEB_ORIGIN).origin !== config.WEB_ORIGIN ||
    Boolean(config.STORAGE_SECRET_ACCESS_KEY) !==
      Boolean(config.STORAGE_ACCESS_KEY_ID) ||
    !config.DATABASE_URL ||
    (!config.STORAGE_BUCKET && !config.BLOB_STORE_ID) ||
    config.LLM_PROVIDER === "fake")
)
  throw new Error(
    "Production requires a unique SESSION_SECRET, HTTPS WEB_ORIGIN, DATABASE_URL, S3 or private Blob storage, and a real AI provider.",
  );
export const dataDir = process.env.DATA_DIR || path.join(root, ".data");
