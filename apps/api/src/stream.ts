import type { Writable } from "node:stream";

export function frame(event: string, data: unknown) {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

// Pull the next provider event only when the HTTP response can accept more.
// A client can disappear before drain, including while a model call is pending.
export async function sendFrame(
  stream: Writable,
  signal: AbortSignal,
  event: string,
  data: unknown,
) {
  signal.throwIfAborted();
  if (!stream.writable) throw new Error("Stream closed.");
  if (stream.write(frame(event, data))) return;
  await new Promise<void>((resolve, reject) => {
    const clear = () => {
      stream.off("drain", ready);
      stream.off("error", failed);
      stream.off("close", closed);
      signal.removeEventListener("abort", closed);
    };
    const ready = () => {
      clear();
      resolve();
    };
    const failed = (error: Error) => {
      clear();
      reject(error);
    };
    const closed = () => failed(signal.reason ?? new Error("Stream closed."));
    stream.once("drain", ready);
    stream.once("error", failed);
    stream.once("close", closed);
    signal.addEventListener("abort", closed, { once: true });
    if (signal.aborted || !stream.writable) closed();
  });
}
