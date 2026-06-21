# Deployment

This guide covers going from `docker compose up` to a public, TLS-terminated,
backup-able production deployment.

---

## 1. Pre-flight checklist

- [ ] Linux VPS with Docker 24+ and Docker Compose v2 (`docker compose version`)
- [ ] Domain name pointed at the server's public IP (A/AAAA record)
- [ ] Firewall: open **80** (Let's Encrypt HTTP-01) and **443** only
- [ ] Outbound HTTPS for image pulls + ACME renewal
- [ ] SSH key-only access; `PermitRootLogin no`

---

## 2. Clone and configure

```bash
git clone <repo> /opt/health-tracker
cd /opt/health-tracker

cp .env.example .env
chmod 600 .env
$EDITOR .env
```

Generate strong secrets:

```bash
# JWT signing key (48 random bytes, base64url)
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"

# DB password (32 bytes, hex)
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

# Optional: cookie domain (cross-subdomain sharing)
# COOKIE_DOMAIN=.example.com
```

Critical `.env` values:

```dotenv
NODE_ENV=production
JWT_ACCESS_SECRET=<paste generated secret>
POSTGRES_USER=health
POSTGRES_PASSWORD=<paste generated db password>
POSTGRES_DB=healthdb
COOKIE_SECURE=true                # ALWAYS true behind TLS
CORS_ORIGINS=https://app.example.com
APP_PUBLIC_URL=https://app.example.com
LOG_LEVEL=info
```

> Never edit `.env` on a public branch. `.env` is in `.gitignore`.

---

## 3. Boot the stack

```bash
docker compose up -d --build
docker compose ps                 # all 5 should report "healthy" within ~30s
docker compose logs --tail=200 backend   # any boot-time errors?
curl -fsS http://localhost/api/healthz
```

If you see `Invalid environment variables`, your `.env` is missing a required
key — check the error envelope for the field name.

---

## 4. TLS (Let's Encrypt)

The repo ships with a **commented** TLS stanza in `nginx/conf.d/default.conf`.
Bring it live in three steps:

### 4.1 Mount the certs

Use any ACME client. The simplest path is `certbot` on the host, then bind-mount
the live directory into nginx.

`docker-compose.yml` (add to the `nginx` service volumes):

```yaml
volumes:
  - /etc/letsencrypt:/etc/letsencrypt:ro
```

### 4.2 Enable the HTTPS server block

Edit `nginx/conf.d/default.conf` and uncomment the `listen 443 ssl http2;`
server block. Set the actual paths:

```nginx
listen 443 ssl http2;
ssl_certificate     /etc/letsencrypt/live/app.example.com/fullchain.pem;
ssl_certificate_key /etc/letsencrypt/live/app.example.com/privkey.pem;
ssl_protocols TLSv1.2 TLSv1.3;
ssl_prefer_server_ciphers off;
add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
```

Also redirect 80 → 443 with a dedicated server block:

```nginx
server {
  listen 80;
  server_name app.example.com;
  return 301 https://$host$request_uri;
}
```

### 4.3 Auto-renewal

```bash
# /etc/cron.d/certbot-renew already runs twice daily; certbot reloads nginx for you.
# Verify:
certbot renew --dry-run
```

---

## 5. Backups

### 5.1 Postgres logical backup

Run via cron on the host or a sidecar:

```bash
docker exec ht-db pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" \
  | gzip > /backups/health-$(date -u +%Y%m%dT%H%M%SZ).sql.gz

# keep 30 daily + 12 weekly
find /backups -name 'health-*.sql.gz' -mtime +30 -delete
```

### 5.2 Restore

```bash
gunzip -c /backups/health-20260615T020000Z.sql.gz \
  | docker exec -i ht-db psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"
```

### 5.3 Volume snapshot (alternative)

Stop the stack, snapshot the `ht-pgdata` named volume with your tooling of
choice (e.g. `restic`, `borgbackup`, `zfs snapshot`), restart.

---

## 6. Secret rotation

| Secret | How to rotate | Downtime |
|--------|---------------|----------|
| `POSTGRES_PASSWORD` | Update `.env`, `docker compose up -d`, then `ALTER USER … WITH PASSWORD …` inside `ht-db`. | Brief (~minutes) |
| `JWT_ACCESS_SECRET` | Update `.env`, `docker compose up -d backend`. **All users get logged out** (refresh tokens survive because they're hashed with a separate pepper). | None if you keep the pepper stable |
| `REFRESH_TOKEN_PEPPER` (if used) | Update, redeploy. **All sessions are invalidated** (existing hashes become unverifiable). | Users re-login |

Bcrypt for passwords makes password rotation cheap; refresh tokens are
short-lived (7d) so worst-case blast radius is bounded.

---

## 7. Scaling

The backend is stateless. To run multiple replicas:

1. Move `redis` to a persistent location or a managed Redis.
2. Edit `docker-compose.yml`:
   ```yaml
   backend:
     deploy:
       replicas: 3
   ```
3. nginx's `upstream backend_api` already uses `server backend:4000` with
   `keepalive 16` — Docker's DNS-based service discovery will load-balance
   across replicas automatically. For sticky sessions, add `ip_hash;`.

The frontend is fully static — no state, just files. Scale by replicating the
container or moving the artifacts to a CDN.

---

## 8. Production hardening

- **Run as non-root.** All Dockerfiles already do.
- **Read-only root filesystem.** Add `read_only: true` to the backend and
  nginx services in compose and `tmpfs: [/tmp]`.
- **Drop capabilities.** Add `cap_drop: [ALL]` and `cap_add: [NET_BIND_SERVICE]`
  only where strictly needed.
- **Security headers.** Already covered by Helmet (backend) and nginx's
  `add_header` lines.
- **Rate limits.** Adjust `RATE_LIMIT_MAX` per your traffic profile; auth
  limiter stays strict (5/15min).
- **CSP.** Add `Content-Security-Policy` to nginx for the frontend response;
  start with `default-src 'self'; img-src 'self' data:; …` and tighten.
- **Monitoring.** Plug into your stack of choice (Prometheus, Datadog, Loki).
  Structured logs are JSON — most tools ingest them without extra config.

---

## 9. Disaster recovery

| Scenario | Recovery |
|----------|----------|
| One container unhealthy | `docker compose restart <service>` |
| Backend won't boot | `docker compose logs backend --tail=200` → most often bad `.env` or DB down |
| DB corruption | Restore from `pg_dump` (see §5) |
| Lost host | Provision new VPS, re-run §2-§4, restore latest backup (§5) |
| Compromised JWT secret | Rotate (§6), force-logout users via `UPDATE users SET … = now()` (forces refresh-token verification mismatch), monitor logs |

---

## 10. Maintenance windows

```bash
# Pull + rebuild + rolling restart (no downtime if you have replicas)
docker compose pull
docker compose build --pull
docker compose up -d

# Tail logs across services
docker compose logs -f --tail=50 backend frontend nginx

# One-off shell in a container
docker compose exec backend sh
```

For schema migrations, add a new `00N_*.sql` to `backend/src/db/migrations/`.
The container applies them on boot. Test on a staging instance first.

---

## 11. Quick troubleshooting

| Symptom | Likely cause | Fix |
|---------|--------------|-----|
| 502 from nginx | Backend down or unready | `docker compose ps backend`, then `logs` |
| `Invalid env` on backend boot | Missing or short `JWT_ACCESS_SECRET` | Generate a 48-byte base64url |
| Refresh loop in browser | CORS mismatch / cookie not set | Check `CORS_ORIGINS` matches frontend origin; `COOKIE_SECURE=true` requires HTTPS |
| DB `permission denied` | Wrong `POSTGRES_PASSWORD` | Update `.env` and `docker compose up -d` |
| `EADDRINUSE` on boot | Port 80 already taken | Stop the conflicting service or change `ports:` |
| Healthcheck false-negative on frontend | WSL2 layer cache issue | `docker compose build --no-cache frontend` |
