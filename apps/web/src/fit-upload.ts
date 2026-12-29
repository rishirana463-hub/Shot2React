// Preserve originals whenever they fit. Leave room for multipart headers
// and use the same maximum dimensions as the API for larger batches.
export async function fitUpload(files: File[], budget?: number) {
  if (!budget || files.reduce((sum, file) => sum + file.size, 0) <= budget)
    return files;

  const output: File[] = [];
  const limit = Math.floor(budget / files.length);
  for (const file of files) {
    if (file.size <= limit) {
      output.push(file);
      continue;
    }
    const image = await createImageBitmap(file).catch(() => null);
    if (!image)
      throw new Error("Could not read this screenshot. Try a smaller image.");
    try {
      const canvas = document.createElement("canvas");
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Try fewer or smaller screenshots.");
      let resized: Blob | null = null;
      for (const edge of [1600, 1200, 900, 640]) {
        const scale = Math.min(1, edge / Math.max(image.width, image.height));
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        resized = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, "image/webp", 0.9),
        );
        if (resized && resized.size <= limit) break;
      }
      if (!resized || resized.size > limit)
        throw new Error("Try fewer or smaller screenshots.");
      output.push(new File([resized], file.name, { type: resized.type }));
    } finally {
      image.close();
    }
  }
  return output;
}
