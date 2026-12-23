import { createHash, randomBytes, timingSafeEqual } from 'crypto';
import bcrypt from 'bcryptjs';
import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';
import { NextResponse, connection } from 'next/server';
import { connectToDatabase } from '@/lib/db';
import { syncUserSubscriptionExpiry } from '@/lib/billing-service';
import { User, type PlanId, type UserRole } from '@/models/User';

export const SESSION_COOKIE_NAME = 'qrazora_session';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days
const BCRYPT_ROUNDS = 12;

export interface AppSession {
  userId: string;
  ownerId: string;
  username: string;
  email?: string;
  role: UserRole;
  planId: PlanId;
  tokenVersion?: number;
  emailVerified?: boolean;
}

export interface LegacyAdminSessionInput {
  username: string;
  ownerId: string;
}

export type AdminSession = AppSession;

function getSessionSecret(): Uint8Array {
  const secret =
    process.env.AUTH_SESSION_SECRET?.trim() ||
    process.env.ADMIN_SESSION_SECRET?.trim();
  if (!secret || secret.length < 32) {
    throw new Error('ADMIN_SESSION_SECRET must be configured with at least 32 characters.');
  }
  return new TextEncoder().encode(secret);
}

function safeEqual(a: string, b: string): boolean {
  const hashA = createHash('sha256').update(a).digest();
  const hashB = createHash('sha256').update(b).digest();
  return timingSafeEqual(hashA, hashB);
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export async function verifyPassword(password: string, passwordHash: string): Promise<boolean> {
  if (!password || !passwordHash) return false;
  return bcrypt.compare(password, passwordHash);
}

export function generateOpaqueToken(): string {
  return randomBytes(32).toString('hex');
}

export function hashOpaqueToken(rawToken: string): string {
  return createHash('sha256').update(rawToken).digest('hex');
}

export function verifyAdminCredentials(username: string, password: string): boolean {
  const expectedUser = process.env.ADMIN_USERNAME?.trim() || 'admin';
  const expectedPass = process.env.ADMIN_PASSWORD;
  if (!expectedPass) {
    throw new Error('ADMIN_PASSWORD is not configured.');
  }
  const userMatch = safeEqual(username, expectedUser);
  const passMatch = safeEqual(password, expectedPass);
  return userMatch && passMatch;
}

export async function createSessionToken(
  session: AppSession | LegacyAdminSessionInput
): Promise<string> {
  const normalized: AppSession =
    'role' in session
      ? session
      : {
          userId: session.ownerId,
          ownerId: session.ownerId,
          username: session.username,
          role: 'admin',
          planId: 'business',
          emailVerified: true,
        };

  return new SignJWT({
    userId: normalized.userId,
    ownerId: normalized.ownerId,
    username: normalized.username,
    email: normalized.email,
    role: normalized.role,
    planId: normalized.planId,
    tokenVersion: normalized.tokenVersion ?? 0,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(getSessionSecret());
}

export async function verifySessionToken(token: string): Promise<AppSession | null> {
  try {
    const { payload } = await jwtVerify(token, getSessionSecret());
    if (typeof payload.username !== 'string' || typeof payload.ownerId !== 'string') {
      return null;
    }

    // Backward-compatible mapping for legacy admin tokens
    const role: UserRole =
      payload.role === 'admin' || payload.role === 'user'
        ? payload.role
        : payload.ownerId === 'admin'
          ? 'admin'
          : 'user';

    const planId: PlanId =
      payload.planId === 'free' ||
      payload.planId === 'starter' ||
      payload.planId === 'pro' ||
      payload.planId === 'business'
        ? payload.planId
        : role === 'admin'
          ? 'business'
          : 'free';

    const userId =
      typeof payload.userId === 'string' && payload.userId.length > 0
        ? payload.userId
        : payload.ownerId;

    return {
      userId,
      ownerId: payload.ownerId,
      username: payload.username,
      email: typeof payload.email === 'string' ? payload.email : undefined,
      role,
      planId,
      tokenVersion: typeof payload.tokenVersion === 'number' ? payload.tokenVersion : 0,
      emailVerified: role === 'admin' ? true : undefined,
    };
  } catch {
    return null;
  }
}

export async function getAppSession(options?: {
  verifyDb?: boolean;
}): Promise<AppSession | null> {
  if (process.env.VITEST !== 'true') {
    await connection();
  }
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;

  const session = await verifySessionToken(token);
  if (!session) return null;

  const shouldVerifyDb = options?.verifyDb ?? true;
  if (!shouldVerifyDb || session.userId === 'admin') {
    return session;
  }

  try {
    await connectToDatabase();
    const user = await User.findById(session.userId)
      .select('name email role status planId tokenVersion emailVerified')
      .lean()
      .exec();

    if (!user || user.status === 'suspended') {
      return null;
    }
    if ((user.tokenVersion ?? 0) !== (session.tokenVersion ?? 0)) {
      return null;
    }

    const effectivePlanId =
      user.planId !== 'free'
        ? await syncUserSubscriptionExpiry(String(user._id))
        : user.planId;

    return {
      userId: String(user._id),
      ownerId: String(user._id),
      username: user.name,
      email: user.email,
      role: user.role,
      planId: effectivePlanId,
      tokenVersion: user.tokenVersion,
      emailVerified: user.emailVerified,
    };
  } catch {
    return null;
  }
}

export async function getAdminSession(): Promise<AppSession | null> {
  const session = await getAppSession();
  if (!session || session.role !== 'admin') {
    return null;
  }
  return session;
}

export async function requireAuthApi(): Promise<
  | { session: AppSession; errorResponse?: never }
  | { session?: never; errorResponse: NextResponse }
> {
  const session = await getAppSession();
  if (!session) {
    return {
      errorResponse: NextResponse.json(
        { error: 'Authentication required.' },
        { status: 401 }
      ),
    };
  }
  return { session };
}

export async function requireVerifiedAuthApi(): Promise<
  | { session: AppSession; errorResponse?: never }
  | { session?: never; errorResponse: NextResponse }
> {
  const auth = await requireAuthApi();
  if (auth.errorResponse) return auth;

  if (auth.session.role !== 'admin' && !auth.session.emailVerified) {
    return {
      errorResponse: NextResponse.json(
        {
          error: 'Please verify your email address before managing QR codes.',
          code: 'EMAIL_NOT_VERIFIED',
        },
        { status: 403 }
      ),
    };
  }

  return auth;
}

export async function requireAdminApi(): Promise<
  | { session: AppSession; errorResponse?: never }
  | { session?: never; errorResponse: NextResponse }
> {
  const session = await getAppSession();
  if (!session) {
    return {
      errorResponse: NextResponse.json(
        { error: 'Authentication required.' },
        { status: 401 }
      ),
    };
  }
  if (session.role !== 'admin') {
    return {
      errorResponse: NextResponse.json(
        { error: 'Administrator access required.' },
        { status: 403 }
      ),
    };
  }
  return { session };
}

export function attachSessionCookie(response: NextResponse, token: string): void {
  response.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  });
}

export function clearSessionCookie(response: NextResponse): void {
  response.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
}
