import { z } from 'zod';

const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD')
  .refine((s) => !Number.isNaN(Date.parse(s)), 'Invalid date');

const numericString = z
  .union([z.number(), z.string().regex(/^\d+(\.\d+)?$/, 'Must be a number')])
  .transform((v) => (typeof v === 'number' ? v.toString() : v));

export const createRecordSchema = z.object({
  recordDate: dateString,
  heightCm: numericString.optional().nullable(),
  weightKg: numericString.optional().nullable(),
  categoryId: z.coerce.number().int().positive().optional().nullable(),
  metrics: z.record(z.unknown()).optional(),
  notes: z.string().max(2000).optional().nullable(),
});
export type CreateRecordInput = z.infer<typeof createRecordSchema>;

export const updateRecordSchema = createRecordSchema.partial();
export type UpdateRecordInput = z.infer<typeof updateRecordSchema>;

export const listRecordsQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(200).default(20),
  q: z.string().trim().max(100).optional(),
  from: dateString.optional(),
  to: dateString.optional(),
  categoryId: z.coerce.number().int().positive().optional(),
  sort: z.enum(['date_desc', 'date_asc']).default('date_desc'),
});
export type ListRecordsQuery = z.infer<typeof listRecordsQuerySchema>;

export const bulkDeleteSchema = z.object({
  ids: z.array(z.coerce.number().int().positive()).min(1).max(500),
});
export type BulkDeleteInput = z.infer<typeof bulkDeleteSchema>;
