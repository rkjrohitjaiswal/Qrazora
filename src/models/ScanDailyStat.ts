import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';

export interface IScanDailyStat extends Document {
  qrCodeId: Types.ObjectId;
  ownerId: string;
  date: string; // YYYY-MM-DD (UTC)
  totalScans: number;
  uniqueIpHashes: string[];
  uniqueVisitors: number;
  updatedAt: Date;
}

const ScanDailyStatSchema = new Schema<IScanDailyStat>(
  {
    qrCodeId: {
      type: Schema.Types.ObjectId,
      ref: 'QrCode',
      required: true,
      index: true,
    },
    ownerId: {
      type: String,
      required: true,
      index: true,
    },
    date: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },
    totalScans: {
      type: Number,
      default: 0,
      min: 0,
    },
    uniqueIpHashes: {
      type: [String],
      default: [],
      select: false,
    },
    uniqueVisitors: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: { createdAt: false, updatedAt: true },
    versionKey: false,
  }
);

ScanDailyStatSchema.index({ qrCodeId: 1, date: 1 }, { unique: true });
ScanDailyStatSchema.index({ ownerId: 1, date: -1 });

export const ScanDailyStat: Model<IScanDailyStat> =
  mongoose.models.ScanDailyStat ||
  mongoose.model<IScanDailyStat>('ScanDailyStat', ScanDailyStatSchema);
