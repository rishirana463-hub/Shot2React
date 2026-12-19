import { randomUUID } from "node:crypto";
import { fileTypeFromBuffer } from "file-type";
import sharp from "sharp";
import type { GenerationInput, Region } from "@shot2react/shared";
import type { Database, Queryable } from "./db.js";
import { drainStorageDeletions } from "./deletion.js";
import { ApiError } from "./services.js";
import { getImage, putImage } from "./storage.js";

async function prepare(file: Express.Multer.File) {
  const type = await fileTypeFromBuffer(file.buffer).catch(() => undefined);
  if (!type || !["image/png", "image/jpeg", "image/webp"].includes(type.mime))
    throw new ApiError(
      400,
      "INVALID_IMAGE",
      "Choose a valid PNG, JPG, or WebP screenshot.",
    );
  try {
    const { data, info } = await sharp(file.buffer, {
      limitInputPixels: 40_000_000,
      animated: false,
    })
      .rotate()
      .resize({
        width: 1600,
        height: 1600,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: 88 })
      .toBuffer({ resolveWithObject: true });
    return {
      key: randomUUID() + ".webp",
      data,
      width: info.width,
      height: info.height,
    };
  } catch {
    throw new ApiError(
      400,
      "INVALID_IMAGE",
      "This image is corrupt or too large to decode.",
    );
  }
}

export async function createProject(
  db: Database,
  userId: string,
  title: string,
  files: Express.Multer.File[],
) {
  const id = randomUUID();
  // Decode sequentially to bound peak memory and validate all inputs before storing any.
  const images = [];
  for (const file of files) images.push(await prepare(file));
  const [primary, ...extra] = images;
  try {
    for (const image of images) await putImage(image.key, image.data);
    await db.transaction(async (tx) => {
      await tx.query(
        "INSERT INTO projects(id,user_id,title,image_key,image_width,image_height) VALUES($1,$2,$3,$4,$5,$6)",
        [id, userId, title, primary.key, primary.width, primary.height],
      );
      for (const [i, image] of extra.entries())
        await tx.query(
          "INSERT INTO project_images(project_id,position,image_key,width,height) VALUES($1,$2,$3,$4,$5)",
          [id, i + 1, image.key, image.width, image.height],
        );
    });
  } catch (error) {
    for (const { key } of images)
      await db.query(
        "INSERT INTO storage_deletions(image_key) VALUES($1) ON CONFLICT DO NOTHING",
        [key],
      );
    await drainStorageDeletions(db);
    throw error;
  }
  return { id, title };
}

export type Reference = { image_key: string; width: number; height: number };
export async function references(
  db: Queryable,
  projectId: string,
): Promise<Reference[]> {
  return (
    await db.query(
      "SELECT image_key,width,height FROM project_images WHERE project_id=$1 ORDER BY position",
      [projectId],
    )
  ).rows;
}

async function crop(image: Buffer, area: Region) {
  const { width, height } = await sharp(image).metadata();
  const left = Math.floor(width * area.x),
    top = Math.floor(height * area.y);
  return sharp(image)
    .extract({
      left,
      top,
      width: Math.max(
        1,
        Math.min(width - left, Math.round(width * area.width)),
      ),
      height: Math.max(
        1,
        Math.min(height - top, Math.round(height * area.height)),
      ),
    })
    .webp()
    .toBuffer();
}

export async function generationReferences(
  primary: string,
  extra: Reference[],
  input: GenerationInput,
) {
  const images = await Promise.all(
    [primary, ...extra.map((i) => i.image_key)].map(getImage),
  );
  const { region, tokens } = input;
  const instructions = [input.instruction];
  if (region)
    instructions.push(
      "Change only the selected area in reference " +
        (region.index + 1) +
        ". Coordinates are fractions measured from the top left. " +
        JSON.stringify(region),
    );
  if (tokens)
    instructions.push(
      "Replace the design palette and font families in order using these values. " +
        JSON.stringify(tokens),
    );
  return {
    image: images[0],
    references: images.slice(1),
    regionImage: region ? await crop(images[region.index], region) : undefined,
    instruction: instructions.join("\n"),
  };
}
