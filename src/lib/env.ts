const TEMPORARY_URL_PATTERNS = [
  /^https?:\/\/localhost(?::\d+)?/i,
  /^https?:\/\/127\.0\.0\.1(?::\d+)?/i,
  /^https?:\/\/\[::1\](?::\d+)?/i,
  /^https?:\/\/[a-z0-9-]+-[a-z0-9-]+-[a-z0-9-]+\.vercel\.app/i,
  /^https?:\/\/.*-git-.*\.vercel\.app/i,
];

/**
 * Returns the configured canonical base URL for permanent /r/[shortCode] links.
 * Falls back to empty string if not configured so callers can handle gracefully.
 */
export function getCanonicalAppUrl(): string {
  const raw = process.env.NEXT_PUBLIC_APP_URL?.trim() ?? '';
  return raw.replace(/\/+$/, '');
}

/**
 * Checks whether a URL looks like a temporary local or preview deployment URL
 * that should NOT be printed onto physical visiting cards.
 */
export function isTemporaryDeploymentUrl(url: string): boolean {
  return TEMPORARY_URL_PATTERNS.some((pattern) => pattern.test(url.trim()));
}

/**
 * Builds the permanent redirect URL for a given shortCode.
 */
export function buildPermanentRedirectUrl(shortCode: string, baseUrl?: string): string {
  const base = (baseUrl ?? getCanonicalAppUrl()).replace(/\/+$/, '');
  if (!base) {
    return `/r/${shortCode}`;
  }
  return `${base}/r/${shortCode}`;
}

export function getMongoUri(): string {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) {
    throw new Error('Database configuration missing: MONGODB_URI is not set.');
  }
  return uri;
}
