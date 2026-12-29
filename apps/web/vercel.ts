// Executed by Vercel during configuration, never included in the browser bundle.
const showcaseOnly = process.env.VITE_SHOWCASE_ONLY === "1";
const hosted = !showcaseOnly && process.env.SHOT2REACT_API === "vercel";
const origin = process.env.RENDER_API_ORIGIN;
if (
  !showcaseOnly &&
  !hosted &&
  (!origin ||
    !/^https:\/\/[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.onrender\.com$/.test(
      origin,
    ))
)
  throw new Error(
    "Set RENDER_API_ORIGIN to the Render service HTTPS origin without a trailing slash.",
  );

export const config = {
  framework: "vite",
  buildCommand: hosted
    ? "cd ../.. && npm install --workspaces --include-workspace-root --include=dev --ignore-scripts --no-audit --no-fund && node apps/api/build-vercel.mjs && npm run build -w apps/web"
    : "npm run build",
  ...(hosted && {
    functions: {
      "api/handler.js": {
        maxDuration: 300,
        includeFiles:
          "../../node_modules/{@types/{react,prop-types}/**,csstype/{package.json,index.d.ts},lucide-react/{package.json,dist/lucide-react.d.ts},typescript/lib/lib.*.d.ts,@esbuild/linux-x64/**}",
      },
    },
  }),
  outputDirectory: "dist",
  rewrites: [
    ...(showcaseOnly
      ? []
      : [
          {
            source: "/api/:path*",
            destination: hosted ? "/api/handler" : `${origin}/api/:path*`,
          },
        ]),
    { source: "/((?!api/).*)", destination: "/index.html" },
  ],
  headers: [
    {
      source: "/(.*)",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "X-Frame-Options", value: "DENY" },
        {
          key: "Permissions-Policy",
          value: "camera=(), microphone=(), geolocation=()",
        },
        {
          key: "Content-Security-Policy",
          value:
            "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self' data:; connect-src 'self' https://*.codesandbox.io wss://*.codesandbox.io; frame-src https://*.codesandbox.io; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self' https://stackblitz.com/run; frame-ancestors 'none'",
        },
      ],
    },
    {
      source: "/s/:path*",
      headers: [
        { key: "X-Robots-Tag", value: "noindex, nofollow" },
        { key: "Cache-Control", value: "no-store" },
      ],
    },
  ],
} as const;
