interface RateLimitEntry {
  timestamps: number[];
}

const store = new Map<string, RateLimitEntry>();
const MAX_KEYS = 10_000;

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: number;
  backend?: 'memory' | 'upstash';
}

export function isDistributedRateLimitConfigured(): boolean {
  return Boolean(
    process.env.UPSTASH_REDIS_REST_URL?.trim() &&
      process.env.UPSTASH_REDIS_REST_TOKEN?.trim()
  );
}

/**
 * Lightweight in-memory sliding-window rate limiter (sync).
 * Used directly in local/unit tests and as fallback when Upstash Redis is not configured.
 */
export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number
): RateLimitResult {
  const now = Date.now();
  const windowStart = now - windowMs;

  if (store.size > MAX_KEYS) {
    const keysToDelete = Array.from(store.keys()).slice(0, Math.floor(MAX_KEYS / 2));
    for (const k of keysToDelete) {
      store.delete(k);
    }
  }

  const entry = store.get(key) ?? { timestamps: [] };
  entry.timestamps = entry.timestamps.filter((ts) => ts > windowStart);

  if (entry.timestamps.length >= limit) {
    const oldestInWindow = entry.timestamps[0] ?? now;
    store.set(key, entry);
    return {
      allowed: false,
      remaining: 0,
      resetAt: oldestInWindow + windowMs,
      backend: 'memory',
    };
  }

  entry.timestamps.push(now);
  store.set(key, entry);

  return {
    allowed: true,
    remaining: Math.max(0, limit - entry.timestamps.length),
    resetAt: now + windowMs,
    backend: 'memory',
  };
}

/**
 * Distributed rate limiter using Upstash Redis REST pipeline when configured,
 * falling back cleanly to the in-memory sliding window (`checkRateLimit`).
 *
 * MVP Serverless Limitation:
 * When UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are not set, the
 * in-memory fallback is scoped per Vercel serverless isolate (not shared across
 * concurrent cold/warm instances). It still protects local/single-instance
 * deployments and preserves 429 enforcement on login, register, and redirects.
 */
export async function checkDistributedRateLimit(
  key: string,
  limit: number,
  windowMs: number
): Promise<RateLimitResult> {
  const restUrl = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const restToken = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();

  if (!restUrl || !restToken) {
    return checkRateLimit(key, limit, windowMs);
  }

  try {
    const windowSec = Math.max(1, Math.ceil(windowMs / 1000));
    const bucketKey = `qrz:rl:${key}:${Math.floor(Date.now() / windowMs)}`;
    const res = await fetch(`${restUrl.replace(/\/+$/, '')}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${restToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify([
        ['INCR', bucketKey],
        ['EXPIRE', bucketKey, windowSec, 'NX'],
      ]),
    });

    if (!res.ok) {
      return checkRateLimit(key, limit, windowMs);
    }

    const data = (await res.json()) as [{ result?: number }, unknown];
    const count = Number(data?.[0]?.result ?? 1);
    return {
      allowed: count <= limit,
      remaining: Math.max(0, limit - count),
      resetAt: Date.now() + windowMs,
      backend: 'upstash',
    };
  } catch {
    return checkRateLimit(key, limit, windowMs);
  }
}

export function getClientIp(headers: Headers): string {
  const forwarded = headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  return headers.get('x-real-ip')?.trim() || 'unknown';
}

export function resetRateLimiterForTests(): void {
  store.clear();
}
