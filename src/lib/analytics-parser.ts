import { createHash } from 'crypto';

export type DeviceCategory = 'mobile' | 'tablet' | 'desktop' | 'bot' | 'unknown';

export interface ParsedUserAgent {
  deviceType: DeviceCategory;
  os: string;
  browser: string;
}

export interface GeoInfo {
  country: string;
  city: string;
}

export function hashScanIp(ip: string): string {
  if (!ip || ip === 'unknown') return '';
  const salt =
    process.env.IP_HASH_SALT?.trim() ||
    process.env.ADMIN_SESSION_SECRET?.trim() ||
    'qrazora-scan-salt';
  return createHash('sha256').update(`${salt}:${ip}`).digest('hex').slice(0, 32);
}

export function parseUserAgent(rawUa: string): ParsedUserAgent {
  const ua = (rawUa || '').trim();
  if (!ua) {
    return { deviceType: 'unknown', os: 'Unknown', browser: 'Unknown' };
  }

  // Bot detection
  if (/bot|crawler|spider|slurp|curl|wget|headless|lighthouse/i.test(ua)) {
    return { deviceType: 'bot', os: 'Bot', browser: 'Bot' };
  }

  // Device category
  let deviceType: DeviceCategory = 'desktop';
  if (/ipad|tablet|playbook|silk|(android(?!.*mobile))/i.test(ua)) {
    deviceType = 'tablet';
  } else if (/mobile|iphone|ipod|android.*mobile|blackberry|iemobile|opera mini/i.test(ua)) {
    deviceType = 'mobile';
  }

  // OS
  let os = 'Other';
  if (/windows nt/i.test(ua)) os = 'Windows';
  else if (/iphone|ipad|ipod/i.test(ua)) os = 'iOS';
  else if (/android/i.test(ua)) os = 'Android';
  else if (/mac os x|macintosh/i.test(ua)) os = 'macOS';
  else if (/linux/i.test(ua)) os = 'Linux';

  // Browser (order matters: Edge/Opera before Chrome, Chrome before Safari)
  let browser = 'Other';
  if (/edg\//i.test(ua)) browser = 'Edge';
  else if (/opr\/|opera/i.test(ua)) browser = 'Opera';
  else if (/chrome|crios/i.test(ua)) browser = 'Chrome';
  else if (/firefox|fxios/i.test(ua)) browser = 'Firefox';
  else if (/safari/i.test(ua)) browser = 'Safari';

  return { deviceType, os, browser };
}

export function extractGeoFromHeaders(headers?: Headers): GeoInfo {
  if (!headers) return { country: 'Unknown', city: 'Unknown' };

  const rawCountry = headers.get('x-vercel-ip-country')?.trim();
  const rawCity = headers.get('x-vercel-ip-city')?.trim();

  const country = rawCountry ? rawCountry.toUpperCase().slice(0, 8) : 'Unknown';
  let city = 'Unknown';
  if (rawCity) {
    try {
      city = decodeURIComponent(rawCity).slice(0, 80);
    } catch {
      city = rawCity.slice(0, 80);
    }
  }

  return { country, city };
}

export function extractReferrerHost(rawReferer: string): string {
  const ref = (rawReferer || '').trim();
  if (!ref) return 'Direct';
  try {
    const parsed = new URL(ref);
    return parsed.hostname.toLowerCase().slice(0, 120) || 'Direct';
  } catch {
    return 'Direct';
  }
}

export function toUtcDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}
