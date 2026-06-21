import { z } from 'zod';

export const updateProfileSchema = z
  .object({
    displayName: z.string().min(1).max(80).trim().optional(),
    locale: z.enum(['tr', 'en']).optional(),
    theme: z.enum(['light', 'dark', 'system']).optional(),
    units: z.enum(['metric', 'imperial']).optional(),
  })
  .refine((obj) => Object.keys(obj).length > 0, 'At least one field must be provided');
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
