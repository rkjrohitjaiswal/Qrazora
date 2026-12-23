import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';
import type { PlanId } from '@/models/User';
import type {
  BillingCurrency,
  BillingInterval,
  BillingProvider,
} from '@/models/Subscription';

export type PaymentStatus = 'succeeded' | 'failed' | 'pending' | 'refunded';

export interface IPaymentTransaction extends Document {
  userId: Types.ObjectId;
  ownerId: string;
  subscriptionId: Types.ObjectId | null;
  provider: BillingProvider;
  providerPaymentId: string;
  providerOrderId: string;
  planId: PlanId;
  billingInterval: BillingInterval;
  currency: BillingCurrency;
  amountMinor: number;
  status: PaymentStatus;
  invoiceNumber: string;
  invoiceUrl: string;
  failureReason: string;
  createdAt: Date;
  updatedAt: Date;
}

const PaymentTransactionSchema = new Schema<IPaymentTransaction>(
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
    subscriptionId: {
      type: Schema.Types.ObjectId,
      ref: 'Subscription',
      default: null,
    },
    provider: {
      type: String,
      enum: ['stripe', 'razorpay', 'manual'],
      required: true,
    },
    providerPaymentId: {
      type: String,
      required: true,
      unique: true,
    },
    providerOrderId: {
      type: String,
      default: '',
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
    status: {
      type: String,
      enum: ['succeeded', 'failed', 'pending', 'refunded'],
      required: true,
      index: true,
    },
    invoiceNumber: {
      type: String,
      unique: true,
      sparse: true,
    },
    invoiceUrl: {
      type: String,
      default: '',
    },
    failureReason: {
      type: String,
      default: '',
      maxlength: 300,
    },
  },
  {
    timestamps: true,
  }
);

PaymentTransactionSchema.index({ ownerId: 1, createdAt: -1 });

export const PaymentTransaction: Model<IPaymentTransaction> =
  mongoose.models.PaymentTransaction ||
  mongoose.model<IPaymentTransaction>('PaymentTransaction', PaymentTransactionSchema);
