import { randomBytes } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { RequestHandler } from 'express';
import multer from 'multer';
import { AppError, BadRequestError } from '../errors/AppError';
import { asyncHandler } from '../middlewares/asyncHandler';

export const MAX_COVER_BYTES = 2 * 1024 * 1024;
export const COVER_FIELD = 'cover';
export const UPLOADS_URL_PREFIX = '/uploads/';

const INVALID_TYPE = 'Solo se admiten imágenes JPG, PNG o WEBP';

interface ImageType {
  mime: string;
  extension: string;
}

const JPEG: ImageType = { mime: 'image/jpeg', extension: 'jpg' };
const PNG: ImageType = { mime: 'image/png', extension: 'png' };
const WEBP: ImageType = { mime: 'image/webp', extension: 'webp' };
const ALLOWED_MIMES: ReadonlySet<string> = new Set([JPEG.mime, PNG.mime, WEBP.mime]);

/** Identifies the image format from its leading bytes; the client-supplied name and mime type are never trusted. */
function detectImageType(buffer: Buffer): ImageType | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return JPEG;
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return PNG;
  }
  if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') {
    return WEBP;
  }
  return null;
}

// Files created by this service: 32 hex chars plus a known extension, nothing else.
const STORED_NAME = /^[a-f0-9]{32}\.(jpg|png|webp)$/;

export interface UploadService {
  /** Parses the optional `cover` file, validates it and stores it; sets `req.coverUrl` when a file was sent. */
  coverUpload: RequestHandler[];
  /** Deletes a stored cover by its public url; unknown or foreign urls are ignored. */
  remove(imageUrl: string | null): Promise<void>;
}

function toAppError(err: unknown): AppError {
  if (err instanceof AppError) return err;
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') return new BadRequestError('La imagen no puede superar 2 MB');
    return new BadRequestError('Archivo no válido');
  }
  // Malformed multipart bodies surface as plain errors from the parser.
  return new BadRequestError('No se pudo leer el archivo enviado');
}

export function createUploadService(uploadsDir: string): UploadService {
  // Memory storage keeps rejected files off the disk: nothing is written until the signature check passes.
  const parser = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_COVER_BYTES, files: 1 },
    fileFilter: (_req, file, cb) => {
      if (!ALLOWED_MIMES.has(file.mimetype)) {
        cb(new BadRequestError(INVALID_TYPE));
        return;
      }
      cb(null, true);
    },
  }).single(COVER_FIELD);

  const parse: RequestHandler = (req, res, next) => {
    parser(req, res, (err: unknown) => (err ? next(toAppError(err)) : next()));
  };

  const persist: RequestHandler = asyncHandler(async (req, _res, next) => {
    const file = req.file;
    if (!file) {
      next();
      return;
    }
    const detected = detectImageType(file.buffer);
    if (!detected || detected.mime !== file.mimetype) {
      next(new BadRequestError(INVALID_TYPE));
      return;
    }
    await mkdir(uploadsDir, { recursive: true });
    const name = `${randomBytes(16).toString('hex')}.${detected.extension}`;
    await writeFile(path.join(uploadsDir, name), file.buffer, { flag: 'wx' });
    req.coverUrl = `${UPLOADS_URL_PREFIX}${name}`;
    next();
  });

  async function remove(imageUrl: string | null): Promise<void> {
    if (!imageUrl?.startsWith(UPLOADS_URL_PREFIX)) return;
    const name = imageUrl.slice(UPLOADS_URL_PREFIX.length);
    if (!STORED_NAME.test(name)) return;
    try {
      await unlink(path.join(uploadsDir, name));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
    }
  }

  return { coverUpload: [parse, persist], remove };
}
