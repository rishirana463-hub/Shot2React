import { useState } from "react";

type Band = { top: number; height: number };

// Find strong horizontal seams in a small, local copy of the reference.
// No inferred component names or fixed boxes on featureless images.
export function detectBands(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
): Band[] {
  const seams: { row: number; score: number }[] = [];
  const stride = width * 4;
  for (let row = 1; row < height; row++) {
    let score = 0;
    for (let i = row * stride; i < (row + 1) * stride; i += 4)
      for (let c = 0; c < 3; c++)
        score += Math.abs(pixels[i + c] - pixels[i - stride + c]);
    if (score > width * 3 * 8) seams.push({ row, score });
  }
  // Prefer the middle of an empty gutter over a high-contrast edge inside
  // a heading or chart. Use edges only when no meaningful gap is present.
  const gaps: { row: number; score: number }[] = [];
  let start = -1;
  for (let y = 0; y < height; y++) {
    let different = 0;
    const left = y * stride;
    for (let i = left; i < left + stride; i += 4) {
      if (
        Math.abs(pixels[i] - pixels[left]) +
          Math.abs(pixels[i + 1] - pixels[left + 1]) +
          Math.abs(pixels[i + 2] - pixels[left + 2]) >
        12
      )
        different++;
    }
    if (different <= width * 0.025) {
      if (start < 0) start = y;
    } else if (start >= 0) {
      if (start > 0 && y - start >= 3)
        gaps.push({ row: Math.round((start + y) / 2), score: y - start });
      start = -1;
    }
  }
  const cuts = [0, height];
  for (const candidates of [gaps, seams]) {
    for (const { row } of candidates.sort((a, b) => b.score - a.score)) {
      if (cuts.every((y) => Math.abs(y - row) >= height * 0.17)) cuts.push(row);
      if (cuts.length === 5) break;
    }
    if (cuts.length > 2) break;
  }
  if (cuts.length === 2) return [];
  cuts.sort((a, b) => a - b);
  return cuts.slice(1).map((end, i) => ({
    top: (cuts[i] * 100) / height,
    height: ((end - cuts[i]) * 100) / height,
  }));
}

export function Scanner({ src, stage }: { src: string; stage: string }) {
  const [bands, setBands] = useState<Band[]>([]);
  return (
    <div className="generation-skeleton scan-bed">
      <div className="scan-target">
        <img
          src={src}
          alt="Scanning the reference screenshot"
          onLoad={(e) => {
            const canvas = document.createElement("canvas");
            canvas.width = 96;
            canvas.height = 100;
            const context = canvas.getContext("2d");
            if (!context) return;
            try {
              context.drawImage(e.currentTarget, 0, 0, 96, 100);
              setBands(
                detectBands(context.getImageData(0, 0, 96, 100).data, 96, 100),
              );
            } catch {
              // A signed cross-origin image may display but disallow pixel reads.
              setBands([]);
            }
          }}
        />
        {bands.map(({ top, height }, i) => (
          <span
            key={top}
            className="scan-region"
            style={{
              top: top + "%",
              height: height + "%",
              animationDelay: i * 110 + "ms",
            }}
          >
            {" "}
            <b>Area 0{i + 1}</b>
          </span>
        ))}
        <i className="scan-beam" aria-hidden="true" />
      </div>
      <h2 role="status">{stage}</h2>
    </div>
  );
}
