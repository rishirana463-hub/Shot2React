import fs from "node:fs/promises";
import path from "node:path";
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import { config, dataDir } from "./config.js";
const s3 = config.STORAGE_BUCKET
  ? new S3Client({
      region: "auto",
      endpoint: config.STORAGE_ENDPOINT || undefined,
      forcePathStyle: true,
      credentials: config.STORAGE_ACCESS_KEY_ID
        ? {
            accessKeyId: config.STORAGE_ACCESS_KEY_ID,
            secretAccessKey: config.STORAGE_SECRET_ACCESS_KEY || "",
          }
        : undefined,
    })
  : null;
const location = (key: string) => {
  if (!/^[a-f0-9-]+\.webp$/.test(key)) throw new Error("Invalid storage key");
  return path.join(dataDir, "images", key);
};
export async function putImage(key: string, data: Buffer) {
  if (s3)
    await s3.send(
      new PutObjectCommand({
        Bucket: config.STORAGE_BUCKET,
        Key: key,
        Body: data,
        ContentType: "image/webp",
      }),
    );
  else if (config.BLOB_STORE_ID) {
    const { put } = await import("@vercel/blob");
    await put(key, data, {
      access: "private",
      addRandomSuffix: false,
      contentType: "image/webp",
    });
  } else {
    await fs.mkdir(path.join(dataDir, "images"), { recursive: true });
    await fs.writeFile(location(key), data);
  }
}
export async function getImage(key: string) {
  if (s3) {
    const r = await s3.send(
      new GetObjectCommand({ Bucket: config.STORAGE_BUCKET, Key: key }),
    );
    return Buffer.from(await r.Body!.transformToByteArray());
  }
  if (config.BLOB_STORE_ID) {
    const { get } = await import("@vercel/blob");
    const blob = await get(key, { access: "private", useCache: false });
    if (!blob?.stream) throw new Error("Private screenshot unavailable");
    return Buffer.from(await new Response(blob.stream).arrayBuffer());
  }
  return fs.readFile(location(key));
}
export async function deleteImage(key: string) {
  if (s3)
    await s3.send(
      new DeleteObjectCommand({ Bucket: config.STORAGE_BUCKET, Key: key }),
    );
  else if (config.BLOB_STORE_ID) {
    const { del } = await import("@vercel/blob");
    await del(key);
  } else await fs.rm(location(key), { force: true });
}
