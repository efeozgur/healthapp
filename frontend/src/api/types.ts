// Shared API types — keep in sync with backend response shapes.

export interface Envelope<T> {
  data: T;
  meta?: Record<string, unknown>;
}

export interface PageMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface Category {
  id: number;
  name: string;
  color: string | null;
  icon: string | null;
  createdAt: string;
}

export interface HealthRecord {
  id: number;
  userId: number;
  recordDate: string; // YYYY-MM-DD
  heightCm: string | null;
  weightKg: string | null;
  bmi: string | null;
  categoryId: number | null;
  metrics: Record<string, unknown>;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export type SortOrder = 'date_desc' | 'date_asc';

export interface ListRecordsParams {
  page?: number;
  pageSize?: number;
  q?: string;
  from?: string;
  to?: string;
  categoryId?: number;
  sort?: SortOrder;
}
