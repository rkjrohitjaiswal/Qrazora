import { createHash } from 'crypto';
import { AuditLog } from '@/models/AuditLog';
import { logError } from '@/lib/error-logger';

function hashAuditIp(ip: string): string {
  if (!ip || ip === 'unknown') return '';
  const salt =
    process.env.IP_HASH_SALT ||
    process.env.ADMIN_SESSION_SECRET ||
    'qrazora-audit-salt';
  return createHash('sha256').update(`${salt}:${ip}`).digest('hex').slice(0, 32);
}

export interface RecordAuditParams {
  actorId: string;
  actorRole: 'user' | 'admin' | 'system';
  action: string;
  targetType: 'user' | 'qr' | 'session';
  targetId: string;
  metadata?: Record<string, unknown>;
  ip?: string;
}

export async function recordAuditLog(params: RecordAuditParams): Promise<void> {
  try {
    await AuditLog.create({
      actorId: params.actorId,
      actorRole: params.actorRole,
      action: params.action,
      targetType: params.targetType,
      targetId: params.targetId,
      metadata: params.metadata ?? {},
      ipHash: hashAuditIp(params.ip ?? ''),
    });
  } catch (err) {
    logError({
      environment: 'server',
      location: `recordAuditLog(${params.action})`,
      error: err,
    });
  }
}
