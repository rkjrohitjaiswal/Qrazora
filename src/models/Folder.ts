import mongoose, { Schema, type Document, type Model } from 'mongoose';

export interface IFolder extends Document {
  ownerId: string;
  name: string;
  color: string;
  createdAt: Date;
  updatedAt: Date;
}

const FolderSchema = new Schema<IFolder>(
  {
    ownerId: {
      type: String,
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 60,
    },
    color: {
      type: String,
      default: '#E87945',
      match: /^#[0-9A-Fa-f]{6}$/,
    },
  },
  {
    timestamps: true,
  }
);

FolderSchema.index({ ownerId: 1, name: 1 }, { unique: true });
FolderSchema.index({ ownerId: 1, createdAt: -1 });

export const Folder: Model<IFolder> =
  mongoose.models.Folder || mongoose.model<IFolder>('Folder', FolderSchema);
