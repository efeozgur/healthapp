import { describe, it, expect } from 'vitest';
import {
  recordFormSchema,
  categoryFormSchema,
  profileFormSchema,
  passwordFormSchema,
} from '@/schemas';

describe('recordFormSchema', () => {
  it('accepts a valid record', () => {
    const res = recordFormSchema.safeParse({
      recordDate: '2026-05-15',
      weightKg: '72.5',
      heightCm: '180',
      notes: 'feeling good',
    });
    expect(res.success).toBe(true);
  });

  it('rejects an invalid date format', () => {
    const res = recordFormSchema.safeParse({ recordDate: '15/05/2026' });
    expect(res.success).toBe(false);
  });

  it('rejects non-numeric weight', () => {
    const res = recordFormSchema.safeParse({ recordDate: '2026-05-15', weightKg: 'heavy' });
    expect(res.success).toBe(false);
  });

  it('coerces categoryId to number', () => {
    const res = recordFormSchema.safeParse({ recordDate: '2026-05-15', categoryId: '3' });
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.categoryId).toBe(3);
    }
  });
});

describe('categoryFormSchema', () => {
  it('accepts a valid category', () => {
    const res = categoryFormSchema.safeParse({ name: '  Sport  ', color: '#ff0000', icon: 'dumbbell' });
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.name).toBe('Sport'); // trimmed
    }
  });

  it('rejects empty name', () => {
    const res = categoryFormSchema.safeParse({ name: '' });
    expect(res.success).toBe(false);
  });

  it('rejects invalid hex color', () => {
    const res = categoryFormSchema.safeParse({ name: 'X', color: 'red' });
    expect(res.success).toBe(false);
  });
});

describe('profileFormSchema', () => {
  it('rejects unknown fields (strict)', () => {
    const res = profileFormSchema.safeParse({
      displayName: 'Alice',
      locale: 'en',
      theme: 'light',
      units: 'metric',
      extraField: 'should fail',
    });
    expect(res.success).toBe(false);
  });

  it('rejects invalid theme enum', () => {
    const res = profileFormSchema.safeParse({
      displayName: 'Alice',
      locale: 'en',
      theme: 'neon',
      units: 'metric',
    });
    expect(res.success).toBe(false);
  });
});

describe('passwordFormSchema', () => {
  const valid = {
    currentPassword: 'OldP@ss123',
    newPassword: 'NewSecret1!',
    confirmPassword: 'NewSecret1!',
  };

  it('accepts a valid change', () => {
    const res = passwordFormSchema.safeParse(valid);
    expect(res.success).toBe(true);
  });

  it('rejects short new password', () => {
    const res = passwordFormSchema.safeParse({ ...valid, newPassword: 'short', confirmPassword: 'short' });
    expect(res.success).toBe(false);
  });

  it('rejects passwords without a digit', () => {
    const res = passwordFormSchema.safeParse({ ...valid, newPassword: 'NoDigitsHere', confirmPassword: 'NoDigitsHere' });
    expect(res.success).toBe(false);
  });

  it('rejects mismatched confirmation', () => {
    const res = passwordFormSchema.safeParse({ ...valid, confirmPassword: 'Different1!' });
    expect(res.success).toBe(false);
    if (!res.success) {
      const path = res.error.issues[0]?.path[0];
      expect(path).toBe('confirmPassword');
    }
  });
});
