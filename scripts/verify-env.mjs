import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';

// Load .env.local if present (without overriding existing process.env)
const envLocalPath = path.resolve(process.cwd(), '.env.local');
if (fs.existsSync(envLocalPath)) {
  const lines = fs.readFileSync(envLocalPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    const val = trimmed.slice(eqIndex + 1).trim().replace(/^["']|["']$/g, '');
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

const TEMP_URL_PATTERNS = [
  /^https?:\/\/localhost(?::\d+)?/i,
  /^https?:\/\/127\.0\.0\.1(?::\d+)?/i,
  /^https?:\/\/\[::1\](?::\d+)?/i,
  /^https?:\/\/[a-z0-9-]+-[a-z0-9-]+-[a-z0-9-]+\.vercel\.app/i,
  /^https?:\/\/.*-git-.*\.vercel\.app/i,
];

let hasErrors = false;
function fail(msg) {
  console.error(`FAIL: ${msg}`);
  hasErrors = true;
}
function pass(msg) {
  console.log(`PASS: ${msg}`);
}

// 1. Admin credentials & session secret
const adminUser = process.env.ADMIN_USERNAME?.trim();
const adminPass = process.env.ADMIN_PASSWORD;
const sessionSecret = process.env.ADMIN_SESSION_SECRET?.trim();

if (!adminUser) fail('ADMIN_USERNAME is missing.');
else pass('ADMIN_USERNAME is set.');

if (!adminPass || adminPass === 'change-this-strong-password' || adminPass.length < 12) {
  fail('ADMIN_PASSWORD must be set to a strong password (min 12 chars, not placeholder).');
} else {
  pass('ADMIN_PASSWORD is set and meets minimum length.');
}

if (
  !sessionSecret ||
  sessionSecret === 'replace-with-at-least-32-character-random-secret' ||
  sessionSecret.length < 32
) {
  fail('ADMIN_SESSION_SECRET must be a random string of at least 32 characters.');
} else {
  pass('ADMIN_SESSION_SECRET is set and >= 32 characters.');
}

// 2. Canonical permanent domain
const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
if (!appUrl) {
  fail('NEXT_PUBLIC_APP_URL is missing.');
} else if (!appUrl.startsWith('https://')) {
  fail('NEXT_PUBLIC_APP_URL must use https:// in production.');
} else if (TEMP_URL_PATTERNS.some((p) => p.test(appUrl))) {
  fail('NEXT_PUBLIC_APP_URL appears to be a temporary local or Vercel preview URL.');
} else {
  pass(`NEXT_PUBLIC_APP_URL is set to permanent domain (${appUrl}).`);
}

// 3. MongoDB Atlas connection
const mongoUri = process.env.MONGODB_URI?.trim();
if (!mongoUri || mongoUri.includes('<username>') || mongoUri.includes('<password>')) {
  fail('MONGODB_URI is missing or still contains placeholder values.');
} else if (!mongoUri.startsWith('mongodb://') && !mongoUri.startsWith('mongodb+srv://')) {
  fail('MONGODB_URI must start with mongodb:// or mongodb+srv://.');
} else {
  try {
    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 5000 });
    await mongoose.connection.db.admin().ping();
    pass('MongoDB Atlas connection and ping succeeded.');
    await mongoose.disconnect();
  } catch {
    fail('MongoDB Atlas connection failed (check URI, network access list, and credentials).');
  }
}

if (hasErrors) {
  console.error('\nDeployment preflight FAILED. Fix the items above before deploying.');
  process.exit(1);
} else {
  console.log('\nDeployment preflight PASSED. Ready for production.');
}
