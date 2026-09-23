import { Zap } from "lucide-react";
import type { Usage } from "@shot2react/shared";

export function UsageMeter({
  usage,
  sample = false,
  dailyLimit = 10,
}: {
  usage?: Usage;
  sample?: boolean;
  dailyLimit?: number;
}) {
  const limit = usage?.limit ?? dailyLimit;
  const used = usage?.used ?? 0;
  const full = !!usage && used >= limit;
  return (
    <section className="usage-card" aria-label="Daily generation usage">
      <div>
        <span>
          <Zap size={13} /> {sample ? "Sample mode" : "Free plan"}
        </span>
        <span aria-live="polite">
          {usage ? `${used} / ${limit}` : `${limit} daily`}
        </span>
      </div>
      <div
        className="meter"
        role="meter"
        aria-label="Daily generations used"
        aria-valuemin={0}
        aria-valuemax={limit}
        aria-valuenow={Math.min(used, limit)}
        aria-valuetext={`${used} of ${limit} generations used`}
      >
        <span style={{ width: `${Math.min(100, (used / limit) * 100)}%` }} />
      </div>
      {usage ? (
        <p>
          {full ? "Daily limit reached. " : ""}Resets{" "}
          <time dateTime={usage.resetsAt}>
            {new Date(usage.resetsAt).toLocaleString()}
          </time>
          .
        </p>
      ) : (
        <p>
          {sample
            ? "Explore with a built-in sample generator."
            : "A fresh start every day at midnight UTC."}
        </p>
      )}
    </section>
  );
}
