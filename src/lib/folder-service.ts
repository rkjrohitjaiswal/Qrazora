import mongoose from 'mongoose';
import { Folder, type IFolder } from '@/models/Folder';
import { QrCode } from '@/models/QrCode';

export interface FolderDTO {
  id: string;
  name: string;
  color: string;
  qrCount: number;
  createdAt: string;
  updatedAt: string;
}

function toFolderDto(doc: IFolder, qrCount = 0): FolderDTO {
  return {
    id: String(doc._id),
    name: doc.name,
    color: doc.color,
    qrCount,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export async function listFolders(ownerId: string): Promise<FolderDTO[]> {
  const [folders, counts] = await Promise.all([
    Folder.find({ ownerId }).sort({ name: 1 }).exec(),
    QrCode.aggregate<{ _id: mongoose.Types.ObjectId | null; count: number }>([
      { $match: { ownerId, folderId: { $ne: null } } },
      { $group: { _id: '$folderId', count: { $sum: 1 } } },
    ]).exec(),
  ]);

  const countMap = new Map<string, number>();
  for (const row of counts) {
    if (row._id) {
      countMap.set(String(row._id), row.count);
    }
  }

  return folders.map((f) => toFolderDto(f, countMap.get(String(f._id)) ?? 0));
}

export async function createFolder(
  ownerId: string,
  input: { name: string; color: string }
): Promise<FolderDTO> {
  const created = await Folder.create({
    ownerId,
    name: input.name,
    color: input.color,
  });
  return toFolderDto(created, 0);
}

export async function updateFolder(
  id: string,
  ownerId: string,
  input: { name?: string; color?: string }
): Promise<FolderDTO | null> {
  if (!mongoose.isValidObjectId(id)) return null;
  const updateFields: Record<string, unknown> = {};
  if (input.name !== undefined) updateFields.name = input.name;
  if (input.color !== undefined) updateFields.color = input.color;

  const updated = await Folder.findOneAndUpdate(
    { _id: id, ownerId },
    { $set: updateFields },
    { returnDocument: 'after', runValidators: true }
  ).exec();

  if (!updated) return null;
  const qrCount = await QrCode.countDocuments({ ownerId, folderId: updated._id }).exec();
  return toFolderDto(updated, qrCount);
}

export async function deleteFolder(id: string, ownerId: string): Promise<boolean> {
  if (!mongoose.isValidObjectId(id)) return false;
  const deleted = await Folder.findOneAndDelete({ _id: id, ownerId }).exec();
  if (!deleted) return false;

  await QrCode.updateMany(
    { ownerId, folderId: deleted._id },
    { $set: { folderId: null } }
  ).exec();

  return true;
}

export async function verifyFolderOwnership(
  folderId: string,
  ownerId: string
): Promise<mongoose.Types.ObjectId | null> {
  if (!mongoose.isValidObjectId(folderId)) return null;
  const exists = await Folder.findOne({ _id: folderId, ownerId })
    .select('_id')
    .lean()
    .exec();
  return exists ? new mongoose.Types.ObjectId(String(exists._id)) : null;
}
