import pixelmatch from "pixelmatch";
import sharp from "sharp";

export type Layout = { overflowX: number; overflowY: number };

function luminance(data: Buffer, i: number) {
  return data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
}

// Locate strong section boundaries by averaging gradients over whole lines,
// so isolated text strokes contribute less than a full-width section change.
function dominantEdges(data: Buffer, width: number, height: number) {
  const rows = new Float64Array(height);
  const columns = new Float64Array(width);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = 4 * (y * width + x);
      const value = luminance(data, i);
      if (y)
        rows[y] += Math.abs(value - luminance(data, i - 4 * width)) / width;
      if (x) columns[x] += Math.abs(value - luminance(data, i - 4)) / height;
    }
  }
  const position = (line: Float64Array) => {
    const peak = Math.max(...line);
    return peak >= 20
      ? Math.round((100 * line.indexOf(peak)) / line.length)
      : null;
  };
  return { horizontal: position(rows), vertical: position(columns) };
}

// Mean SSIM over non-overlapping 8×8 luminance windows, including edge tiles.
function structuralSimilarity(
  a: Buffer,
  b: Buffer,
  width: number,
  height: number,
) {
  const c1 = (0.01 * 255) ** 2;
  const c2 = (0.03 * 255) ** 2;
  let total = 0;
  for (let y = 0; y < height; y += 8) {
    for (let x = 0; x < width; x += 8) {
      let n = 0,
        sumA = 0,
        sumB = 0,
        aa = 0,
        bb = 0,
        ab = 0;
      for (let row = y; row < Math.min(y + 8, height); row++) {
        for (let col = x; col < Math.min(x + 8, width); col++) {
          const offset = (row * width + col) * 4;
          const u = luminance(a, offset),
            v = luminance(b, offset);
          n++;
          sumA += u;
          sumB += v;
          aa += u * u;
          bb += v * v;
          ab += u * v;
        }
      }
      const u = sumA / n,
        v = sumB / n;
      const contrast =
        (2 * (ab / n - u * v) + c2) / (aa / n - u * u + bb / n - v * v + c2);
      total += (n * contrast * (2 * u * v + c1)) / (u * u + v * v + c1);
    }
  }
  return Math.min(1, total / (width * height));
}

export async function compareVisual(
  image: Buffer,
  screenshot: Buffer,
  layout: Layout,
) {
  const pixels = (input: Buffer) =>
    sharp(input, { limitInputPixels: 4_194_304 })
      .resize({
        width: 512,
        height: 512,
        fit: "inside",
        withoutEnlargement: true,
      })
      .flatten({ background: "white" })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
  const [original, render] = await Promise.all([
    pixels(image),
    pixels(screenshot),
  ]);
  const { width, height } = original.info;
  if (render.info.width !== width || render.info.height !== height)
    throw new Error("Unexpected render dimensions.");
  const mask = Buffer.alloc(width * height * 4);
  const different = pixelmatch(
    original.data,
    render.data,
    mask,
    width,
    height,
    {
      threshold: 0.1,
      diffMask: true,
    },
  );
  const pixelSimilarity = 1 - different / (width * height);
  const ssim = structuralSimilarity(original.data, render.data, width, height);
  const regions = [
    "top left",
    "top center",
    "top right",
    "middle left",
    "center",
    "middle right",
    "bottom left",
    "bottom center",
    "bottom right",
  ].map((name) => ({ name, count: 0 }));
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (mask[(y * width + x) * 4 + 3])
        regions[Math.floor((y * 3) / height) * 3 + Math.floor((x * 3) / width)]
          .count++;
  const areas = regions
    .filter((r) => r.count)
    .sort((a, b) => b.count - a.count)
    .slice(0, 3)
    .map((r) => r.name);
  const target = dominantEdges(original.data, width, height);
  const actual = dominantEdges(render.data, width, height);
  const feedback = [
    `SSIM ${ssim.toFixed(3)}, ${((1 - pixelSimilarity) * 100).toFixed(1)}% pixels differ.`,
    areas.length ? `Largest differences in the ${areas.join(", ")}.` : "",
    ...(["horizontal", "vertical"] as const).map((axis) =>
      target[axis] === actual[axis]
        ? ""
        : `Strongest ${axis} edge, reference ${target[axis] === null ? "absent" : target[axis] + "%"}, render ${actual[axis] === null ? "absent" : actual[axis] + "%"}.`,
    ),
    `Horizontal overflow ${layout.overflowX}px, vertical overflow ${layout.overflowY}px.`,
  ]
    .filter(Boolean)
    .join(" ");
  // Scrolling vertically can be intentional. Horizontal clipping usually isn't.
  const score = Math.max(
    0,
    (ssim + pixelSimilarity) / 2 - (layout.overflowX > 0 ? 0.1 : 0),
  );
  return { score, feedback, ssim, pixelSimilarity };
}
