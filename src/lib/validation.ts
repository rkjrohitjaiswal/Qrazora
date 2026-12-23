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
  logoUrl: z
    .string()
    .trim()
    .max(512)
    .refine(
      (val) =>
        val === '' ||
        val.startsWith('/api/assets/logo/') ||
        /^https:\/\/.+/.test(val),
      { message: 'Invalid logo asset URL.' }
    )
    .optional()
    .default(''),
  gradientEnabled: z.boolean().optional().default(false),
  gradientType: z.enum(['linear', 'radial']).optional().default('linear'),
  gradientColorSecondary: z
    .string()
    .regex(HEX_COLOR_REGEX, 'Secondary gradient color must be a valid 6-digit hex code.')
    .optional()
    .default('#A84E32'),
  frameStyle: z.enum(['none', 'minimal', 'badge', 'card']).optional().default('none'),
  frameText: z
    .string()
    .trim()
    .max(32, 'Frame CTA text must be 32 characters or fewer.')
    .optional()
    .default('SCAN ME'),
  frameColor: z
    .string()
    .regex(HEX_COLOR_REGEX, 'Frame color must be a valid 6-digit hex code.')
    .optional()
    .default('#E87945'),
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
  logoUrl: '',
  gradientEnabled: false,
  gradientType: 'linear',
  gradientColorSecondary: '#A84E32',
  frameStyle: 'none',
  frameText: 'SCAN ME',
  frameColor: '#E87945',
});

export const qrTypeEnum = z.enum([
  'url',
  'vcard',
  'wifi',
  'email',
  'phone',
  'sms',
  'text',
  'whatsapp',
  'upi',
  'multilink',
]);

export const qrModeEnum = z.enum(['dynamic', 'static']);

export const vcardPayloadSchema = z.object({
  firstName: z.string().trim().min(1, 'First name is required.').max(60),
  lastName: z.string().trim().max(60).optional().default(''),
  phone: z.string().trim().max(30).optional().default(''),
  email: z
    .string()
    .trim()
    .email('Invalid contact email.')
    .max(254)
    .optional()
    .or(z.literal('')),
  organization: z.string().trim().max(100).optional().default(''),
  title: z.string().trim().max(100).optional().default(''),
  website: destinationUrlSchema.optional().or(z.literal('')),
});

export const wifiPayloadSchema = z
  .object({
    ssid: z.string().trim().min(1, 'Wi-Fi SSID is required.').max(64),
    password: z.string().max(128).optional().default(''),
    encryption: z.enum(['WPA', 'WEP', 'nopass']).default('WPA'),
    hidden: z.boolean().optional().default(false),
  })
  .refine(
    (data) => data.encryption === 'nopass' || (data.password && data.password.length >= 1),
    { message: 'Wi-Fi password is required for WPA/WEP networks.' }
  );

export const emailPayloadSchema = z.object({
  to: z.string().trim().email('Recipient email is required.').max(254),
  subject: z.string().trim().max(150).optional().default(''),
  body: z.string().trim().max(1000).optional().default(''),
});

const PHONE_REGEX = /^\+?[0-9\s\-().]{5,25}$/;

export const phonePayloadSchema = z.object({
  number: z
    .string()
    .trim()
    .regex(PHONE_REGEX, 'Please enter a valid phone number.'),
});

export const smsPayloadSchema = z.object({
  number: z
    .string()
    .trim()
    .regex(PHONE_REGEX, 'Please enter a valid phone number.'),
  message: z.string().trim().max(500).optional().default(''),
});

export const textPayloadSchema = z.object({
  text: z.string().trim().min(1, 'Text content is required.').max(2000),
});

export const whatsappPayloadSchema = z.object({
  phone: z
    .string()
    .trim()
    .regex(/^\+?[0-9\s\-()]{6,20}$/, 'Please enter a valid WhatsApp phone number.'),
  message: z.string().trim().max(500).optional().default(''),
});

export const upiPayloadSchema = z.object({
  pa: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9.\-_]{2,64}@[a-zA-Z]{2,32}$/, 'Invalid UPI ID (e.g. name@bank).'),
  pn: z.string().trim().min(1, 'Payee name is required.').max(80),
  am: z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,2})?$/, 'Amount must be a valid number.')
    .optional()
    .or(z.literal('')),
  tn: z.string().trim().max(80).optional().default(''),
});

export const multilinkPayloadSchema = z.object({
  heading: z.string().trim().min(1, 'Page heading is required.').max(100),
  bio: z.string().trim().max(300).optional().default(''),
  links: z
    .array(
      z.object({
        label: z.string().trim().min(1, 'Link label is required.').max(60),
        url: destinationUrlSchema,
      })
    )
    .min(1, 'Add at least one link.')
    .max(10, 'Maximum 10 links allowed.'),
});

export function validateTypedPayload(
  qrType: z.infer<typeof qrTypeEnum>,
  destinationUrl: string | undefined,
  payload: unknown
): { ok: true; destinationUrl: string; payload: Record<string, unknown> } | { ok: false; error: string } {
  if (qrType === 'url') {
    const res = destinationUrlSchema.safeParse(destinationUrl ?? '');
    if (!res.success) {
      return { ok: false, error: res.error.issues[0]?.message ?? 'Invalid URL.' };
    }
    return { ok: true, destinationUrl: res.data, payload: {} };
  }

  const schemaMap = {
    vcard: vcardPayloadSchema,
    wifi: wifiPayloadSchema,
    email: emailPayloadSchema,
    phone: phonePayloadSchema,
    sms: smsPayloadSchema,
    text: textPayloadSchema,
    whatsapp: whatsappPayloadSchema,
    upi: upiPayloadSchema,
    multilink: multilinkPayloadSchema,
  } as const;

  const parsed = schemaMap[qrType].safeParse(payload ?? {});
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? `Invalid ${qrType} payload.`,
    };
  }
  return {
    ok: true,
    destinationUrl: '',
    payload: parsed.data as Record<string, unknown>,
  };
}

export const createQrSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Title is required.')
    .max(120, 'Title must be 120 characters or fewer.'),
  qrMode: qrModeEnum.optional().default('dynamic'),
  qrType: qrTypeEnum.optional().default('url'),
  destinationUrl: z.string().trim().max(2048).optional().default(''),
  payload: z.record(z.string(), z.unknown()).optional().default({}),
  folderId: z.string().trim().nullable().optional(),
  expiresAt: z.string().datetime().nullable().optional(),
  maxScans: z.number().int().min(1).max(10_000_000).nullable().optional(),
  password: z.string().min(4).max(100).nullable().optional(),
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
    qrType: qrTypeEnum.optional(),
    destinationUrl: z.string().trim().max(2048).optional(),
    payload: z.record(z.string(), z.unknown()).optional(),
    status: z.enum(['active', 'paused']).optional(),
    folderId: z.string().trim().nullable().optional(),
    expiresAt: z.string().datetime().nullable().optional(),
    maxScans: z.number().int().min(1).max(10_000_000).nullable().optional(),
    password: z.string().min(4).max(100).nullable().optional(),
    style: qrStyleFieldsSchema.optional(),
  })
  .refine(
    (data) =>
      data.title !== undefined ||
      data.qrType !== undefined ||
      data.destinationUrl !== undefined ||
      data.payload !== undefined ||
      data.status !== undefined ||
      data.folderId !== undefined ||
      data.expiresAt !== undefined ||
      data.maxScans !== undefined ||
      data.password !== undefined ||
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

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email('Please enter a valid email address.')
  .max(254, 'Email must be 254 characters or fewer.');

export const passwordPolicySchema = z
  .string()
  .min(8, 'Password must be at least 8 characters.')
  .max(128, 'Password must be 128 characters or fewer.')
  .refine((val) => /[A-Za-z]/.test(val) && /\d/.test(val), {
    message: 'Password must include at least one letter and one number.',
  });

export const signupSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Name must be at least 2 characters.')
    .max(100, 'Name must be 100 characters or fewer.'),
  email: emailSchema,
  password: passwordPolicySchema,
});

export const customerLoginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Password is required.').max(200),
});

export const forgotPasswordSchema = z.object({
  email: emailSchema,
});

export const resetPasswordSchema = z.object({
  token: z.string().trim().min(16, 'Invalid reset token.').max(256),
  password: passwordPolicySchema,
});

export const verifyEmailSchema = z.object({
  token: z.string().trim().min(16, 'Invalid verification token.').max(256),
});

export const createFolderSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Folder name is required.')
    .max(60, 'Folder name must be 60 characters or fewer.'),
  color: z
    .string()
    .regex(HEX_COLOR_REGEX, 'Folder color must be a valid 6-digit hex code.')
    .default('#E87945'),
});

export const updateFolderSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Folder name cannot be empty.')
      .max(60, 'Folder name must be 60 characters or fewer.')
      .optional(),
    color: z
      .string()
      .regex(HEX_COLOR_REGEX, 'Folder color must be a valid 6-digit hex code.')
      .optional(),
  })
  .refine((data) => data.name !== undefined || data.color !== undefined, {
    message: 'At least one folder field must be provided.',
  });

export const bulkQrSchema = z.object({
  ids: z
    .array(z.string().trim().min(1))
    .min(1, 'Select at least one QR code.')
    .max(50, 'Bulk actions are limited to 50 QR codes at a time.'),
  action: z.enum(['pause', 'resume', 'delete', 'move_folder']),
  folderId: z.string().trim().nullable().optional(),
});

export const updateAccountSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Name must be at least 2 characters.')
      .max(100, 'Name must be 100 characters or fewer.')
      .optional(),
    currentPassword: z.string().min(1).max(200).optional(),
    newPassword: passwordPolicySchema.optional(),
  })
  .refine(
    (data) => data.name !== undefined || data.newPassword !== undefined,
    { message: 'Provide a name or new password to update.' }
  );

export const checkoutSchema = z.object({
  planId: z.enum(['starter', 'pro', 'business']),
  billingInterval: z.enum(['monthly', 'yearly']).default('monthly'),
  provider: z.enum(['stripe', 'razorpay']),
});

export const razorpayVerifySchema = z.object({
  orderId: z.string().trim().min(4),
  paymentId: z.string().trim().min(4),
  signature: z.string().trim().min(16),
});

export const cancelSubscriptionSchema = z.object({
  immediate: z.boolean().optional().default(false),
});

export const platformSettingsSchema = z
  .object({
    registrationEnabled: z.boolean().optional(),
    maintenanceMode: z.boolean().optional(),
    freePlanMaxQrs: z.number().int().min(1).max(100).optional(),
    freePlanMaxMonthlyScans: z.number().int().min(100).max(100_000).optional(),
    allowedQrTypes: z.array(qrTypeEnum).min(1).optional(),
    maxLogoSizeKb: z.number().int().min(10).max(1024).optional(),
    scanRetentionDaysDefault: z.number().int().min(7).max(3650).optional(),
    announcementBanner: z.string().trim().max(300).optional(),
    scanQuotaPolicy: z
      .enum(['preserve_redirect_pause_analytics', 'preserve_redirect_only'])
      .optional(),
  })
  .refine((d) => Object.keys(d).length > 0, {
    message: 'Provide at least one setting to update.',
  });

export const adminUserUpdateSchema = z
  .object({
    status: z.enum(['active', 'suspended', 'pending_verification']).optional(),
    role: z.enum(['user', 'admin']).optional(),
    emailVerified: z.boolean().optional(),
    revokeSessions: z.boolean().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, {
    message: 'Provide at least one user field to update.',
  });

export type QrStyleInput = z.infer<typeof qrStyleSchema>;
export type CreateQrInput = z.infer<typeof createQrSchema>;
export type UpdateQrInput = z.infer<typeof updateQrSchema>;
export type SignupInput = z.infer<typeof signupSchema>;
export type CustomerLoginInput = z.infer<typeof customerLoginSchema>;
