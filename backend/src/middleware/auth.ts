import type { Request, Response, NextFunction } from 'express';
import { verifyAccessToken, getUserById } from '../modules/auth/auth.service.js';
import { UnauthorizedError } from './errorHandler.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: {
        id: number;
        email: string;
        displayName: string;
        locale: 'tr' | 'en';
        theme: 'light' | 'dark' | 'system';
        units: 'metric' | 'imperial';
      };
    }
  }
}

/**
 * Verify the Bearer JWT in Authorization header. Attach the public user
 * to req.user. Reject with 401 on missing/invalid token.
 */
export async function requireAuth(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const header = req.header('authorization') ?? '';
    const [scheme, token] = header.split(' ');
    if (scheme !== 'Bearer' || !token) {
      next(new UnauthorizedError('errors.UNAUTHORIZED', { reason: 'Authentication required' }));
      return;
    }
    const claims = verifyAccessToken(token);
    const user = await getUserById(claims.sub);
    if (!user) {
      next(new UnauthorizedError('errors.UNAUTHORIZED', { reason: 'User no longer exists' }));
      return;
    }
    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}
