import { z } from "zod";
export const credentials = z.object({
  email: z
    .string()
    .email()
    .max(254)
    .transform((v) => v.toLowerCase().trim()),
  password: z.string().min(10, "Use at least 10 characters").max(128),
});
export const registration = credentials.extend({
  name: z.string().trim().min(1).max(80),
});
export const optionsSchema = z.object({
  typescript: z.boolean().default(false),
  responsive: z.boolean().default(true),
  fidelity: z.enum(["fast", "high"]).optional(),
});
const fraction = z.number().min(0).max(1);
const regionSchema = z
  .object({
    index: z.number().int().min(0).max(3),
    x: fraction.lt(1),
    y: fraction.lt(1),
    width: fraction.positive(),
    height: fraction.positive(),
  })
  .refine(
    (r) => r.x + r.width <= 1.0000001 && r.y + r.height <= 1.0000001,
    "Keep the selected area inside the reference.",
  );
export type Region = z.infer<typeof regionSchema>;
const tokensSchema = z.object({
  colors: z
    .array(z.string().regex(/^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i))
    .max(64),
  fonts: z.array(z.string().trim().min(1).max(80)).max(32),
});
export type DesignTokens = z.infer<typeof tokensSchema>;
export const generationSchema = z
  .object({
    instruction: z.string().trim().max(1000).default(""),
    baseVersionNo: z.number().int().positive().max(2147483647).optional(),
    options: optionsSchema.prefault({}),
    region: regionSchema.optional(),
    tokens: tokensSchema.optional(),
  })
  .refine(
    (input) => input.baseVersionNo || !(input.region || input.tokens),
    "Choose a version before editing a region or design tokens.",
  );
export type GenerationOptions = z.infer<typeof optionsSchema>;
export type GenerationInput = z.infer<typeof generationSchema>;
export type User = { id: string; name: string; email: string };
export type Usage = { used: number; limit: number; resetsAt: string };
export type Version = {
  id: string;
  idempotency_key?: string | null;
  version_no: number;
  name?: string | null;
  base_version_no: number | null;
  instruction: string;
  options: GenerationOptions;
  code: string;
  previewCode?: string | null;
  files?: Record<string, string> | null;
  analysis?: { colors: string[]; fonts: string[] } | null;
  visual_score?: number | null;
  created_at: string;
  status: string;
  rating?: number;
  comment?: string;
};
export type Project = {
  imageUrls?: string[];
  references?: { width: number; height: number }[];
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
  image_width: number;
  image_height: number;
  version_count?: number;
  versions?: Version[];
  shares?: Share[];
};
export type Share = {
  id: string;
  token: string;
  version_no: number;
  revoked_at: string | null;
};
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export function validateImage(file: { size: number; type: string }) {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type))
    return "Choose a PNG, JPG, or WebP image.";
  if (file.size > MAX_UPLOAD_BYTES)
    return "Your screenshot must be 5 MB or smaller.";
  if (!file.size) return "This image is empty.";
  return null;
}
export class SSEParser {
  private buffer = "";
  push(chunk: string): Array<{ event: string; data: any }> {
    this.buffer = (this.buffer + chunk).replace(/\r\n/g, "\n");
    const frames = this.buffer.split("\n\n");
    this.buffer = frames.pop() || "";
    return frames.flatMap((frame) => {
      let event = "message";
      const data: string[] = [];
      for (const line of frame.split("\n")) {
        if (line.startsWith("event:")) event = line.slice(6).trim();
        if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
      }
      return data.length ? [{ event, data: JSON.parse(data.join("\n")) }] : [];
    });
  }
}
