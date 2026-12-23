import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';
import type { PlanId } from '@/models/User';

export type BillingInterval = 'monthly' | 'yearly';
export type BillingProvider = 'stripe' | 'razorpay' | 'manual';
export type BillingCurrency = 'USD' | 'INR';
export type SubscriptionStatus =
  | 'active'
  | 'trialing'
  | 'past_due'
  | 'canceled'
  | 'incomplete';

export interface ISubscription extends Document {
  userId: Types.ObjectId;
  ownerId: string;
  planId: PlanId;
  billingInterval: BillingInterval;
  provider: BillingProvider;
  providerSubscriptionId: string;
  providerCustomerId: string;
  status: SubscriptionStatus;
  currency: BillingCurrency;
  amountMinor: number;
  currentPeriodStart: Date;
  currentPeriodEnd: Date;
  cancelAtPeriodEnd: boolean;
  canceledAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const SubscriptionSchema = new Schema<ISubscription>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    ownerId: {
      type: String,
      required: true,
      index: true,
    },
    planId: {
      type: String,
      enum: ['free', 'starter', 'pro', 'business'],
      required: true,
    },
    billingInterval: {
      type: String,
      enum: ['monthly', 'yearly'],
      default: 'monthly',
    },
    provider: {
      type: String,
      enum: ['stripe', 'razorpay', 'manual'],
      required: true,
    },
    providerSubscriptionId: {
      type: String,
      required: true,
      unique: true,
    },
    providerCustomerId: {
      type: String,
      default: '',
    },
    status: {
      type: String,
      enum: ['active', 'trialing', 'past_due', 'canceled', 'incomplete'],
      default: 'active',
      index: true,
    },
    currency: {
      type: String,
      enum: ['USD', 'INR'],
      required: true,
    },
    amountMinor: {
      type: Number,
      required: true,
      min: 0,
    },
    currentPeriodStart: {
      type: Date,
      required: true,
    },
    currentPeriodEnd: {
      type: Date,
      required: true,
    },
    cancelAtPeriodEnd: {
      type: Boolean,
      default: false,
    },
    canceledAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

SubscriptionSchema.index({ userId: 1, status: 1 });
SubscriptionSchema.index({ ownerId: 1, updatedAt: -1 });

export const Subscription: Model<ISubscription> =
  mongoose.models.Subscription ||
  mongoose.model<ISubscription>('Subscription', SubscriptionSchema);
