import type { Request, Response, NextFunction } from 'express';
import { negotiateLocale } from '../i18n/index.js';

/**
 * Detect the user's preferred locale from Accept-Language and attach it
 * to the request so the error handler can translate messages accordingly.
 */
export function localeMiddleware(req: Request, _res: Response, next: NextFunction): void {
  const header = req.header('accept-language');
  req.locale = negotiateLocale(header);
  next();
}
