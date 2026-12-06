import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';

export interface IScanEvent extends Document {
  qrCodeId: Types.ObjectId;
  shortCode: string;
  scannedAt: Date;
  userAgent: string;
  referer: string;
  ipHash: string;
}

const ScanEventSchema = new Schema<IScanEvent>(
  {
    qrCodeId: {
      type: Schema.Types.ObjectId,
      ref: 'QrCode',
      required: true,
      index: true,
    },
    shortCode: {
      type: String,
      required: true,
      index: true,
    },
    scannedAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
    userAgent: {
      type: String,
      default: '',
      maxlength: 300,
    },
    referer: {
      type: String,
      default: '',
      maxlength: 300,
    },
    ipHash: {
      type: String,
      default: '',
      maxlength: 64,
    },
  },
  {
    versionKey: false,
  }
);

export const ScanEvent: Model<IScanEvent> =
  mongoose.models.ScanEvent || mongoose.model<IScanEvent>('ScanEvent', ScanEventSchema);
