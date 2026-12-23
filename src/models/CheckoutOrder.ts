import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';
import type { PlanId } from '@/models/User';
import type { BillingCurrency, BillingInterval } from '@/models/Subscription';

export type CheckoutOrderStatus = 'pending' | 'consumed' | 'expired' | 'failed';

export interface ICheckoutOrder extends Document {
  orderId: string;
  userId: Types.ObjectId;
  planId: Exclude<PlanId, 'free'>;
  billingInterval: BillingInterval;
  currency: BillingCurrency;
  amountMinor: number;
  provider: 'stripe' | 'razorpay';
  status: CheckoutOrderStatus;
  expiresAt: Date;
  verifiedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const CheckoutOrderSchema = new Schema<ICheckoutOrder>(
  {
    orderId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    planId: {
      type: String,
      enum: ['starter', 'pro', 'business'],
      required: true,
    },
    billingInterval: {
      type: String,
      enum: ['monthly', 'yearly'],
      required: true,
    },
    currency: {
      type: String,
      enum: ['USD', 'INR'],
      required: true,
    },
    amountMinor: {
      type: Number,
      required: true,
      min: 1,
    },
    provider: {
      type: String,
      enum: ['stripe', 'razorpay'],
      required: true,
    },
    status: {
      type: String,
      enum: ['pending', 'consumed', 'expired', 'failed'],
      default: 'pending',
      index: true,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    verifiedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

CheckoutOrderSchema.index({ orderId: 1, userId: 1 });

export const CheckoutOrder: Model<ICheckoutOrder> =
  mongoose.models.CheckoutOrder ||
  mongoose.model<ICheckoutOrder>('CheckoutOrder', CheckoutOrderSchema);
