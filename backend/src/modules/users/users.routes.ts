import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { updateProfileSchema } from './users.schema.js';
import { updateProfileController, deleteAccountController } from './users.controller.js';

export const usersRouter = Router();

usersRouter.use(requireAuth);

usersRouter.patch('/me', validate(updateProfileSchema), updateProfileController);
usersRouter.delete('/me', deleteAccountController);
