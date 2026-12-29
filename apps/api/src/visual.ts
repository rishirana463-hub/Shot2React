import { fork } from "node:child_process";
import sharp from "sharp";
import { compareVisual, type Layout } from "./renderer/compare.js";

export class PreviewRenderError extends Error {}

type Render = { screenshot: Buffer; layout: Layout };

function capture(
  code: string,
  width: number,
  height: number,
  signal: AbortSignal,
) {
  // Don't inherit the API's database, provider, storage or session credentials.
  const env: NodeJS.ProcessEnv = { NODE_ENV: "production" };
  for (const key of [
    "SystemRoot",
    "TEMP",
    "TMP",
    "TMPDIR",
    "LOCALAPPDATA",
    "HOME",
    "PLAYWRIGHT_BROWSERS_PATH",
  ])
    if (process.env[key]) env[key] = process.env[key];
  return new Promise<Render>((resolve, reject) => {
    const worker = fork(new URL("./renderer/worker.ts", import.meta.url), {
      execArgv: ["--import", "tsx", "--max-old-space-size=256"],
      serialization: "advanced",
      stdio: ["ignore", "ignore", "ignore", "ipc"],
      env,
    });
    const cancel = () => {
      reject(signal.reason);
      if (worker.connected) worker.disconnect();
      // Allow Playwright to close Chrome first. Also bound a stuck compiler.
      setTimeout(() => worker.kill("SIGKILL"), 1500).unref();
    };
    signal.addEventListener("abort", cancel, { once: true });
    worker.once(
      "message",
      (result: Render | { error: string; invalidCode: boolean }) => {
        if ("error" in result)
          reject(
            result.invalidCode
              ? new PreviewRenderError(result.error)
              : new Error(result.error),
          );
        else resolve(result);
      },
    );
    worker.once("error", reject);
    worker.once("exit", () => {
      signal.removeEventListener("abort", cancel);
      reject(new Error("Visual renderer exited without completing."));
    });
    worker.send({ code, width, height });
  });
}

// Probe with a trusted component before starting a paid model request. Share
// concurrent probes and let the host recover from temporary launch failures.
let probe: Promise<boolean> | undefined;
export function rendererAvailable() {
  if (process.env.SHOT2REACT_API === "vercel") return Promise.resolve(false);
  return (probe ??= capture(
    "export default function App(){return <main/>}",
    32,
    32,
    AbortSignal.timeout(20_000),
  ).then(
    () => true,
    () => {
      setTimeout(() => {
        probe = undefined;
      }, 60_000).unref();
      return false;
    },
  ));
}

export async function verifyRender(
  image: Buffer,
  code: string,
  signal: AbortSignal,
) {
  // Fast mode remains usable on hosts without sandboxed Chromium.
  if (!(await rendererAvailable())) return;
  await renderAtReferenceSize(image, code, signal);
}

async function renderAtReferenceSize(
  image: Buffer,
  code: string,
  signal: AbortSignal,
) {
  signal.throwIfAborted();
  const { width, height } = await sharp(image, {
    limitInputPixels: 4_194_304,
  }).metadata();
  if (width > 2048 || height > 2048)
    throw new Error("Screenshot dimensions exceed the visual renderer limit.");
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(20_000)]);
  deadline.throwIfAborted();
  return capture(code, width, height, deadline);
}

export async function scoreVisual(
  image: Buffer,
  code: string,
  signal: AbortSignal,
) {
  const { screenshot, layout } = await renderAtReferenceSize(
    image,
    code,
    signal,
  );
  const result = await compareVisual(image, screenshot, layout);
  signal.throwIfAborted();
  return result;
}
