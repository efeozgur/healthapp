import type { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { logger } from '../config/logger.js';
import { t as translate, ensureI18n } from '../i18n/index.js';

declare module 'express-serve-static-core' {
  interface Request {
    locale?: string;
  }
}

/**
 * Application-level error. The `code` is used as an i18n key in the error
 * response (e.g. "errors.UNAUTHORIZED" / "auth.INVALID_CREDENTIALS").
 * The raw `message` is logged for debugging but replaced by the translated
 * version in the response.
 */
export class AppError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;
  public readonly vars?: Record<string, unknown>;

  constructor(
    status: number,
    code: string,
    messageOrKey?: string,
    detailsOrVars?: unknown,
    opts: { details?: unknown; vars?: Record<string, unknown> } = {}
  ) {
    // Backwards-compatible signature: (status, code, message, details) — treat
    // 4th arg as details when not using the opts bag.
    const details = opts.details ?? detailsOrVars;
    const vars = opts.vars;
    super(messageOrKey ?? code);
    this.status = status;
    this.code = code;
    this.details = details;
    this.vars = vars;
    this.name = 'AppError';
  }
}

export class NotFoundError extends AppError {
  constructor(resource = 'Resource') {
    super(404, 'errors.NOT_FOUND', undefined, undefined, { vars: { resource } });
  }
}

export class UnauthorizedError extends AppError {
  constructor(code = 'errors.UNAUTHORIZED', vars?: Record<string, unknown>) {
    super(401, code, undefined, undefined, { vars });
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Forbidden') {
    super(403, 'errors.FORBIDDEN', message);
  }
}

export class ConflictError extends AppError {
  constructor(code = 'errors.CONFLICT', vars?: Record<string, unknown>) {
    super(409, code, undefined, undefined, { vars });
  }
}

export class ValidationError extends AppError {
  constructor(details: unknown, message = 'Request validation failed') {
    super(400, 'errors.VALIDATION_ERROR', message, details);
  }
}

function localizeError(err: AppError, locale: string): string {
  ensureI18n(locale);
  const translated = translate(err.code, err.vars);
  // If i18n didn't find the key, translate() returns the key itself.
  // Fall back to the raw message in that case.
  if (translated === err.code && err.message && err.message !== err.code) {
    return err.message;
  }
  return translated;
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _next: NextFunction
): void {
  let status = 500;
  let code = 'errors.INTERNAL_ERROR';
  let message = 'An unexpected error occurred';
  let details: unknown;

  const locale = req.locale ?? 'en';

  if (err instanceof AppError) {
    status = err.status;
    code = err.code;
    message = localizeError(err, locale);
    details = err.details;
  } else if (err instanceof ZodError) {
    status = 400;
    code = 'errors.VALIDATION_ERROR';
    ensureI18n(locale);
    message = translate('errors.VALIDATION_ERROR');
    details = err.flatten();
  } else if (err instanceof Error) {
    message = err.message;
  }

  logger.error(
    { err, requestId: req.requestId, path: req.path, method: req.method },
    'Request failed'
  );

  res.status(status).json({
    error: {
      code,
      message,
      details,
      requestId: req.requestId,
    },
  });
}
