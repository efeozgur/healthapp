import type { Request, Response, NextFunction } from 'express';
import { UnauthorizedError, AppError } from '../../middleware/errorHandler.js';
import { exportQuerySchema, importModeSchema } from './importExport.schema.js';
import { exportRecords, importRecords } from './importExport.service.js';

export async function exportController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) throw new UnauthorizedError();
    const { format, from, to } = req.query as unknown as { format: 'csv' | 'json'; from?: string; to?: string };
    const { stream, filename, contentType } = await exportRecords(req.user.id, format, { from, to });

    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    // Disable nginx gzip on this stream (already compressed text)
    res.setHeader('X-Accel-Buffering', 'no');
    stream.pipe(res);
  } catch (err) {
    next(err);
  }
}

const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

export async function importController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) throw new UnauthorizedError();

    const mode = importModeSchema.parse(req.query.mode);
    const format = (req.query.format ?? 'csv') === 'json' ? 'json' : 'csv';

    if (!req.file) {
      throw new AppError(400, 'errors.NO_FILE');
    }
    if (req.file.size > MAX_FILE_BYTES) {
      throw new AppError(413, 'errors.FILE_TOO_LARGE', `File exceeds ${MAX_FILE_BYTES / 1024 / 1024}MB`);
    }

    const text = req.file.buffer.toString('utf8');
    const result = await importRecords(req.user.id, text, format, mode);
    res.json({ data: result });
  } catch (err) {
    next(err);
  }
}
