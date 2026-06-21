import type { Request, Response, NextFunction } from 'express';
import { UnauthorizedError } from '../../middleware/errorHandler.js';
import {
  getSummary,
  getTrends,
  getCategoryDistribution,
  getBmiDistribution,
} from './analytics.service.js';

export async function getSummaryController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) throw new UnauthorizedError();
    const { range } = req.query as unknown as { range: number };
    const data = await getSummary(req.user.id, range);
    res.json({ data, meta: { range } });
  } catch (err) {
    next(err);
  }
}

export async function getTrendsController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) throw new UnauthorizedError();
    const q = req.query as unknown as { range: number; metric: 'weight' | 'bmi' };
    const data = await getTrends(req.user.id, q.range, q.metric);
    res.json({ data, meta: { range: q.range, metric: q.metric } });
  } catch (err) {
    next(err);
  }
}

export async function getCategoryDistributionController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) throw new UnauthorizedError();
    const { range } = req.query as unknown as { range: number };
    const data = await getCategoryDistribution(req.user.id, range);
    res.json({ data, meta: { range } });
  } catch (err) {
    next(err);
  }
}

export async function getBmiDistributionController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) throw new UnauthorizedError();
    const { range } = req.query as unknown as { range: number };
    const data = await getBmiDistribution(req.user.id, range);
    res.json({ data, meta: { range } });
  } catch (err) {
    next(err);
  }
}
