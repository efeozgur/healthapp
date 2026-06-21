import type { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { UnauthorizedError } from '../../middleware/errorHandler.js';
import { updateProfile, softDeleteUser } from './users.service.js';

const deleteAccountSchema = z.object({ password: z.string().min(1).max(128) });

export async function updateProfileController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) throw new UnauthorizedError();
    const updated = await updateProfile(req.user.id, req.body);
    res.json({ data: updated });
  } catch (err) {
    next(err);
  }
}

export async function deleteAccountController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) throw new UnauthorizedError();
    const { password } = deleteAccountSchema.parse(req.body);
    await softDeleteUser(req.user.id, password);
    // Clear the refresh cookie so the client stops trying to refresh.
    res.clearCookie('ht_refresh', { path: '/api/auth' });
    res.status(204).end();
  } catch (err) {
    next(err);
  }
}
