import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import {
  summaryQuerySchema,
  trendsQuerySchema,
  distributionQuerySchema,
} from './analytics.schema.js';
import {
  getSummaryController,
  getTrendsController,
  getCategoryDistributionController,
  getBmiDistributionController,
} from './analytics.controller.js';

export const analyticsRouter = Router();

analyticsRouter.use(requireAuth);

analyticsRouter.get('/summary', validate(summaryQuerySchema, { source: 'query' }), getSummaryController);
analyticsRouter.get('/trends', validate(trendsQuerySchema, { source: 'query' }), getTrendsController);
analyticsRouter.get('/distribution/categories', validate(distributionQuerySchema, { source: 'query' }), getCategoryDistributionController);
analyticsRouter.get('/distribution/bmi', validate(distributionQuerySchema, { source: 'query' }), getBmiDistributionController);
