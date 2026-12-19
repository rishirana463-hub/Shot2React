import { afterEach, describe, expect, it, vi } from "vitest";
import { startCleanupJob } from "../apps/api/src/cleanup";

afterEach(() => vi.useRealTimers());
describe("cleanup scheduler", () => {
  it("runs once a minute, reports failure, retries next minute, and stops", async () => {
    vi.useFakeTimers();
    const db = {
      query: vi
        .fn()
        .mockRejectedValueOnce(new Error("offline"))
        .mockImplementation(async (sql: string) => ({
          rows: sql.includes("count(*)") ? [{ n: 0 }] : [],
        })),
    };
    const onError = vi.fn();
    const stop = startCleanupJob(db, onError);
    await vi.advanceTimersByTimeAsync(59_999);
    expect(db.query).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(onError).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(60_000);
    const calls = db.query.mock.calls.length;
    expect(calls).toBeGreaterThan(1);
    stop();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(db.query).toHaveBeenCalledTimes(calls);
  });
});
