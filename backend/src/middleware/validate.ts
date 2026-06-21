import type { Request, Response, NextFunction } from 'express';
import type { ZodTypeAny, z } from 'zod';

interface ValidateOptions {
  source?: 'body' | 'query' | 'params';
}

/**
 * Wraps a zod schema as Express middleware. Replaces the original request
 * field with the parsed (typed + defaulted) value.
 */
export function validate<T extends ZodTypeAny>(schema: T, opts: ValidateOptions = {}): (req: Request, res: Response, next: NextFunction) => void {
  const source = opts.source ?? 'body';
  return (req, _res, next) => {
    const data = req[source];
    const result = schema.safeParse(data);
    if (!result.success) {
      next(result.error);
      return;
    }
    // Override with parsed value (mutating req is fine for our purposes)
    (req as unknown as Record<string, unknown>)[source] = result.data;
    next();
  };
}

export type InferSchema<S extends ZodTypeAny> = z.infer<S>;
