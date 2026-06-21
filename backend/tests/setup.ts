// Loads test env defaults BEFORE app modules are imported.
// Anything that requires env (jwt secret, db url, etc.) will see test values.

process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'test-jwt-secret-32-chars-long-xxx';
process.env.REFRESH_TOKEN_PEPPER = process.env.REFRESH_TOKEN_PEPPER || 'test-refresh-pepper';
process.env.CORS_ORIGINS = process.env.CORS_ORIGINS || 'http://localhost';
process.env.RATE_LIMIT_WINDOW_MS = process.env.RATE_LIMIT_WINDOW_MS || '900000';
process.env.RATE_LIMIT_MAX = process.env.RATE_LIMIT_MAX || '10000';
process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://test:test@localhost:5432/test';
process.env.REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';
process.env.LOG_LEVEL = process.env.LOG_LEVEL || 'fatal';
process.env.BCRYPT_ROUNDS = '4'; // tests run with low rounds for speed
process.env.APP_PUBLIC_URL = process.env.APP_PUBLIC_URL || 'http://localhost';
