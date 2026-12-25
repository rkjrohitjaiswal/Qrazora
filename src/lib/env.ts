const TEMPORARY_URL_PATTERNS = [
  /^https?:\/\/localhost(?::\d+)?/i,
  /^https?:\/\/127\.0\.0\.1(?::\d+)?/i,
  /^https?:\/\/\[::1\](?::\d+)?/i,
  /^https?:\/\/[a-z0-9-]+-[a-z0-9-]+-[a-z0-9-]+\.vercel\.app/i,
  /^https?:\/\/.*-git-.*\.vercel\.app/i,
];

export type RuntimeEnvironment = 'production' | 'preview' | 'development';

/**
 * Determines the current runtime environment from Vercel / Node flags.
 */
export function getRuntimeEnvironment(): RuntimeEnvironment {
  if (process.env.VERCEL_ENV === 'production') return 'production';
  if (process.env.VERCEL_ENV === 'preview') return 'preview';
  if (process.env.VERCEL_ENV === 'development') return 'development';
  if (process.env.VERCEL && process.env.NODE_ENV === 'production') return 'production';
  return 'development';
}

/**
 * Extracts the database name from a MongoDB connection URI without exposing credentials.
 */
export function extractMongoDbName(uri: string): string {
  const match = uri.trim().match(/^mongodb(?:\+srv)?:\/\/[^/]+\/([^/?#]*)/i);
  return match?.[1]?.trim() ?? '';
}

/**
 * Returns the configured canonical base URL for permanent /r/[shortCode] links.
 * - Preview uses VERCEL_URL unless a non-production preview URL is explicitly set.
 * - Production uses NEXT_PUBLIC_APP_URL.
 * - Local development uses NEXT_PUBLIC_APP_URL (if non-production) or falls back to empty string / localhost.
 */
export function getCanonicalAppUrl(): string {
  const env = getRuntimeEnvironment();
  const configured = (process.env.NEXT_PUBLIC_APP_URL?.trim() ?? '').replace(/\/+$/, '');
  const vercelUrl = process.env.VERCEL_URL?.trim();

  if (env === 'preview') {
    if (configured && isTemporaryDeploymentUrl(configured)) {
      return configured;
    }
    if (vercelUrl) {
      return `https://${vercelUrl.replace(/^https?:\/\//i, '').replace(/\/+$/, '')}`;
    }
    return configured;
  }

  if (env === 'development') {
    if (configured && isTemporaryDeploymentUrl(configured)) {
      return configured;
    }
    return '';
  }

  return configured;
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

export function resolveMongoConnection(options?: {
  enforceIsolation?: boolean;
}): { uri: string; dbName: string } {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) {
    throw new Error('Database configuration missing: MONGODB_URI is not set.');
  }
  if (!/^mongodb(?:\+srv)?:\/\//i.test(uri)) {
    throw new Error('Invalid database configuration: MONGODB_URI must use mongodb:// or mongodb+srv://.');
  }

  const parsedDb = extractMongoDbName(uri);
  const lowerDb = parsedDb.toLowerCase();
  const enforce = options?.enforceIsolation ?? process.env.VITEST !== 'true';

  if (enforce) {
    const env = getRuntimeEnvironment();
    if (env === 'production') {
      if (parsedDb !== '' && parsedDb !== 'qrazora') {
        throw new Error(
          `Unsafe database configuration: "production" environment must connect exclusively to "qrazora", got "${parsedDb}".`
        );
      }
      return { uri, dbName: 'qrazora' };
    }

    if (env === 'preview') {
      if (lowerDb !== 'qrazora_preview') {
        throw new Error(
          `Unsafe database configuration: "preview" environment must use "qrazora_preview", got "${parsedDb || 'default'}".`
        );
      }
      return { uri, dbName: 'qrazora_preview' };
    }

    if (lowerDb !== 'qrazora_dev') {
      throw new Error(
        `Unsafe database configuration: "development" environment must use "qrazora_dev", got "${parsedDb || 'default'}".`
      );
    }

    return { uri, dbName: 'qrazora_dev' };
  }

  return { uri, dbName: parsedDb || 'qrazora_test' };
}

export function getMongoUri(options?: { enforceIsolation?: boolean }): string {
  return resolveMongoConnection(options).uri;
}
