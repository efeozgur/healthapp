# Health Tracker

A multi-user, public-deployable personal health tracking application. Built on a
5-service production-grade Docker topology (nginx reverse proxy + frontend SPA +
Express/TypeScript API + PostgreSQL + Redis) that demonstrates real-world Docker
patterns. Includes JWT auth with refresh rotation, dashboard & analytics,
CSV/JSON import-export, and TR/EN i18n.

> Turkish version: [README.md](README.md)
>
> Architecture: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
> Deployment: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)

---

## Contents

- [Quick start](#quick-start)
- [Services and ports](#services-and-ports)
- [Environment variables](#environment-variables)
- [Development workflow](#development-workflow)
- [API reference](#api-reference)
- [Security notes](#security-notes)
- [Docker features used](#docker-features-used)
- [Roadmap](#roadmap)

---

## Quick start

Requirements: Docker 24+ and Docker Compose v2.

```bash
git clone <repo>
cd dockerogren

# 1) Create and edit your env file
cp .env.example .env
# Generate a JWT secret:
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
# Paste the value into .env as JWT_ACCESS_SECRET.

# 2) Bring the stack up
docker compose up -d --build

# 3) Once every service reports "healthy":
docker compose ps
curl -s http://localhost:4000/api/healthz
# {"status":"ok","uptime":12.3}

# Open http://localhost:4000/ in a browser → Sign-up screen
```

Create your first user through the UI. On register, default categories (General,
Sport, Sleep, Blood Pressure) are auto-seeded.

---

## Production deployment

### Standard port layout

This project follows a **reverse-proxy-friendly** convention:

- Multiple Docker apps on the same VDS each run on a different host port
  (4000, 4001, 4002, …).
- A reverse proxy (Nginx, Caddy, Traefik, …) forwards subdomains to those
  ports: `app.example.com → 127.0.0.1:4000`,
  `api.example.com → 127.0.0.1:4001`.
- Each app's own `nginx` container listens on its inner port (80); only
  the **host-side port** changes per app.

### Default host port: **4000**

The `nginx` service in `docker-compose.yml`:

```yaml
ports:
  - "${HOST_PORT:-4000}:80"
```

Override the port per app via `.env`:

```dotenv
HOST_PORT=4001   # this app publishes on 4001
```

### Updating a production deployment

To pull the latest changes and rebuild:

```bash
git pull
docker compose up -d --build --force-recreate
```

- `--build` rebuilds the images
- `--force-recreate` re-creates the containers (required for env changes,
  image updates, and host-port changes to take effect)

---

## Services and ports

| Service   | Host port (default) | Inner port | Network           | Notes                                       |
|-----------|---------------------|------------|-------------------|---------------------------------------------|
| nginx     | **4000** (configurable via `HOST_PORT`) | 80 | app_net | Single public entry, TLS-ready |
| frontend  | —         | 80         | app_net           | Built static SPA + internal nginx           |
| backend   | —         | 4000       | app_net + data    | Express API                                 |
| postgres  | —         | 5432       | **data_net** (internal) | No host port exposed                  |
| redis     | —         | 6379       | **data_net** (internal) | Rate-limit + cache, in-memory fallback |

`data_net: { internal: true }` means the DB and Redis cannot reach the internet.
All external traffic comes through nginx.

---

## Environment variables

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `POSTGRES_USER` | ✓ | — | DB user |
| `POSTGRES_PASSWORD` | ✓ | — | **Strong password** |
| `POSTGRES_DB` | ✓ | — | DB name |
| `JWT_ACCESS_SECRET` | ✓ | — | At least 32 bytes, base64url or hex. **Generate, never commit.** |
| `BCRYPT_ROUNDS` | — | 12 | 10–14 recommended. Use 10 on small VMs. |
| `JWT_ACCESS_TTL` | — | `15m` | Access token lifetime |
| `REFRESH_TTL_DAYS` | — | 7 | Refresh token lifetime |
| `CORS_ORIGINS` | — | `http://localhost,http://localhost:5173` | Comma-separated allowlist |
| `COOKIE_SECURE` | — | `true` | `true` in prod. `false` for dev over HTTP. |
| `COOKIE_DOMAIN` | — | `` | Empty = current host. Use `.example.com` for cross-subdomain. |
| `RATE_LIMIT_MAX` | — | 100 | Global limit per 15 min window |
| `RATE_LIMIT_WINDOW_MS` | — | 900000 | 15 minutes |
| `REDIS_URL` | — | optional | If empty, backend uses an in-memory limiter |
| `LOG_LEVEL` | — | `info` | `fatal\|error\|warn\|info\|debug\|trace` |
| `APP_PUBLIC_URL` | — | `http://localhost` | Root URL used in reset e-mails |
| `HOST_PORT` | — | `4000` | Host port nginx publishes on. Use 4001, 4002, … when running multiple apps on the same VDS. |

> `.env` is gitignored. In production, prefer a secret manager or `docker
> compose --env-file`.

---

## Development workflow

Backend and frontend each run locally with their own `npm` scripts.

### Backend (local)

```bash
cd backend
npm install
DATABASE_URL=postgres://localhost:5432/x \
JWT_ACCESS_SECRET=$(node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))") \
npm run dev
# http://localhost:4000/api/healthz
```

### Frontend (local)

```bash
cd frontend
npm install
npm run dev
# http://localhost:5173 (Vite proxy → :4000)
```

### Tests

```bash
# Backend
cd backend && npm test       # 21 Jest tests

# Frontend
cd frontend && npm test      # 15 Vitest tests
```

### Rebuild a single service

```bash
docker compose build backend
docker compose up -d backend
```

---

## API reference

All responses use the `{ data, meta?, error? }` envelope. The `Accept-Language`
header selects the locale of error messages (`tr` or `en`).

### Public

| Method | Path | Notes |
|--------|------|-------|
| GET | `/api/healthz` | Liveness |
| GET | `/api/readyz` | DB connectivity check |

### Auth (rate-limited: 5/15min)

| Method | Path | Body | Notes |
|--------|------|------|-------|
| POST | `/api/auth/register` | `{ email, password, displayName, locale? }` | New account, auto-login |
| POST | `/api/auth/login` | `{ email, password }` | Access token + httpOnly refresh cookie |
| POST | `/api/auth/refresh` | (cookie) | Refresh rotation; old token is revoked |
| POST | `/api/auth/logout` | (cookie) | Revoke refresh token |
| POST | `/api/auth/forgot` | `{ email }` | Reset link (returned in response if SMTP isn't configured) |
| POST | `/api/auth/reset` | `{ token, newPassword }` | Single-use reset |
| GET 🔒 | `/api/auth/me` | — | Current user |
| POST 🔒 | `/api/auth/me/password` | `{ currentPassword, newPassword }` | Change password |

### Records 🔒

| Method | Path | Body / Query |
|--------|------|--------------|
| GET | `/api/records` | `?page=1&pageSize=20&q=&from=&to=&categoryId=&sort=date_desc` |
| GET | `/api/records/:id` | — |
| POST | `/api/records` | `{ recordDate, heightCm?, weightKg?, categoryId?, metrics?, notes? }` |
| PATCH | `/api/records/:id` | Partial update |
| DELETE | `/api/records/:id` | — |
| POST | `/api/records/bulk-delete` | `{ ids: number[] }` |

### Categories 🔒 · Users 🔒 · Analytics 🔒 · Import/Export 🔒

See [docs/ARCHITECTURE.md §API](docs/ARCHITECTURE.md) for full details.

---

## Security notes

- **Access token** is kept in memory only (Zustand). It is never written to
  `localStorage`, limiting the blast radius of XSS.
- **Refresh token** is stored bcrypt(10) hashed in the DB and delivered as an
  `httpOnly; SameSite=Strict` cookie. The `Secure` flag is enabled in prod.
- **Refresh rotation**: every `/auth/refresh` call revokes the old token and
  issues a new one. Reuse of a revoked token invalidates the entire session
  (forced re-login).
- **Rate limit**: 5/15min on auth endpoints, 100/15min globally. Distributed
  when Redis is reachable, in-memory otherwise.
- **Multi-user isolation**: every query is filtered by `user_id`. Cross-user
  read/update/delete returns 404 (no info leak). Enforced by
  `backend/tests/records.test.ts`.
- **Database isolation**: `data_net: internal: true`. DB and Redis cannot reach
  the internet; no host ports are exposed.
- **CORS**: origin allowlist is mandatory; `credentials: true` is granted only
  to allow-listed origins.
- **Helmet**: sensible security headers out of the box.
- **Secret management**: every secret flows through `.env`, never committed.
  Use a secret manager in CI.
- **bcrypt rounds**: 12 in prod, 10 on small VMs is fine.
- **E-mail / reset**: if SMTP isn't configured, `forgot` returns the reset token
  in the response (dev convenience). Always wire SMTP in prod and remove this
  fallback.

---

## Docker features used

This project is also a teaching artifact for Docker:

- **Multi-stage builds**: backend (`node:20-alpine` builder → runner, non-root
  `app` user, tini), frontend (builder → `nginx:1.27-alpine` static),
  nginx (`nginx:alpine`).
- **Two-network segmentation**: `app_net` (frontend + backend + nginx) and
  `data_net` (DB + Redis + backend). Backend bridges the two.
- **Healthchecks** on every service + `depends_on: condition: service_healthy`.
- **Resource limits** (`cpus`, `memory`) on every service.
- **Log rotation**: `json-file` driver, max 10 MB × 3 files.
- **Named volume** `ht-pgdata` for DB persistence.
- **Production hardening**: non-root user, `trust proxy: 1` (correct client IP
  behind nginx), `internal: true` data network.

---

## Roadmap

Out of scope today (backlog):

- Wearable integrations (Apple Health, Google Fit, Garmin)
- Real-time push (WebSocket / SSE)
- Advanced medical modules (medication reminders, prescription OCR, doctor portal)
- Multi-tenant / organizations
- GraphQL or gRPC
- Kubernetes / Helm chart
- PWA offline mode
- AI-generated insights (anomaly detection)

All of these can be added on top of the existing REST API without breaking the
schema.

---

## License

MIT (or your preference).
