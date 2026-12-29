export class HttpError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}
export const sessionExpired = "shot2react:session-expired";
export async function apiResponse(url: string, options: RequestInit = {}) {
  const res = await fetch("/api" + url, { credentials: "include", ...options });
  // /me handles guest sessions itself. Failed login attempts do not end a session.
  if (
    res.status === 401 &&
    !(url === "/me" && !options.method) &&
    !url.startsWith("/auth/") &&
    !url.startsWith("/public/")
  )
    window.dispatchEvent(new Event(sessionExpired));
  return res;
}
export async function api<T = any>(
  url: string,
  options: RequestInit = {},
): Promise<T> {
  const res = await apiResponse(url, {
    ...options,
    headers: {
      ...(options.body instanceof FormData
        ? {}
        : { "Content-Type": "application/json" }),
      ...options.headers,
    },
  });
  if (res.status === 413 && options.body instanceof FormData)
    throw new HttpError(
      "Upload too large. Try fewer or smaller screenshots.",
      413,
    );
  const body = await res.json();
  if (!res.ok)
    throw new HttpError(
      body.error?.message || "Something went wrong.",
      res.status,
    );
  return body;
}
export const json = (body: unknown, method = "POST"): RequestInit => ({
  method,
  body: JSON.stringify(body),
});
export const date = (s: string) =>
  new Date(s).toLocaleDateString(undefined, { month: "short", day: "numeric" });
export async function copy(text: string) {
  await navigator.clipboard.writeText(text);
}
