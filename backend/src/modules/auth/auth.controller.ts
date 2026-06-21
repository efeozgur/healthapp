import type { Request, Response, NextFunction } from 'express';
import { env } from '../../config/env.js';
import {
  registerUser,
  authenticateUser,
  getUserById,
  signAccessToken,
  issueRefreshToken,
  rotateRefreshToken,
  revokeActiveAndAllForUser,
  createPasswordResetToken,
  resetPasswordWithToken,
  updatePassword,
} from './auth.service.js';
import { UnauthorizedError } from '../../middleware/errorHandler.js';

const REFRESH_COOKIE = 'ht_refresh';

function refreshCookieOptions() {
  return {
    httpOnly: true as const,
    secure: env.COOKIE_SECURE,
    sameSite: 'strict' as const,
    path: '/api/auth',
    maxAge: env.REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000,
    ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
  };
}

function metaFromReq(req: Request): { userAgent?: string; ip?: string } {
  return {
    userAgent: req.header('user-agent') ?? undefined,
    ip: req.ip,
  };
}

function sendAuthResponse(res: Response, userId: number, user: Awaited<ReturnType<typeof getUserById>>, refreshRaw: string, expiresAt: Date): void {
  if (!user) throw new UnauthorizedError();
  const accessToken = signAccessToken(user);
  res.cookie(REFRESH_COOKIE, refreshRaw, refreshCookieOptions());
  res.json({
    data: { accessToken, user },
    meta: { refreshExpiresAt: expiresAt.toISOString() },
  });
  void userId;
}

// ----- POST /auth/register -----
export async function registerController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const input = req.body as {
      email: string;
      password: string;
      displayName: string;
      locale?: 'tr' | 'en';
    };
    const user = await registerUser(input);
    const { rawToken, expiresAt } = await issueRefreshToken(user.id, metaFromReq(req));
    sendAuthResponse(res, user.id, user, rawToken, expiresAt);
  } catch (err) {
    next(err);
  }
}

// ----- POST /auth/login -----
export async function loginController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { email, password } = req.body as { email: string; password: string };
    const user = await authenticateUser(email, password);
    const { rawToken, expiresAt } = await issueRefreshToken(user.id, metaFromReq(req));
    sendAuthResponse(res, user.id, user, rawToken, expiresAt);
  } catch (err) {
    next(err);
  }
}

// ----- POST /auth/refresh -----
export async function refreshController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const raw = req.cookies?.[REFRESH_COOKIE];
    if (!raw) throw new UnauthorizedError('Missing refresh token');
    const { userId, rawToken, expiresAt } = await rotateRefreshToken(raw, metaFromReq(req));
    const user = await getUserById(userId);
    if (!user) throw new UnauthorizedError('User no longer exists');

    res.cookie(REFRESH_COOKIE, rawToken, refreshCookieOptions());
    const accessToken = signAccessToken(user);
    res.json({
      data: { accessToken, user },
      meta: { refreshExpiresAt: expiresAt.toISOString() },
    });
  } catch (err) {
    // Clear cookie on failure to avoid repeated bad state
    res.clearCookie(REFRESH_COOKIE, { path: '/api/auth' });
    next(err);
  }
}

// ----- POST /auth/logout -----
export async function logoutController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const raw = req.cookies?.[REFRESH_COOKIE];
    if (raw) {
      await revokeActiveAndAllForUser(raw);
    }
    res.clearCookie(REFRESH_COOKIE, { path: '/api/auth' });
    res.status(204).end();
  } catch (err) {
    next(err);
  }
}

// ----- GET /auth/me -----
export async function meController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) throw new UnauthorizedError();
    res.json({ data: req.user });
  } catch (err) {
    next(err);
  }
}

// ----- POST /auth/forgot -----
export async function forgotController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { email } = req.body as { email: string };
    // Always return 204 — do not leak whether the email exists.
    const token = await createPasswordResetToken(email);
    // In dev, log the token to console so the user can reset without an email server.
    if (token && env.NODE_ENV !== 'production') {
      // eslint-disable-next-line no-console
      console.log(`📧 [DEV] Password reset token for ${email}: ${token}`);
    }
    // TODO Phase 6+: actually send the email.
    res.status(204).end();
  } catch (err) {
    next(err);
  }
}

// ----- POST /auth/reset -----
export async function resetController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { token, newPassword } = req.body as { token: string; newPassword: string };
    await resetPasswordWithToken(token, newPassword);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
}

// ----- POST /users/me/password -----
export async function updatePasswordController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) throw new UnauthorizedError();
    const { currentPassword, newPassword } = req.body as {
      currentPassword: string;
      newPassword: string;
    };
    await updatePassword(req.user.id, currentPassword, newPassword);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
}
