import mongoose, { Schema, type Document, type Model } from 'mongoose';

export type WebhookEventStatus = 'processing' | 'processed' | 'failed';

export interface IWebhookEvent extends Document {
  provider: 'stripe' | 'razorpay';
  eventId: string;
  eventType: string;
  status: WebhookEventStatus;
  attempts: number;
  error?: string;
  processedAt: Date | null;
}

const WebhookEventSchema = new Schema<IWebhookEvent>(
  {
    provider: {
      type: String,
      enum: ['stripe', 'razorpay'],
      required: true,
    },
    eventId: {
      type: String,
      required: true,
    },
    eventType: {
      type: String,
      required: true,
    },
    status: {
      type: String,
      enum: ['processing', 'processed', 'failed'],
      default: 'processing',
    },
    attempts: {
      type: Number,
      default: 1,
      min: 1,
    },
    error: {
      type: String,
      default: '',
    },
    processedAt: {
      type: Date,
      default: null,
    },
  },
  {
    versionKey: false,
  }
);

WebhookEventSchema.index({ provider: 1, eventId: 1 }, { unique: true });

export const WebhookEvent: Model<IWebhookEvent> =
  mongoose.models.WebhookEvent ||
  mongoose.model<IWebhookEvent>('WebhookEvent', WebhookEventSchema);
