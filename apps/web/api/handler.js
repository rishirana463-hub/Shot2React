// The same repository also supports static showcase and external API builds.
export default async function handler(req, res) {
  if (
    process.env.SHOT2REACT_API !== "vercel" ||
    process.env.VITE_SHOWCASE_ONLY === "1"
  ) {
    res.writeHead(404).end();
    return;
  }
  const server = await import("../.server/handler.mjs");
  return server.default(req, res);
}
