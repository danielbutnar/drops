import "server-only";

type Bucket = { tokens: number; at: number };
const buckets = new Map<string, Bucket>();

/**
 * In-memory token bucket (per server instance; good enough to stop a runaway client, not a
 * distributed limit). Sized for a whole venue behind one IP: see the callers.
 */
export function takeToken(key: string, capacity: number, refillPerSecond: number): boolean {
  const now = Date.now();
  const bucket = buckets.get(key) ?? { tokens: capacity, at: now };
  bucket.tokens = Math.min(capacity, bucket.tokens + ((now - bucket.at) / 1000) * refillPerSecond);
  bucket.at = now;
  if (bucket.tokens < 1) {
    buckets.set(key, bucket);
    return false;
  }
  bucket.tokens -= 1;
  buckets.set(key, bucket);
  if (buckets.size > 5000) {
    for (const [k, b] of buckets) if (now - b.at > 600_000) buckets.delete(k);
  }
  return true;
}

export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  return forwarded?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "local";
}
