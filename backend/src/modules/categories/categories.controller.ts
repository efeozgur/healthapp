import type { Request, Response, NextFunction } from 'express';
import {
  listCategories,
  createCategory,
  updateCategory,
  deleteCategory,
} from './categories.service.js';
import { UnauthorizedError } from '../../middleware/errorHandler.js';

export async function listCategoriesController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) throw new UnauthorizedError();
    const rows = await listCategories(req.user.id);
    res.json({ data: rows });
  } catch (err) {
    next(err);
  }
}

export async function createCategoryController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) throw new UnauthorizedError();
    const row = await createCategory(req.user.id, req.body);
    res.status(201).json({ data: row });
  } catch (err) {
    next(err);
  }
}

export async function updateCategoryController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) throw new UnauthorizedError();
    const id = Number(req.params.id);
    const row = await updateCategory(req.user.id, id, req.body);
    res.json({ data: row });
  } catch (err) {
    next(err);
  }
}

export async function deleteCategoryController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) throw new UnauthorizedError();
    const id = Number(req.params.id);
    await deleteCategory(req.user.id, id);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
}
