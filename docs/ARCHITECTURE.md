# Architecture

## System overview

```
                 ┌──────────────────────────┐
                 │        Browser           │
                 │   (React SPA, locale     │
                 │   TR/EN, dark mode)      │
                 └────────────┬─────────────┘
                              │ http(s)://
                              ▼
                 ┌──────────────────────────┐
                 │   nginx  (ht-nginx)      │
                 │  reverse proxy           │
                 │  TLS, rate limiting,     │
                 │  security headers        │
                 └───┬───────────────┬──────┘
            app_net   │               │
        ┌─────────────┘               └────────────────┐
        ▼                                              ▼
 ┌──────────────┐                                ┌──────────────┐
 │  frontend    │                                │  backend     │
 │ (nginx+html) │                                │  Express+TS  │
 │  React SPA   │                                │  JWT, i18n   │
 └──────────────┘                                └──┬───────────┘
                                                     │       data_net (internal)
                                                     │
                                          ┌──────────┴──────────┐
                                          ▼                     ▼
                                   ┌──────────────┐     ┌──────────────┐
                                   │  db (pg16)   │     │ redis 7      │
                                   │  records,    │     │ cache,       │
                                   │  users, ...  │     │ rate-limit   │
                                   └──────────────┘     └──────────────┘
```

## Key design choices

- **Single entry point.** Only nginx exposes host ports. The browser never talks
  to the backend or frontend containers directly. TLS, security headers and
  rate-limiting live in one place.
- **Network segmentation.** `data_net: internal: true` blocks DB and Redis from
  the internet — defense-in-depth that's almost free.
- **Multi-stage Dockerfiles.** Backend (`node:20-alpine` builder → runner, tini,
  non-root `app` user) and frontend (builder → `nginx:1.27-alpine` static) only
  carry the compiled output + production deps in the final image.
- **Stateless backend.** All session state is JWT (access token in memory) or
  refresh-token-cookie + DB row. The backend can be horizontally scaled (Redis
  already shares rate-limit state across replicas).
- **Migrations are first-class.** The migration runner
  (`backend/src/db/migrate.ts`) reads ordered `.sql` files in
  `backend/src/db/migrations/` and records applied versions in
  `schema_migrations`. No ORM.
- **i18n at every layer.** Frontend uses `react-i18next`. Backend error
  envelopes carry a stable `code` (e.g. `auth.INVALID_CREDENTIALS`) that the
  `errorHandler` translates into `tr` or `en` based on `Accept-Language`.

---

## Backend layout

```
backend/src/
├── server.ts                       # boot, migrate, listen, graceful shutdown
├── app.ts                          # express app + middleware chain
├── config/
│   ├── env.ts                      # zod-validated env, fails fast on boot
│   └── logger.ts                   # pino
├── db/
│   ├── pool.ts                     # pg.Pool wrapper + pingDatabase()
│   ├── migrate.ts                  # .sql migration runner
│   └── migrations/
│       ├── 000_extensions.sql      # citext, pgcrypto
│       ├── 001_init.sql            # users, refresh_tokens, password_resets
│       ├── 002_records.sql         # categories, records (BMI GENERATED), legacy backfill
│       └── 003_indexes.sql         # partial indexes, hot-path lookups
├── middleware/
│   ├── requestId.ts                # UUID per request, propagated to logs and errors
│   ├── locale.ts                   # Accept-Language → req.locale ('en'|'tr')
│   ├── errorHandler.ts             # i18n key → translated message, AppError class
│   ├── auth.ts                     # requireAuth → attaches req.user
│   ├── validate.ts                 # zod schema runner (body/query/params)
│   └── rateLimit.ts                # global limiter (env-driven)
├── i18n/
│   ├── index.ts                    # i18next init, t(key,vars)
│   └── locales.ts                  # inline en/tr dictionaries (TS modules)
├── modules/
│   ├── auth/        # register, login, refresh rotation, forgot/reset, me, password
│   ├── records/     # CRUD + bulk-delete + search/filter/pagination
│   ├── categories/  # CRUD + default seeding
│   ├── users/       # PATCH me, DELETE me (soft-delete)
│   ├── analytics/   # summary, trends, distribution (Redis-cached 60s)
│   └── importExport/# streaming export, transactional import (merge/replace)
└── utils/
    ├── asyncHandler.ts             # async route wrapper
    ├── cache.ts                    # Redis wrapper with in-memory fallback
    ├── pagination.ts
    └── date.ts
```

### Middleware chain (order matters)

1. `requestId` — every log/error carries the request id
2. `localeMiddleware` — parses `Accept-Language` → `req.locale`
3. `pino-http` — structured access logs
4. `helmet` — security headers
5. `cors` — origin allowlist, `credentials: true` for allowed origins
6. `compression` — gzip
7. `express.json({ limit: '1mb' })` + `cookieParser`
8. `rateLimit('/api', global)` — 100/15min
9. `/api/auth/*` `authLimiter` — 5/15min
10. `requireAuth` on protected routes
11. `validate(schema)` — zod
12. handler → `errorHandler` (last)

---

## Auth flow

```
                ┌─────────────────────────────────────────────────────┐
                │                  Browser (SPA)                     │
                │  - accessToken in memory (Zustand)                 │
                │  - refresh cookie (httpOnly, SameSite=Strict)      │
                └──────────────┬──────────────────────────────────────┘
                               │
   POST /api/auth/login ───────┤
   ◀── 200 { accessToken }     │
   ◀── Set-Cookie: rt=…        │
                               │
   GET  /api/records ──────────┤
        Authorization: Bearer  │
                               │
   401 (token expired) ────────┤
   POST /api/auth/refresh ─────┤ (axios interceptor, single-flight)
        cookie attached        │
   ◀── 200 { accessToken }     │
                               │
   GET  /api/records (retry) ──┤
        Authorization: Bearer  │ (new token)
                               │
   refresh reuse / 401 ────────┤
        clear() + redirect     │
        to /login               │
```

- **Access token**: JWT HS256, 15 min TTL, claims `sub` (user id) +
  `iat`. Verified in middleware, never persisted to disk.
- **Refresh token**: 256-bit opaque random, 7-day TTL, **stored bcrypt(10)
  hashed** in `refresh_tokens.token_hash`. Delivered as
  `httpOnly; SameSite=Strict; Path=/api/auth; Max-Age=…`.
- **Rotation**: every `/auth/refresh` issues a new token + revokes the old one
  (sets `revoked_at` + `replaced_by_id`). Reuse of a revoked token revokes
  **all** sessions for that user (defends against stolen refresh tokens).
- **Password reset**: single-use bcrypt-hashed token, 30 min TTL, single-use
  (sets `used_at`). Without SMTP configured, the link is returned in the
  response body for dev.

---

## Database schema

All ids are `BIGSERIAL`. All timestamps are `TIMESTAMPTZ DEFAULT now()`.

```
users
  id, email CITEXT UNIQUE, password_hash, display_name,
  locale CHECK ('tr'|'en'), theme CHECK ('light'|'dark'|'system'),
  units CHECK ('metric'|'imperial'),
  created_at, updated_at, deleted_at
  -- partial index users_active_idx WHERE deleted_at IS NULL

refresh_tokens
  id, user_id FK, token_hash (bcrypt 10), user_agent, ip INET,
  created_at, expires_at, revoked_at, replaced_by_id FK
  -- lookup by token_hash; user-scoped partial index WHERE revoked_at IS NULL

password_resets
  id, user_id FK, token_hash, expires_at, used_at, created_at

categories
  id, user_id FK, name, color, icon, created_at
  UNIQUE (user_id, name)

records
  id, user_id FK, record_date DATE,
  height_cm NUMERIC(5,1) CHECK (30..260),
  weight_kg NUMERIC(5,2) CHECK (1..500),
  bmi NUMERIC(4,1) GENERATED ALWAYS AS
       (CASE WHEN height_cm IS NULL OR weight_kg IS NULL THEN NULL
             ELSE ROUND(weight_kg / POWER(height_cm/100, 2), 1) END) STORED,
  category_id FK SET NULL,
  metrics JSONB DEFAULT '{}',
  notes TEXT,
  created_at, updated_at,
  UNIQUE (user_id, record_date, category_id)
  -- composite index on (user_id, record_date DESC, id DESC)

schema_migrations
  version PK, applied_at
```

`height_cm`/`weight_kg` come in as strings from the form (so trailing zeros are
preserved for BMI display) and are validated by zod before insert.

---

## Frontend layout

```
frontend/src/
├── main.tsx                       # bootstrap + QueryClientProvider
├── App.tsx                        # routes + providers
├── router.tsx                     # route table (lazy for Dashboard)
├── i18n/
│   └── index.ts                   # react-i18next setup
├── auth/
│   ├── AuthProvider.tsx           # /auth/me on mount, exposes user
│   └── ProtectedRoute.tsx
├── api/
│   ├── client.ts                  # axios + 401 → refresh → retry interceptor
│   ├── auth.ts users.ts records.ts categories.ts analytics.ts importExport.ts
│   ├── types.ts                   # Envelope<T> + helpers
│   └── queryClient.ts             # TanStack Query client
├── stores/
│   └── authStore.ts               # Zustand: accessToken + user
├── hooks/
│   └── useTheme.ts                # light | dark | system, persists to DB + localStorage
├── schemas/                       # zod schemas (shared with backend)
├── components/
│   ├── layout/AppLayout.tsx       # sidebar + topbar + theme/locale toggles
│   ├── ui/                        # Button, Input, Card, Skeleton, Spinner
│   ├── records/                   # RecordsTable, RecordForm, FiltersBar
│   ├── charts/                    # TrendChart, BmiGauge, CategoryDonut, KpiCard
│   └── feedback/                  # ErrorBoundary, EmptyState
├── pages/
│   ├── Login/ Register/ ForgotPassword/ ResetPassword
│   ├── Dashboard.tsx              # KPIs + trend + BMI gauge + distribution
│   ├── RecordsList.tsx            # TanStack Table + filters + pagination + bulk delete
│   ├── RecordEdit.tsx             # RHF + live BMI preview
│   ├── ImportExport.tsx           # drag-drop wizard
│   ├── Profile.tsx                # displayName, locale, theme, units, password change
│   └── NotFound.tsx
└── test/                          # Vitest specs (schemas, axios interceptor)
```

### State split

- **Server state** → TanStack Query 5 (records, categories, analytics,
  import/export). Cache invalidation on mutations.
- **Auth state** → Zustand (accessToken in memory, user profile). Cleared on
  refresh failure / logout.
- **UI state** (theme, locale) → localStorage as primary, DB-backed via
  `PATCH /users/me` for cross-device persistence.
- **Form state** → React Hook Form + zod resolver (shared schemas).

### 401 → refresh interceptor

```
apiClient.interceptors.response.use(
  success => success,
  async error => {
    if (error.response.status !== 401 || original._retry || url.includes('/auth/')) {
      return Promise.reject(error);
    }
    original._retry = true;
    refreshPromise ??= tryRefresh();   // single-flight
    const newToken = await refreshPromise;
    if (newToken) {
      original.headers.set('Authorization', `Bearer ${newToken}`);
      return apiClient.request(original);
    }
    // refresh failed → logout + redirect to /login?next=…
    window.location.assign(`/login?next=${encodeURIComponent(path)}`);
  }
);
```

---

## API reference (full)

All responses are envelopes: `{ data, meta?, error? }`. Error envelopes:
`{ error: { code, message, details?, requestId } }`.

### Public

| Method | Path | Notes |
|--------|------|-------|
| GET | `/api/healthz` | Liveness; no deps |
| GET | `/api/readyz` | DB connectivity; 503 if down |

### Auth (`/api/auth`, rate-limited 5/15min except `/refresh`)

| Method | Path | Body | Returns |
|--------|------|------|---------|
| POST | `/register` | `{ email, password, displayName, locale? }` | 200 `{ accessToken, user }` + refresh cookie |
| POST | `/login` | `{ email, password }` | 200 `{ accessToken, user }` + refresh cookie |
| POST | `/refresh` | (cookie) | 200 `{ accessToken, user }` (rotated) |
| POST | `/logout` | (cookie) | 204 |
| POST | `/forgot` | `{ email }` | 200 `{ resetToken? }` (only if SMTP not configured) |
| POST | `/reset` | `{ token, newPassword }` | 204 |
| GET 🔒 | `/me` | — | 200 `{ data: user }` |
| POST 🔒 | `/me/password` | `{ currentPassword, newPassword }` | 204 |

### Users (`/api/users`, 🔒)

| Method | Path | Body |
|--------|------|------|
| PATCH | `/me` | `Partial<{ displayName, locale, theme, units }>` |
| DELETE | `/me` | `{ password }` (soft-delete + revoke all refresh tokens) |

### Categories (`/api/categories`, 🔒)

| Method | Path | Body |
|--------|------|------|
| GET | `/` | `?page&pageSize&q` |
| GET | `/:id` | — |
| POST | `/` | `{ name, color?, icon? }` |
| DELETE | `/:id` | — (records are detached, not deleted) |

### Records (`/api/records`, 🔒)

| Method | Path | Body / Query |
|--------|------|--------------|
| GET | `/` | `?page&pageSize&q&from&to&categoryId&sort` |
| GET | `/:id` | — |
| POST | `/` | `{ recordDate, heightCm?, weightKg?, categoryId?, metrics?, notes? }` |
| PATCH | `/:id` | Partial of POST body |
| DELETE | `/:id` | — |
| POST | `/bulk-delete` | `{ ids: number[] }` |

### Analytics (`/api/analytics`, 🔒, Redis 60s cache)

| Method | Path | Query |
|--------|------|-------|
| GET | `/summary` | `?days=30` → latest/avg/change for weight, height, BMI |
| GET | `/trends` | `?days=30&metric=weight` → time series `date_trunc('day', record_date)` |
| GET | `/distribution` | `?days=90` → records per category + BMI buckets |

### Import/Export (`/api`, 🔒)

| Method | Path | Query / Body |
|--------|------|--------------|
| GET | `/export` | `?format=csv\|json&from&to` → streamed download |
| POST | `/import` | `?mode=merge\|replace`, multipart `file` (≤5 MB) |

Import result: `{ data: { valid, imported, errors: [{line, code, message}], mode } }`.

---

## Caching

`backend/src/utils/cache.ts` wraps Redis with an in-memory fallback (Map with
60s TTL). Used for analytics endpoints only. When Redis is unreachable or
`REDIS_URL` is empty, every `cacheGet` returns `null` and the controller
falls through to a fresh DB query — degrades gracefully.

---

## Observability

- Structured JSON logs (pino) on stdout. Each request gets a UUID in
  `requestId`, included in every log line and in error envelopes.
- `/api/healthz` (no deps) and `/api/readyz` (DB check) for liveness/readiness.
- Per-service Docker healthchecks + `depends_on: condition: service_healthy`
  so nginx only joins after both backend and frontend are healthy.
- Log rotation: `json-file` driver, 10 MB × 3 files per service.
