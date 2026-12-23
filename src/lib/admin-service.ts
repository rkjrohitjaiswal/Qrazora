import mongoose from 'mongoose';
import { recordAuditLog } from '@/lib/audit';
import { checkMonthlyScanQuota } from '@/lib/entitlements';
import { AuditLog } from '@/models/AuditLog';
import { PaymentTransaction } from '@/models/PaymentTransaction';
import { QrCode } from '@/models/QrCode';
import { ScanDailyStat } from '@/models/ScanDailyStat';
import { Subscription } from '@/models/Subscription';
import { User, type PlanId, type UserRole, type UserStatus } from '@/models/User';

function escapeRegex(val: string): string {
  return val.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function sanitizeQrForAdmin(doc: {
  _id: unknown;
  shortCode: string;
  title: string;
  destinationUrl: string;
  status: string;
  qrMode?: string;
  qrType?: string;
  ownerId: string;
  scanCount: number;
  lastScannedAt?: Date | null;
  createdAt: Date;
}) {
  return {
    id: String(doc._id),
    shortCode: doc.shortCode,
    title: doc.title,
    destinationUrl: doc.qrType === 'wifi' ? '[protected-wifi-config]' : doc.destinationUrl,
    status: doc.status,
    qrMode: doc.qrMode ?? 'dynamic',
    qrType: doc.qrType ?? 'url',
    ownerId: doc.ownerId,
    scanCount: doc.scanCount,
    lastScannedAt: doc.lastScannedAt ? doc.lastScannedAt.toISOString() : null,
    createdAt: doc.createdAt.toISOString(),
  };
}

export async function getAdminDashboardOverview() {
  const monthPrefix = new Date().toISOString().slice(0, 7);

  const [
    totalUsers,
    verifiedUsers,
    activeUsers,
    suspendedUsers,
    totalQrs,
    activeQrs,
    pausedQrs,
    scanTotalAgg,
    monthlyScansAgg,
    planCounts,
    activeSubsForMrr,
    paymentStatusCounts,
    recentUsers,
    recentPayments,
    recentAuditLogs,
  ] = await Promise.all([
    User.countDocuments({}).exec(),
    User.countDocuments({ emailVerified: true }).exec(),
    User.countDocuments({ status: 'active' }).exec(),
    User.countDocuments({ status: 'suspended' }).exec(),
    QrCode.countDocuments({}).exec(),
    QrCode.countDocuments({ status: 'active' }).exec(),
    QrCode.countDocuments({ status: 'paused' }).exec(),
    QrCode.aggregate<{ total: number }>([
      { $group: { _id: null, total: { $sum: '$scanCount' } } },
    ]).exec(),
    ScanDailyStat.aggregate<{ total: number }>([
      { $match: { date: { $gte: `${monthPrefix}-01`, $lte: `${monthPrefix}-31` } } },
      { $group: { _id: null, total: { $sum: '$totalScans' } } },
    ]).exec(),
    User.aggregate<{ _id: PlanId; count: number }>([
      { $group: { _id: '$planId', count: { $sum: 1 } } },
    ]).exec(),
    Subscription.find({ status: 'active' })
      .select('currency amountMinor billingInterval')
      .lean()
      .exec(),
    PaymentTransaction.aggregate<{ _id: string; count: number }>([
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]).exec(),
    User.find({})
      .sort({ createdAt: -1 })
      .limit(5)
      .select('_id name email role status emailVerified planId createdAt')
      .lean()
      .exec(),
    PaymentTransaction.find({})
      .sort({ createdAt: -1 })
      .limit(5)
      .select('_id ownerId provider planId currency amountMinor status invoiceNumber createdAt')
      .lean()
      .exec(),
    AuditLog.find({})
      .sort({ createdAt: -1 })
      .limit(8)
      .select('_id actorId actorRole action targetType targetId createdAt')
      .lean()
      .exec(),
  ]);

  let mrrUsdMinor = 0;
  let mrrInrMinor = 0;
  for (const s of activeSubsForMrr) {
    const monthlyEquiv =
      s.billingInterval === 'yearly' ? Math.round(s.amountMinor / 12) : s.amountMinor;
    if (s.currency === 'USD') mrrUsdMinor += monthlyEquiv;
    else mrrInrMinor += monthlyEquiv;
  }

  const subMap: Record<PlanId, number> = { free: 0, starter: 0, pro: 0, business: 0 };
  for (const p of planCounts) {
    if (p._id in subMap) subMap[p._id] = p.count;
  }

  const payMap: Record<string, number> = { succeeded: 0, failed: 0, refunded: 0 };
  for (const p of paymentStatusCounts) {
    payMap[p._id] = p.count;
  }

  return {
    users: {
      total: totalUsers,
      verified: verifiedUsers,
      unverified: Math.max(0, totalUsers - verifiedUsers),
      active: activeUsers,
      suspended: suspendedUsers,
    },
    qrs: {
      total: totalQrs,
      active: activeQrs,
      paused: pausedQrs,
      totalScans: scanTotalAgg[0]?.total ?? 0,
      monthlyScans: monthlyScansAgg[0]?.total ?? 0,
    },
    subscriptionsByPlan: subMap,
    mrrEstimate: {
      usdMinor: mrrUsdMinor,
      inrMinor: mrrInrMinor,
    },
    payments: {
      succeeded: payMap.succeeded ?? 0,
      failed: payMap.failed ?? 0,
      refunded: payMap.refunded ?? 0,
    },
    recentUsers: recentUsers.map((u) => ({
      id: String(u._id),
      name: u.name,
      email: u.email,
      role: u.role,
      status: u.status,
      emailVerified: u.emailVerified,
      planId: u.planId,
      createdAt: u.createdAt.toISOString(),
    })),
    recentPayments: recentPayments.map((t) => ({
      id: String(t._id),
      ownerId: t.ownerId,
      provider: t.provider,
      planId: t.planId,
      currency: t.currency,
      amountMinor: t.amountMinor,
      status: t.status,
      invoiceNumber: t.invoiceNumber ?? '',
      createdAt: t.createdAt.toISOString(),
    })),
    recentAuditLogs: recentAuditLogs.map((a) => ({
      id: String(a._id),
      actorId: a.actorId,
      actorRole: a.actorRole,
      action: a.action,
      targetType: a.targetType,
      targetId: a.targetId,
      createdAt: a.createdAt.toISOString(),
    })),
  };
}

export async function listAdminUsers(options: {
  q?: string;
  status?: string;
  role?: string;
  verified?: string;
  page?: number;
  limit?: number;
}) {
  const page = Math.max(1, Math.floor(options.page ?? 1));
  const limit = Math.min(50, Math.max(1, Math.floor(options.limit ?? 20)));
  const filter: Record<string, unknown> = {};

  if (options.q?.trim()) {
    const regex = new RegExp(escapeRegex(options.q.trim()), 'i');
    filter.$or = [{ name: regex }, { email: regex }];
  }
  if (options.status && options.status !== 'all') filter.status = options.status;
  if (options.role && options.role !== 'all') filter.role = options.role;
  if (options.verified === 'true') filter.emailVerified = true;
  if (options.verified === 'false') filter.emailVerified = false;

  const total = await User.countDocuments(filter).exec();
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, totalPages);

  const docs = await User.find(filter)
    .sort({ createdAt: -1 })
    .skip((safePage - 1) * limit)
    .limit(limit)
    .select('_id name email role status emailVerified planId lastLoginAt createdAt')
    .lean()
    .exec();

  return {
    items: docs.map((u) => ({
      id: String(u._id),
      name: u.name,
      email: u.email,
      role: u.role,
      status: u.status,
      emailVerified: u.emailVerified,
      planId: u.planId,
      lastLoginAt: u.lastLoginAt ? u.lastLoginAt.toISOString() : null,
      createdAt: u.createdAt.toISOString(),
    })),
    pagination: { page: safePage, limit, total, totalPages },
  };
}

export async function getAdminUserDetail(userId: string) {
  if (!mongoose.isValidObjectId(userId)) return null;
  const user = await User.findById(userId)
    .select('_id name email role status emailVerified planId tokenVersion lastLoginAt createdAt')
    .lean()
    .exec();
  if (!user) return null;

  const ownerId = String(user._id);
  const [qrCount, scanQuota, subscription, recentQrs] = await Promise.all([
    QrCode.countDocuments({ ownerId }).exec(),
    checkMonthlyScanQuota(ownerId, user.planId),
    Subscription.findOne({ ownerId }).sort({ updatedAt: -1 }).lean().exec(),
    QrCode.find({ ownerId })
      .sort({ createdAt: -1 })
      .limit(10)
      .select('_id shortCode title destinationUrl status qrMode qrType ownerId scanCount lastScannedAt createdAt')
      .lean()
      .exec(),
  ]);

  return {
    user: {
      id: ownerId,
      name: user.name,
      email: user.email,
      role: user.role,
      status: user.status,
      emailVerified: user.emailVerified,
      planId: user.planId,
      lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
      createdAt: user.createdAt.toISOString(),
    },
    usage: {
      qrCount,
      monthlyScans: scanQuota.currentScans,
      monthlyScanLimit: scanQuota.limit,
    },
    subscription: subscription
      ? {
          id: String(subscription._id),
          planId: subscription.planId,
          status: subscription.status,
          provider: subscription.provider,
          currentPeriodEnd: subscription.currentPeriodEnd.toISOString(),
        }
      : null,
    recentQrs: recentQrs.map(sanitizeQrForAdmin),
  };
}

export async function updateAdminUser(
  actorId: string,
  targetUserId: string,
  input: {
    status?: UserStatus;
    role?: UserRole;
    emailVerified?: boolean;
    revokeSessions?: boolean;
  },
  ip?: string
) {
  if (!mongoose.isValidObjectId(targetUserId)) {
    throw new Error('NOT_FOUND');
  }

  const target = await User.findById(targetUserId).exec();
  if (!target) {
    throw new Error('NOT_FOUND');
  }

  // Self-protection: prevent admin from suspending or demoting themselves
  if (actorId === targetUserId) {
    if (input.status === 'suspended') {
      throw new Error('SELF_PROTECTION:You cannot suspend your own administrator account.');
    }
    if (input.role && input.role !== 'admin') {
      throw new Error('SELF_PROTECTION:You cannot remove your own administrator role.');
    }
  }

  // Last-admin protection: ensure at least one active admin remains when env admin isn't the only safeguard
  if (
    target.role === 'admin' &&
    (input.role === 'user' || input.status === 'suspended')
  ) {
    const otherActiveAdmins = await User.countDocuments({
      _id: { $ne: target._id },
      role: 'admin',
      status: 'active',
    }).exec();
    if (otherActiveAdmins === 0) {
      throw new Error(
        'SELF_PROTECTION:Cannot demote or suspend the last active database administrator.'
      );
    }
  }

  if (input.status !== undefined) {
    target.status = input.status;
    if (input.status === 'suspended') {
      target.tokenVersion += 1;
    }
  }
  if (input.role !== undefined) {
    target.role = input.role;
  }
  if (input.emailVerified !== undefined) {
    target.emailVerified = input.emailVerified;
    target.emailVerifiedAt = input.emailVerified ? new Date() : null;
  }
  if (input.revokeSessions) {
    target.tokenVersion += 1;
  }

  await target.save();

  await recordAuditLog({
    actorId,
    actorRole: 'admin',
    action: 'admin.user_updated',
    targetType: 'user',
    targetId: String(target._id),
    metadata: {
      status: input.status,
      role: input.role,
      emailVerified: input.emailVerified,
      revokeSessions: Boolean(input.revokeSessions),
    },
    ip,
  });

  return {
    id: String(target._id),
    name: target.name,
    email: target.email,
    role: target.role,
    status: target.status,
    emailVerified: target.emailVerified,
    planId: target.planId,
  };
}

export async function listAdminQrs(options: {
  q?: string;
  ownerId?: string;
  qrType?: string;
  status?: string;
  page?: number;
  limit?: number;
}) {
  const page = Math.max(1, Math.floor(options.page ?? 1));
  const limit = Math.min(50, Math.max(1, Math.floor(options.limit ?? 20)));
  const filter: Record<string, unknown> = {};

  if (options.q?.trim()) {
    const regex = new RegExp(escapeRegex(options.q.trim()), 'i');
    filter.$or = [{ title: regex }, { shortCode: regex }];
  }
  if (options.ownerId?.trim()) filter.ownerId = options.ownerId.trim();
  if (options.qrType && options.qrType !== 'all') filter.qrType = options.qrType;
  if (options.status && options.status !== 'all') filter.status = options.status;

  const total = await QrCode.countDocuments(filter).exec();
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, totalPages);

  const docs = await QrCode.find(filter)
    .sort({ createdAt: -1 })
    .skip((safePage - 1) * limit)
    .limit(limit)
    .select('_id shortCode title destinationUrl status qrMode qrType ownerId scanCount lastScannedAt createdAt')
    .lean()
    .exec();

  return {
    items: docs.map(sanitizeQrForAdmin),
    pagination: { page: safePage, limit, total, totalPages },
  };
}

export async function moderateAdminQr(
  actorId: string,
  qrId: string,
  status: 'active' | 'paused',
  ip?: string
) {
  if (!mongoose.isValidObjectId(qrId)) return null;
  const updated = await QrCode.findByIdAndUpdate(
    qrId,
    { $set: { status } },
    { returnDocument: 'after' }
  )
    .select('_id shortCode title destinationUrl status qrMode qrType ownerId scanCount lastScannedAt createdAt')
    .lean()
    .exec();

  if (!updated) return null;

  await recordAuditLog({
    actorId,
    actorRole: 'admin',
    action: status === 'paused' ? 'admin.qr_paused' : 'admin.qr_resumed',
    targetType: 'qr',
    targetId: String(updated._id),
    metadata: { shortCode: updated.shortCode, ownerId: updated.ownerId },
    ip,
  });

  return sanitizeQrForAdmin(updated);
}

export async function listAdminSubscriptions(options: {
  status?: string;
  planId?: string;
  provider?: string;
  page?: number;
  limit?: number;
}) {
  const page = Math.max(1, Math.floor(options.page ?? 1));
  const limit = Math.min(50, Math.max(1, Math.floor(options.limit ?? 20)));
  const filter: Record<string, unknown> = {};

  if (options.status && options.status !== 'all') filter.status = options.status;
  if (options.planId && options.planId !== 'all') filter.planId = options.planId;
  if (options.provider && options.provider !== 'all') filter.provider = options.provider;

  const total = await Subscription.countDocuments(filter).exec();
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, totalPages);

  const docs = await Subscription.find(filter)
    .sort({ updatedAt: -1 })
    .skip((safePage - 1) * limit)
    .limit(limit)
    .lean()
    .exec();

  return {
    items: docs.map((s) => ({
      id: String(s._id),
      ownerId: s.ownerId,
      planId: s.planId,
      billingInterval: s.billingInterval,
      provider: s.provider,
      status: s.status,
      currency: s.currency,
      amountMinor: s.amountMinor,
      currentPeriodEnd: s.currentPeriodEnd.toISOString(),
      cancelAtPeriodEnd: s.cancelAtPeriodEnd,
    })),
    pagination: { page: safePage, limit, total, totalPages },
  };
}

export async function listAdminPayments(options: {
  q?: string;
  provider?: string;
  planId?: string;
  status?: string;
  page?: number;
  limit?: number;
}) {
  const page = Math.max(1, Math.floor(options.page ?? 1));
  const limit = Math.min(50, Math.max(1, Math.floor(options.limit ?? 20)));
  const filter: Record<string, unknown> = {};

  if (options.q?.trim()) {
    const regex = new RegExp(escapeRegex(options.q.trim()), 'i');
    filter.$or = [{ invoiceNumber: regex }, { ownerId: regex }, { providerPaymentId: regex }];
  }
  if (options.provider && options.provider !== 'all') filter.provider = options.provider;
  if (options.planId && options.planId !== 'all') filter.planId = options.planId;
  if (options.status && options.status !== 'all') filter.status = options.status;

  const total = await PaymentTransaction.countDocuments(filter).exec();
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, totalPages);

  const docs = await PaymentTransaction.find(filter)
    .sort({ createdAt: -1 })
    .skip((safePage - 1) * limit)
    .limit(limit)
    .lean()
    .exec();

  return {
    items: docs.map((t) => ({
      id: String(t._id),
      ownerId: t.ownerId,
      provider: t.provider,
      planId: t.planId,
      billingInterval: t.billingInterval,
      currency: t.currency,
      amountMinor: t.amountMinor,
      status: t.status,
      invoiceNumber: t.invoiceNumber ?? '',
      failureReason: t.failureReason,
      createdAt: t.createdAt.toISOString(),
    })),
    pagination: { page: safePage, limit, total, totalPages },
  };
}

export async function listAdminAuditLogs(options: {
  action?: string;
  actorId?: string;
  page?: number;
  limit?: number;
}) {
  const page = Math.max(1, Math.floor(options.page ?? 1));
  const limit = Math.min(50, Math.max(1, Math.floor(options.limit ?? 25)));
  const filter: Record<string, unknown> = {};

  if (options.action?.trim()) {
    filter.action = new RegExp(escapeRegex(options.action.trim()), 'i');
  }
  if (options.actorId?.trim()) {
    filter.actorId = options.actorId.trim();
  }

  const total = await AuditLog.countDocuments(filter).exec();
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, totalPages);

  const docs = await AuditLog.find(filter)
    .sort({ createdAt: -1 })
    .skip((safePage - 1) * limit)
    .limit(limit)
    .lean()
    .exec();

  return {
    items: docs.map((a) => ({
      id: String(a._id),
      actorId: a.actorId,
      actorRole: a.actorRole,
      action: a.action,
      targetType: a.targetType,
      targetId: a.targetId,
      metadata: a.metadata ?? {},
      createdAt: a.createdAt.toISOString(),
    })),
    pagination: { page: safePage, limit, total, totalPages },
  };
}
