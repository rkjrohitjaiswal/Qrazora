import { z } from 'zod';

const HEX_COLOR_REGEX = /^#[0-9A-Fa-f]{6}$/;
const SHORT_CODE_REGEX = /^[1-9A-HJ-NP-Za-km-z]{6,32}$/;

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  '127.0.0.1',
  '0.0.0.0',
  '::1',
  '[::1]',
  'metadata.google.internal',
  '169.254.169.254',
]);

function isPrivateOrLoopbackIp(hostname: string): boolean {
  const clean = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (BLOCKED_HOSTNAMES.has(clean)) return true;

  // IPv4 private ranges: 10.x.x.x, 172.16-31.x.x, 192.168.x.x, 169.254.x.x, 127.x.x.x
  const ipv4Match = clean.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [, a, b] = ipv4Match.map(Number);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
  }

  // IPv6 link-local / unique-local
  if (clean.startsWith('fe80:') || clean.startsWith('fc') || clean.startsWith('fd')) {
    return true;
  }

  return false;
}

/**
 * Validates that a destination URL is a safe external HTTP/HTTPS URL,
 * preventing javascript:/data:/file: XSS vectors and internal network SSRF targets.
 */
export function isSafeDestinationUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    if (!parsed.hostname || parsed.hostname.length > 253) {
      return false;
    }
    if (parsed.username || parsed.password) {
      return false;
    }
    if (isPrivateOrLoopbackIp(parsed.hostname)) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export const destinationUrlSchema = z
  .string()
  .trim()
  .min(1, 'Destination URL is required.')
  .max(2048, 'Destination URL must be 2048 characters or fewer.')
  .refine(isSafeDestinationUrl, {
    message:
      'Destination must be a valid public http:// or https:// URL (no credentials, local, or private addresses).',
  });

export const qrStyleFieldsSchema = z.object({
  foregroundColor: z
    .string()
    .regex(HEX_COLOR_REGEX, 'Foreground color must be a valid 6-digit hex code.')
    .default('#E87945'),
  backgroundColor: z
    .string()
    .regex(HEX_COLOR_REGEX, 'Background color must be a valid 6-digit hex code.')
    .default('#090A0C'),
  size: z.number().int().min(128).max(1024).default(320),
  margin: z.number().int().min(0).max(40).default(12),
  dotStyle: z.enum(['square', 'dots', 'rounded', 'classy', 'classy-rounded']).default('rounded'),
  cornerStyle: z.enum(['square', 'dot', 'extra-rounded']).default('extra-rounded'),
  errorCorrectionLevel: z.enum(['L', 'M', 'Q', 'H']).default('H'),
  logoDataUrl: z
    .string()
    .max(350_000, 'Logo payload is too large (max ~250KB image).')
    .refine(
      (val) =>
        val === '' ||
        /^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(val),
      { message: 'Logo must be a valid PNG, JPEG, WebP, or SVG data URL.' }
    )
    .optional()
    .default(''),
});

export const qrStyleSchema = qrStyleFieldsSchema.default({
  foregroundColor: '#E87945',
  backgroundColor: '#090A0C',
  size: 320,
  margin: 12,
  dotStyle: 'rounded',
  cornerStyle: 'extra-rounded',
  errorCorrectionLevel: 'H',
  logoDataUrl: '',
});

export const createQrSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Title is required.')
    .max(120, 'Title must be 120 characters or fewer.'),
  destinationUrl: destinationUrlSchema,
  style: qrStyleFieldsSchema.optional(),
});

export const updateQrSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, 'Title cannot be empty.')
      .max(120, 'Title must be 120 characters or fewer.')
      .optional(),
    destinationUrl: destinationUrlSchema.optional(),
    status: z.enum(['active', 'paused']).optional(),
    style: qrStyleFieldsSchema.optional(),
  })
  .refine(
    (data) =>
      data.title !== undefined ||
      data.destinationUrl !== undefined ||
      data.status !== undefined ||
      data.style !== undefined,
    { message: 'At least one field must be provided for update.' }
  );

export const shortCodeSchema = z
  .string()
  .trim()
  .regex(SHORT_CODE_REGEX, 'Invalid QR short code format.');

export const loginSchema = z.object({
  username: z.string().trim().min(1, 'Username is required.').max(100),
  password: z.string().min(1, 'Password is required.').max(200),
});

export type QrStyleInput = z.infer<typeof qrStyleSchema>;
export type CreateQrInput = z.infer<typeof createQrSchema>;
export type UpdateQrInput = z.infer<typeof updateQrSchema>;
