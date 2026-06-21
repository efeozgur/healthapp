import { Router } from 'express';
import multer from 'multer';
import { requireAuth } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { exportQuerySchema } from './importExport.schema.js';
import { exportController, importController } from './importExport.controller.js';

export const importExportRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

// requireAuth is applied per-route (NOT at router level) so that unknown
// paths under /api fall through to the 404 middleware instead of returning
// a misleading 401.

importExportRouter.get('/export', requireAuth, validate(exportQuerySchema, { source: 'query' }), exportController);
importExportRouter.post('/import', requireAuth, upload.single('file'), importController);
