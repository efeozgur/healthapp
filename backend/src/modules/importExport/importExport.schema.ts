import { z } from 'zod';

export const exportQuerySchema = z.object({
  format: z.enum(['csv', 'json']).default('csv'),
  from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'from must be YYYY-MM-DD')
    .optional(),
  to: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'to must be YYYY-MM-DD')
    .optional(),
});
export type ExportQuery = z.infer<typeof exportQuerySchema>;

export const importModeSchema = z.enum(['merge', 'replace']);
export type ImportMode = z.infer<typeof importModeSchema>;

// Row schema for both CSV and JSON import. Height/weight are strings because
// they come from CSV — we coerce to numbers and validate ranges.
export const importRowSchema = z.object({
  recordDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'recordDate must be YYYY-MM-DD')
    .refine((s) => !Number.isNaN(Date.parse(s)), 'Invalid date'),
  heightCm: z
    .union([z.number(), z.string()])
    .transform((v) => (typeof v === 'number' ? v.toString() : v.trim()))
    .refine((s) => s === '' || /^\d+(\.\d+)?$/.test(s), 'heightCm must be a number')
    .refine((s) => s === '' || (Number(s) >= 30 && Number(s) <= 260), 'heightCm must be 30..260 cm')
    .optional()
    .nullable(),
  weightKg: z
    .union([z.number(), z.string()])
    .transform((v) => (typeof v === 'number' ? v.toString() : v.trim()))
    .refine((s) => s === '' || /^\d+(\.\d+)?$/.test(s), 'weightKg must be a number')
    .refine((s) => s === '' || (Number(s) >= 1 && Number(s) <= 500), 'weightKg must be 1..500 kg')
    .optional()
    .nullable(),
  categoryName: z.string().trim().max(40).optional().nullable(),
  notes: z.string().max(2000).optional().nullable(),
});
export type ImportRow = z.infer<typeof importRowSchema>;
