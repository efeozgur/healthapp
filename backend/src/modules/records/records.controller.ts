import type { Request, Response, NextFunction } from 'express';
import { UnauthorizedError } from '../../middleware/errorHandler.js';
import {
  listRecords,
  getRecord,
  createRecord,
  updateRecord,
  deleteRecord,
  bulkDeleteRecords,
} from './records.service.js';

export async function listRecordsController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) throw new UnauthorizedError();
    // query was parsed by validate() and lives at req.query
    const q = req.query as unknown as Parameters<typeof listRecords>[1];
    const { data, total } = await listRecords(req.user.id, q);
    res.json({
      data,
      meta: {
        page: q.page,
        pageSize: q.pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / q.pageSize)),
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function getRecordController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) throw new UnauthorizedError();
    const id = Number(req.params.id);
    const record = await getRecord(req.user.id, id);
    res.json({ data: record });
  } catch (err) {
    next(err);
  }
}

export async function createRecordController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) throw new UnauthorizedError();
    const record = await createRecord(req.user.id, req.body);
    res.status(201).json({ data: record });
  } catch (err) {
    next(err);
  }
}

export async function updateRecordController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) throw new UnauthorizedError();
    const id = Number(req.params.id);
    const record = await updateRecord(req.user.id, id, req.body);
    res.json({ data: record });
  } catch (err) {
    next(err);
  }
}

export async function deleteRecordController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) throw new UnauthorizedError();
    const id = Number(req.params.id);
    await deleteRecord(req.user.id, id);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
}

export async function bulkDeleteRecordsController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) throw new UnauthorizedError();
    const deleted = await bulkDeleteRecords(req.user.id, req.body.ids);
    res.json({ data: { deleted } });
  } catch (err) {
    next(err);
  }
}
