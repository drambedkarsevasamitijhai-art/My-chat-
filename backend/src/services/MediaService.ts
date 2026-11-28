import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import fs from 'fs';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { env } from '../config/env.ts';
import { dbStore } from '../models/store.ts';
import type { MediaFileRecord, MessageType } from '../types/index.ts';
import { recordAuditLog } from '../utils/audit.ts';
import { Errors } from '../utils/errors.ts';

const UPLOADS_ROOT = path.resolve(process.cwd(), 'uploads');

const ALLOWED_MIME_MAP: Record<string, { ext: string; category: MessageType }> = {
  'image/jpeg': { ext: 'jpg', category: 'IMAGE' },
  'image/png': { ext: 'png', category: 'IMAGE' },
  'image/webp': { ext: 'webp', category: 'IMAGE' },
  'image/gif': { ext: 'gif', category: 'IMAGE' },
  'video/mp4': { ext: 'mp4', category: 'VIDEO' },
  'video/webm': { ext: 'webm', category: 'VIDEO' },
  'video/quicktime': { ext: 'mov', category: 'VIDEO' },
  'audio/mpeg': { ext: 'mp3', category: 'AUDIO' },
  'audio/ogg': { ext: 'ogg', category: 'VOICE' },
  'audio/webm': { ext: 'weba', category: 'VOICE' },
  'audio/wav': { ext: 'wav', category: 'AUDIO' },
  'audio/mp4': { ext: 'm4a', category: 'AUDIO' },
  'application/pdf': { ext: 'pdf', category: 'PDF' },
  'text/plain': { ext: 'txt', category: 'DOCUMENT' },
  'text/csv': { ext: 'csv', category: 'DOCUMENT' },
  'application/msword': { ext: 'doc', category: 'DOCUMENT' },
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': {
    ext: 'docx',
    category: 'DOCUMENT',
  },
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': {
    ext: 'xlsx',
    category: 'DOCUMENT',
  },
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': {
    ext: 'pptx',
    category: 'DOCUMENT',
  },
};

function sanitizeOriginalName(name: string): string {
  return path.basename(name).replace(/[^a-zA-Z0-9._ -]/g, '_').slice(0, 180) || 'file';
}

class MediaServiceImpl {
  private s3Client: S3Client | null = null;
  private readonly useS3: boolean;

  constructor() {
    this.useS3 = Boolean(
      env.s3.endpoint && env.s3.accessKeyId && env.s3.secretAccessKey && env.s3.bucket
    );
    if (this.useS3) {
      this.s3Client = new S3Client({
        endpoint: env.s3.endpoint,
        region: env.s3.region,
        forcePathStyle: env.s3.forcePathStyle,
        credentials: {
          accessKeyId: env.s3.accessKeyId,
          secretAccessKey: env.s3.secretAccessKey,
        },
      });
    }
  }

  getStorageBackendName(): string {
    return this.useS3 ? 's3-compatible' : 'local-disk-uploads';
  }

  private resolveSafeLocalPath(objectKey: string): string {
    const safeName = path.basename(objectKey);
    const resolved = path.resolve(UPLOADS_ROOT, safeName);
    if (!resolved.startsWith(UPLOADS_ROOT + path.sep)) {
      throw Errors.forbidden('Invalid media path');
    }
    return resolved;
  }

  async uploadFile(
    ownerId: string,
    file: Express.Multer.File
  ): Promise<MediaFileRecord & { url: string; messageType: MessageType }> {
    await dbStore.ensureInitialized();
    const mimeInfo = ALLOWED_MIME_MAP[file.mimetype];
    if (!mimeInfo) {
      throw Errors.badRequest(
        `Unsupported file type (${file.mimetype}). Allowed: images, videos, audio, voice, PDF, and Office/text documents.`
      );
    }

    if (file.size > env.s3.maxUploadSizeBytes) {
      throw Errors.badRequest(
        `File exceeds maximum allowed size (${Math.round(env.s3.maxUploadSizeBytes / 1024 / 1024)} MB).`
      );
    }

    const id = uuidv4();
    const objectKey = `${id}.${mimeInfo.ext}`;

    if (this.useS3 && this.s3Client) {
      await this.s3Client.send(
        new PutObjectCommand({
          Bucket: env.s3.bucket,
          Key: objectKey,
          Body: file.buffer,
          ContentType: file.mimetype,
        })
      );
    } else {
      fs.mkdirSync(UPLOADS_ROOT, { recursive: true });
      const targetPath = this.resolveSafeLocalPath(objectKey);
      fs.writeFileSync(targetPath, file.buffer);
    }

    const record: MediaFileRecord = {
      id,
      ownerId,
      objectKey,
      bucket: this.useS3 ? env.s3.bucket : 'local-uploads',
      originalName: sanitizeOriginalName(file.originalname),
      mimeType: file.mimetype,
      sizeBytes: file.size,
      category: mimeInfo.category,
      createdAt: new Date().toISOString(),
    };

    dbStore.data.mediaFiles.push(record);
    dbStore.save();

    return {
      ...record,
      url: `/api/media/${record.id}`,
      messageType: mimeInfo.category,
    };
  }

  async getSignedOrLocalMedia(fileId: string, viewerId: string) {
    await dbStore.ensureInitialized();
    const record = dbStore.data.mediaFiles.find((f) => f.id === fileId);
    if (!record) throw Errors.notFound('Media file not found.');

    // Authorization check: owner OR participant in a conversation/status referencing this file
    let authorized = record.ownerId === viewerId;
    if (!authorized) {
      const referencingMsg = dbStore.data.messages.find((m) => m.mediaFileId === fileId);
      if (referencingMsg) {
        authorized = dbStore.data.conversationMembers.some(
          (cm) => cm.conversationId === referencingMsg.conversationId && cm.userId === viewerId
        );
      }
    }
    if (!authorized) {
      const referencingStatus = dbStore.data.statuses.find((s) => s.mediaFileId === fileId);
      if (referencingStatus) {
        authorized = true; // Status visibility verified by status feed
      }
    }
    if (!authorized) {
      // Allow avatars referenced in user/group profiles
      const isProfileAvatar =
        dbStore.data.users.some((u) => u.avatarUrl === `/api/media/${fileId}`) ||
        dbStore.data.groups.some((g) => g.avatarUrl === `/api/media/${fileId}`);
      if (isProfileAvatar) authorized = true;
    }

    if (!authorized) {
      throw Errors.forbidden('You do not have access to this media file.');
    }

    if (this.useS3 && this.s3Client) {
      const signedUrl = await getSignedUrl(
        this.s3Client,
        new GetObjectCommand({ Bucket: record.bucket, Key: record.objectKey }),
        { expiresIn: 300 }
      );
      return { mode: 'redirect' as const, signedUrl, record };
    }

    const filePath = this.resolveSafeLocalPath(record.objectKey);
    if (!fs.existsSync(filePath)) {
      throw Errors.notFound('Media file binary not found on disk.');
    }

    return { mode: 'local' as const, filePath, record };
  }

  async deleteMedia(fileId: string, userId: string): Promise<void> {
    await dbStore.ensureInitialized();
    const record = dbStore.data.mediaFiles.find((f) => f.id === fileId);
    if (!record) throw Errors.notFound('Media file not found.');
    if (record.ownerId !== userId) {
      throw Errors.forbidden('Only the uploader can delete this media file.');
    }

    if (this.useS3 && this.s3Client) {
      await this.s3Client.send(
        new DeleteObjectCommand({ Bucket: record.bucket, Key: record.objectKey })
      );
    } else {
      const filePath = this.resolveSafeLocalPath(record.objectKey);
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    }

    dbStore.data.mediaFiles = dbStore.data.mediaFiles.filter((f) => f.id !== fileId);
    dbStore.save();
    recordAuditLog({
      userId,
      action: 'MEDIA_DELETED',
      details: { fileId },
    });
  }
}

export const MediaService = new MediaServiceImpl();
