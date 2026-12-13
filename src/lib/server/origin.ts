/**
 * The origin the visitor actually used for this request. A self-hosted `next start` behind a
 * proxy can report `http://localhost:3000` in request.url, so the forwarded host wins; on
 * Vercel the forwarded host is the deployment's own (drops-black.vercel.app on prod).
 */
export function requestOrigin(request: Request): string {
  const url = new URL(request.url);
  const host = (request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? "").split(",")[0].trim();
  if (host === "") return url.origin;
  const proto = (request.headers.get("x-forwarded-proto") ?? url.protocol.replace(/:$/, "")).split(",")[0].trim();
  return `${proto === "http" ? "http" : "https"}://${host}`;
}
