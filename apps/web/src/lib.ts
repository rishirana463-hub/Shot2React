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
export async function sampleImage(): Promise<File> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1100" height="800"><rect width="1100" height="800" fill="#f4f3eb"/><g fill="#293e32" font-family="Georgia"><text x="65" y=" seventy" font-size="25"> </text><text x="65" y=" seventy" font-size="25"> </text><text x="65" y="70" font-size="25">✳ form &amp; field</text><text x="750" y="70" font-family="Arial" font-size="15">Our work     The studio     Let's talk ↗</text><path d="M65 100H1035" stroke="#b8c1b4"/><text x="65" y="175" font-family="Arial" font-size="13" letter-spacing="3">INDEPENDENT DESIGN STUDIO · EST. 2024</text><text x="65" y="270" font-size="78">Good things</text><text x="65" y="355" font-size="78">grow from <tspan font-style="italic">great design.</tspan></text><text x="65" y="409" font-family="Arial" font-size="17">We turn thoughtful ideas into brands and digital</text><text x="65" y="436" font-family="Arial" font-size="17">experiences that feel a little more human.</text><rect x="65" y="469" width="205" height="46" rx="23" fill="#2f5843"/><text x="89" y="499" font-family="Arial" fill="white" font-size="15">Explore our work      →</text><rect x="65" y="560" width="470" height="175" rx="18" fill="#d6dfc6"/><rect x="555" y="560" width="480" height="175" rx="18" fill="#e4d6c5"/><text x="92" y="600" font-family="Arial" font-size="12">BRAND STRATEGY · IDENTITY</text><text x="92" y="693" font-size="66">bloom®</text><text x="584" y="600" font-family="Arial" font-size="12">DIGITAL EXPERIENCE</text><text x="584" y="693" font-size="57" font-style="italic">slow living.</text><text x="65" y="778" font-size="12" font-family="Arial">Thoughtful by nature.</text></g></svg>`;
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = 1100;
    canvas.height = 800;
    canvas.getContext("2d")!.drawImage(image, 0, 0);
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("Could not create sample."))),
        "image/png",
      ),
    );
    return new File([blob], "form-and-field.png", { type: "image/png" });
  } finally {
    URL.revokeObjectURL(url);
  }
}
