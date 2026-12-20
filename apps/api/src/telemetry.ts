import type { Request } from "express";

export type Failure = {
  requestId: string;
  category: "request" | "generation" | "readiness";
  status: number;
  reason?: string;
};
export type ErrorTracker = (failure: Failure) => void | Promise<void>;

// Only these fields leave the process. Never include request data, URLs or
// exception messages, which can include provider prompts or signed links.
export function reportFailure(
  req: Request,
  track: ErrorTracker | undefined,
  category: Failure["category"],
  status: number,
  reason?: string,
) {
  const failure = {
    requestId: String(req.id),
    category,
    status,
    ...(reason && { reason }),
  };
  req.log.error(failure, "Operation failed");
  if (track)
    void Promise.resolve()
      .then(() => track(failure))
      .catch(() =>
        req.log.warn(
          { requestId: failure.requestId },
          "Error tracker unavailable",
        ),
      );
}
