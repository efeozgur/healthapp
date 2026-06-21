import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import {
  createCategorySchema,
  updateCategorySchema,
} from './categories.schema.js';
import {
  listCategoriesController,
  createCategoryController,
  updateCategoryController,
  deleteCategoryController,
} from './categories.controller.js';

export const categoriesRouter = Router();

categoriesRouter.use(requireAuth);

categoriesRouter.get('/', listCategoriesController);
categoriesRouter.post('/', validate(createCategorySchema), createCategoryController);
categoriesRouter.patch('/:id', validate(updateCategorySchema), updateCategoryController);
categoriesRouter.delete('/:id', deleteCategoryController);
