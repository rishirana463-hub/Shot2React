import { createHmac, timingSafeEqual } from "node:crypto";
import { ApiError } from "./services.js";

// Links are scoped to the authenticated owner, even when copied out of the UI.
// Sign in ten-minute windows so library polling doesn't reload every thumbnail.
export function mediaLinks(secret: string) {
  const sign = (
    owner: string,
    project: string,
    index: number,
    expires: string,
  ) =>
    createHmac("sha256", secret)
      .update(JSON.stringify(["reference-v1", owner, project, index, expires]))
      .digest("base64url");
  return {
    issue(owner: string, project: string, count = 1) {
      const expires = String((Math.floor(Date.now() / 600000) + 2) * 600);
      return Array.from(
        { length: count },
        (_, index) =>
          `/api/projects/${project}/references/${index}?expires=${expires}&signature=${sign(owner, project, index, expires)}`,
      );
    },
    verify(
      owner: string,
      project: string,
      index: number,
      query: Record<string, unknown>,
    ) {
      const { expires, signature } = query;
      if (
        typeof expires !== "string" ||
        !/^\d{10}$/.test(expires) ||
        Number(expires) * 1000 <= Date.now() ||
        typeof signature !== "string" ||
        !/^[A-Za-z0-9_-]{43}$/.test(signature) ||
        !timingSafeEqual(
          Buffer.from(signature),
          Buffer.from(sign(owner, project, index, expires)),
        )
      )
        throw new ApiError(
          403,
          "INVALID_REFERENCE_LINK",
          "This image link expired or is invalid. Reload the project.",
        );
    },
  };
}
