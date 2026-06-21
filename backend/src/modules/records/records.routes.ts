import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import {
  createRecordSchema,
  updateRecordSchema,
  listRecordsQuerySchema,
  bulkDeleteSchema,
} from './records.schema.js';
import {
  listRecordsController,
  getRecordController,
  createRecordController,
  updateRecordController,
  deleteRecordController,
  bulkDeleteRecordsController,
} from './records.controller.js';

export const recordsRouter = Router();

recordsRouter.use(requireAuth);

// /bulk-delete must be declared BEFORE /:id or Express will treat 'bulk-delete' as an id.
recordsRouter.post('/bulk-delete', validate(bulkDeleteSchema), bulkDeleteRecordsController);

recordsRouter.get('/', validate(listRecordsQuerySchema, { source: 'query' }), listRecordsController);
recordsRouter.get('/:id', getRecordController);
recordsRouter.post('/', validate(createRecordSchema), createRecordController);
recordsRouter.patch('/:id', validate(updateRecordSchema), updateRecordController);
recordsRouter.delete('/:id', deleteRecordController);
