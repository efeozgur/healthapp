import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { validate } from '../../middleware/validate.js';
import { requireAuth } from '../../middleware/auth.js';
import {
  registerSchema,
  loginSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  updatePasswordSchema,
} from './auth.schema.js';
import {
  registerController,
  loginController,
  refreshController,
  logoutController,
  meController,
  forgotController,
  resetController,
  updatePasswordController,
} from './auth.controller.js';

// Strict limiter for credential endpoints to slow down brute-force.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { code: 'errors.RATE_LIMITED', message: 'Too many attempts. Please wait and try again.' } },
});

// Refresh is hit automatically by the SPA; give it a higher ceiling.
const refreshLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
});

export const authRouter = Router();

authRouter.post('/register', authLimiter, validate(registerSchema), registerController);
authRouter.post('/login', authLimiter, validate(loginSchema), loginController);
authRouter.post('/refresh', refreshLimiter, refreshController);
authRouter.post('/logout', logoutController);
authRouter.post('/forgot', authLimiter, validate(forgotPasswordSchema), forgotController);
authRouter.post('/reset', authLimiter, validate(resetPasswordSchema), resetController);
authRouter.get('/me', requireAuth, meController);
authRouter.post('/me/password', requireAuth, validate(updatePasswordSchema), updatePasswordController);
