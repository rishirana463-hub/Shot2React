import { Writable } from "node:stream";
import { expect, test } from "vitest";
import { sendFrame } from "../apps/api/src/stream";

function slowConnection() {
  let finish!: () => void;
  const stream = new Writable({
    highWaterMark: 1,
    write(chunk, encoding, callback) {
      finish = callback;
    },
  });
  return { stream, flush: () => finish() };
}

test("slow clients pause the producer until the socket drains", async () => {
  const { stream, flush } = slowConnection();
  let sent = false;
  const pending = sendFrame(stream, new AbortController().signal, "stage", {
    text: "Testing",
  }).then(() => {
    sent = true;
  });
  await new Promise((resolve) => setImmediate(resolve));
  expect(stream.writableNeedDrain).toBe(true);
  expect(sent).toBe(false);
  flush();
  await pending;
  expect(sent).toBe(true);
  expect(stream.listenerCount("close")).toBe(0);
  stream.end();
});

test.each(["disconnect", "cancel"])(
  "a blocked producer releases listeners on %s",
  async (reason) => {
    const { stream } = slowConnection();
    const controller = new AbortController();
    const pending = sendFrame(stream, controller.signal, "delta", {
      text: "1",
    });
    if (reason === "cancel") controller.abort();
    else stream.destroy();
    await expect(pending).rejects.toThrow();
    expect(stream.listenerCount("drain")).toBe(0);
    expect(stream.listenerCount("close")).toBe(0);
    stream.destroy();
  },
);
