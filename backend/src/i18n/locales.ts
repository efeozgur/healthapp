// Locale data, inlined as TS modules. This avoids runtime file-system
// access (which is awkward under jest + bundled ESM) and JSON import
// attributes (which depend on the tsconfig `module` setting).

export const en = {
  errors: {
    INTERNAL_ERROR: 'An unexpected error occurred',
    NOT_FOUND: '{{resource}} not found',
    UNAUTHORIZED: 'Authentication required',
    FORBIDDEN: 'Forbidden',
    CONFLICT: 'Resource conflict',
    VALIDATION_ERROR: 'Request validation failed',
    RATE_LIMITED: 'Too many requests, please slow down.',
    DUPLICATE_RECORD: 'A record for this date and category already exists',
    INVALID_CATEGORY: 'Category does not belong to user',
    INVALID_PASSWORD: 'Password is incorrect',
    INVALID_JSON: 'Invalid JSON in uploaded file',
    INVALID_ROW: 'Invalid row',
    NO_FILE: 'Multipart "file" field is required',
    FILE_TOO_LARGE: 'File exceeds maximum size',
    IMPORT_FAILED: 'Import failed',
  },
  auth: {
    INVALID_CREDENTIALS: 'Invalid email or password',
    EMAIL_IN_USE: 'Email is already registered',
    INVALID_RESET_TOKEN: 'Invalid or expired reset token',
    RESET_TOKEN_USED: 'This reset link has already been used',
    CURRENT_PASSWORD_WRONG: 'Current password is incorrect',
  },
} as const;

export const tr = {
  errors: {
    INTERNAL_ERROR: 'Beklenmeyen bir hata oluştu',
    NOT_FOUND: '{{resource}} bulunamadı',
    UNAUTHORIZED: 'Kimlik doğrulama gerekli',
    FORBIDDEN: 'Erişim reddedildi',
    CONFLICT: 'Kaynak çakışması',
    VALIDATION_ERROR: 'İstek doğrulaması başarısız',
    RATE_LIMITED: 'Çok fazla istek. Lütfen yavaşlayın.',
    DUPLICATE_RECORD: 'Bu tarih ve kategori için zaten bir kayıt var',
    INVALID_CATEGORY: 'Kategori bu kullanıcıya ait değil',
    INVALID_PASSWORD: 'Parola hatalı',
    INVALID_JSON: 'Yüklenen dosyada geçersiz JSON',
    INVALID_ROW: 'Geçersiz satır',
    NO_FILE: '"file" çok parçalı alanı zorunludur',
    FILE_TOO_LARGE: 'Dosya izin verilen boyutu aşıyor',
    IMPORT_FAILED: 'İçe aktarma başarısız',
  },
  auth: {
    INVALID_CREDENTIALS: 'E-posta veya parola hatalı',
    EMAIL_IN_USE: 'Bu e-posta zaten kayıtlı',
    INVALID_RESET_TOKEN: 'Sıfırlama bağlantısı geçersiz veya süresi dolmuş',
    RESET_TOKEN_USED: 'Bu sıfırlama bağlantısı zaten kullanılmış',
    CURRENT_PASSWORD_WRONG: 'Mevcut parola hatalı',
  },
} as const;
