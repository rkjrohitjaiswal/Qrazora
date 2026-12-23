import mongoose, { Schema, type Document, type Model } from 'mongoose';

export interface ILogoAsset extends Document {
  ownerId: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp' | 'image/svg+xml';
  data: Buffer;
  sizeBytes: number;
  createdAt: Date;
}

const LogoAssetSchema = new Schema<ILogoAsset>(
  {
    ownerId: {
      type: String,
      required: true,
      index: true,
    },
    mimeType: {
      type: String,
      enum: ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'],
      required: true,
    },
    data: {
      type: Buffer,
      required: true,
    },
    sizeBytes: {
      type: Number,
      required: true,
      min: 1,
      max: 260_000,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  }
);

export const LogoAsset: Model<ILogoAsset> =
  mongoose.models.LogoAsset || mongoose.model<ILogoAsset>('LogoAsset', LogoAssetSchema);
