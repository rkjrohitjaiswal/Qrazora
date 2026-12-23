import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';

export type VerificationTokenType = 'email_verify' | 'password_reset';

export interface IVerificationToken extends Document {
  userId: Types.ObjectId;
  email: string;
  tokenHash: string;
  type: VerificationTokenType;
  expiresAt: Date;
  usedAt: Date | null;
  createdAt: Date;
}

const VerificationTokenSchema = new Schema<IVerificationToken>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    tokenHash: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    type: {
      type: String,
      enum: ['email_verify', 'password_reset'],
      required: true,
      index: true,
    },
    expiresAt: {
      type: Date,
      required: true,
      index: { expires: 0 },
    },
    usedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  }
);

VerificationTokenSchema.index({ userId: 1, type: 1, usedAt: 1 });

export const VerificationToken: Model<IVerificationToken> =
  mongoose.models.VerificationToken ||
  mongoose.model<IVerificationToken>('VerificationToken', VerificationTokenSchema);
