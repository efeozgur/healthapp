import { z } from 'zod';

const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Color must be a hex code like #64748b');

export const createCategorySchema = z.object({
  name: z.string().min(1).max(40).trim(),
  color: hexColor.optional(),
  icon: z.string().max(40).optional(),
});
export type CreateCategoryInput = z.infer<typeof createCategorySchema>;

export const updateCategorySchema = createCategorySchema.partial();
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;
