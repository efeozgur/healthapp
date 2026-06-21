import i18next from 'i18next';
import { en, tr } from './locales.js';

let initialized = false;

/**
 * Lazy init so we don't pull in translations at module load time
 * (helps test isolation; allows locale swap without import cycles).
 */
export function ensureI18n(locale?: string): void {
  if (!initialized) {
    i18next.init({
      resources: {
        en: { translation: en as unknown as Record<string, unknown> },
        tr: { translation: tr as unknown as Record<string, unknown> },
      },
      lng: locale ?? 'en',
      fallbackLng: 'en',
      supportedLngs: ['en', 'tr'],
      interpolation: { escapeValue: false },
      returnNull: false,
    });
    initialized = true;
    return;
  }
  if (locale) i18next.changeLanguage(locale);
}

export function t(key: string, vars?: Record<string, unknown>): string {
  ensureI18n();
  return i18next.t(key, vars);
}

export function getLocale(): string {
  return i18next.language ?? 'en';
}

/**
 * Try to infer the user's preferred locale from the Accept-Language header.
 * Falls back to 'en'.
 */
export function negotiateLocale(acceptLanguage?: string): 'en' | 'tr' {
  if (!acceptLanguage) return 'en';
  const lc = acceptLanguage.toLowerCase();
  if (lc.includes('tr')) return 'tr';
  return 'en';
}
