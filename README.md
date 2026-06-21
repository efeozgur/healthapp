# Health Tracker

Çok kullanıcılı, public-deploy edilebilir kişisel sağlık takip uygulaması. Docker
kavramlarını örnekleyen 5-servisli production-grade topoloji (nginx reverse
proxy + frontend SPA + Express/TypeScript API + PostgreSQL + Redis) üzerine
kurulu, JWT tabanlı auth, dashboard/analitik, CSV/JSON içe-dışa aktarma ve
TR/EN i18n içerir.

> English version: [README.en.md](README.en.md)
>
> Mimari detay: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
> Deploy rehberi: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)

---

## İçindekiler

- [Hızlı başlangıç](#hızlı-başlangıç)
- [Servisler ve portlar](#servisler-ve-portlar)
- [Ortam değişkenleri](#ortam-değişkenleri)
- [Geliştirme workflow'u](#geliştirme-workflowu)
- [API referansı](#api-referansı)
- [Güvenlik notları](#güvenlik-notları)
- [Yapılan Docker özellikleri](#yapılan-docker-özellikleri)
- [Roadmap](#roadmap)

---

## Hızlı başlangıç

Gereksinimler: Docker 24+ ve Docker Compose v2.

```bash
git clone <repo>
cd dockerogren

# 1) Ortam dosyasını oluştur ve düzenle
cp .env.example .env
# JWT_ACCESS_SECRET üret:
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
# Ürettiğin değeri .env içine yapıştır.

# 2) Stack'i ayağa kaldır
docker compose up -d --build

# 3) Tüm servisler "healthy" olunca:
docker compose ps
curl -s http://localhost:4000/api/healthz
# {"status":"ok","uptime":12.3}

# Tarayıcıdan http://localhost:4000/ → Kayıt ekranı
```

İlk kullanıcıyı UI'dan `Sign up` ile oluştur. Kayıt sırasında varsayılan
kategoriler (General, Sport, Sleep, Blood Pressure) otomatik seed'lenir.

---

## Production deployment

### Standart port yapısı

Bu proje **ters proxy mimarisine** uygundur:

- Sunucuda birden fazla Docker uygulaması farklı portlarda çalışır
  (4000, 4001, 4002, …).
- Reverse proxy (Nginx, Caddy, Traefik vb.) subdomain'leri ilgili
  portlara yönlendirir: `app.example.com → 127.0.0.1:4000`,
  `api.example.com → 127.0.0.1:4001`.
- Her uygulamanın kendi `nginx` container'ı kendi iç portunu (80)
  dinler; sadece **host portu** değişir.

### Varsayılan host portu: **4000**

`docker-compose.yml` nginx servisi:

```yaml
ports:
  - "${HOST_PORT:-4000}:80"
```

`.env` içinde farklı bir port belirleyebilirsin:

```dotenv
HOST_PORT=4001   # bu uygulama 4001'den yayınlanır
```

### Production güncelleme

Mevcut bir deployment'ı güncellemek için:

```bash
git pull
docker compose up -d --build --force-recreate
```

- `--build` imajları yeniden oluşturur
- `--force-recreate` container'ları yeniden yaratır (env değişiklikleri,
  imaj güncellemeleri ve host port değişiklikleri için gerekli)

---

## Servisler ve portlar

| Servis    | Host port (varsayılan) | İç port  | Ağ            | Notlar                                       |
|-----------|------------------------|----------|---------------|----------------------------------------------|
| nginx     | **4000** (`HOST_PORT` ile değişir) | 80       | app_net       | Tek public giriş noktası, TLS-ready          |
| frontend  | —         | 80       | app_net       | Built static SPA + internal nginx            |
| backend   | —         | 4000     | app_net+data  | Express API                                  |
| postgres  | —         | 5432     | **data_net** (internal) | Hiçbir host port'a açılmaz          |
| redis     | —         | 6379     | **data_net** (internal) | Rate-limit + cache, in-memory fallback var |

`data_net: { internal: true }` → DB ve Redis internete çıkamaz. Tek dış bağlantı
nginx üzerinden gelir.

---

## Ortam değişkenleri

| Değişken | Zorunlu | Varsayılan | Açıklama |
|----------|---------|-----------|----------|
| `POSTGRES_USER` | ✓ | — | DB kullanıcı adı |
| `POSTGRES_PASSWORD` | ✓ | — | **Güçlü parola** |
| `POSTGRES_DB` | ✓ | — | DB adı |
| `JWT_ACCESS_SECRET` | ✓ | — | En az 32 byte, base64url veya hex. **Üret, commit etme.** |
| `BCRYPT_ROUNDS` | — | 12 | 10-14 arası önerilir. Küçük VM'lerde 10. |
| `JWT_ACCESS_TTL` | — | `15m` | Access token ömrü |
| `REFRESH_TTL_DAYS` | — | 7 | Refresh token ömrü |
| `CORS_ORIGINS` | — | `http://localhost,http://localhost:5173` | Virgülle ayrılmış origin listesi |
| `COOKIE_SECURE` | — | `true` | Prod'da `true`. Dev/HTTP'de `false`. |
| `COOKIE_DOMAIN` | — | `` | Boş = current host. Cross-subdomain için `.example.com`. |
| `RATE_LIMIT_MAX` | — | 100 | 15 dk pencerede global istek limiti |
| `RATE_LIMIT_WINDOW_MS` | — | 900000 | 15 dakika |
| `REDIS_URL` | — | opsiyonel | Boşsa backend in-memory limiter kullanır |
| `LOG_LEVEL` | — | `info` | `fatal\|error\|warn\|info\|debug\|trace` |
| `APP_PUBLIC_URL` | — | `http://localhost` | Reset e-postalarındaki link kökü |
| `HOST_PORT` | — | `4000` | Nginx'in host'a açtığı port. Aynı VDS'de birden fazla uygulama için 4001, 4002, … |

> `.env` repoya commit edilmez (`.gitignore`'da). Üretimde secret manager veya
> `docker compose --env-file` kullan.

---

## Geliştirme workflow'u

Backend ve frontend ayrı `npm` script'leri ile lokalde de çalışır.

### Backend (lokal)

```bash
cd backend
npm install
DATABASE_URL=postgres://localhost:5432/x \
JWT_ACCESS_SECRET=$(node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))") \
npm run dev
# http://localhost:4000/api/healthz
```

### Frontend (lokal)

```bash
cd frontend
npm install
npm run dev
# http://localhost:5173 (Vite proxy → :4000)
```

### Testler

```bash
# Backend
cd backend && npm test       # 21 Jest testi

# Frontend
cd frontend && npm test      # 15 Vitest testi
```

### Tek servis rebuild

```bash
docker compose build backend
docker compose up -d backend
```

---

## API referansı

Tüm yanıtlar `{ data, meta?, error? }` envelope'ında. `Accept-Language` header'ı
ile hata mesajları `tr` veya `en` döner.

### Public

| Method | Path | Notlar |
|--------|------|--------|
| GET | `/api/healthz` | Liveness |
| GET | `/api/readyz` | DB bağlantı kontrolü |

### Auth (rate-limited: 5/15dk)

| Method | Path | Body | Açıklama |
|--------|------|------|----------|
| POST | `/api/auth/register` | `{ email, password, displayName, locale? }` | Yeni hesap, otomatik login |
| POST | `/api/auth/login` | `{ email, password }` | Access token + httpOnly refresh cookie |
| POST | `/api/auth/refresh` | (cookie) | Refresh rotation; eski token revoke |
| POST | `/api/auth/logout` | (cookie) | Refresh token revoke |
| POST | `/api/auth/forgot` | `{ email }` | Reset linki (eğer SMTP yoksa response'da döner) |
| POST | `/api/auth/reset` | `{ token, newPassword }` | Single-use reset |
| GET 🔒 | `/api/auth/me` | — | Mevcut kullanıcı |
| POST 🔒 | `/api/auth/me/password` | `{ currentPassword, newPassword }` | Parola değiştir |

### Records 🔒

| Method | Path | Body / Query |
|--------|------|--------------|
| GET | `/api/records` | `?page=1&pageSize=20&q=&from=&to=&categoryId=&sort=date_desc` |
| GET | `/api/records/:id` | — |
| POST | `/api/records` | `{ recordDate, heightCm?, weightKg?, categoryId?, metrics?, notes? }` |
| PATCH | `/api/records/:id` | Kısmi güncelleme |
| DELETE | `/api/records/:id` | — |
| POST | `/api/records/bulk-delete` | `{ ids: number[] }` |

### Categories 🔒 · Users 🔒 · Analytics 🔒 · Import/Export 🔒

Detay: [docs/ARCHITECTURE.md §API](docs/ARCHITECTURE.md).

---

## Güvenlik notları

- **Access token** yalnız memory'de (Zustand). `localStorage`'a yazılmaz → XSS
  etkisi sınırlı.
- **Refresh token** DB'de bcrypt(10) ile hash'li, `httpOnly; SameSite=Strict`
  cookie. `Secure` flag prod'da açık.
- **Refresh rotation**: her `/auth/refresh` eski token'ı revoke eder ve yenisini
  üretir. Reuse tüm session'ı öldürür (yeniden login gerekir).
- **Rate limit**: auth endpoint'leri 5/15dk, global 100/15dk. Redis varsa
  dağıtık, yoksa in-memory.
- **Multi-user isolation**: tüm sorgular `user_id` filtresi. Cross-user
  read/update/delete 404 döner (bilgi sızdırmaz). `backend/tests/records.test.ts`
  ile doğrulanır.
- **Veritabanı izolasyonu**: `data_net: internal: true`. DB ve Redis internete
  çıkamaz, dışarıdan port açılmaz.
- **CORS**: origin allowlist zorunlu, `credentials: true` sadece allowlist
  origin'leri için.
- **Helmet**: güvenlik header'ları varsayılan policy ile.
- **Gizli anahtar yönetimi**: tüm secret'lar `.env` üzerinden, repoya
  commit edilmez. CI'da secret manager kullan.
- **bcrypt rounds**: prod için 12, küçük VM'ler için 10 yeterli.
- **E-posta / reset**: SMTP yapılandırılmamışsa `forgot` reset token'ını
  response'da döner (dev convenience). Prod'da mutlaka SMTP ekle ve bu fallback'i
  kaldır.

---

## Yapılan Docker özellikleri

Bu proje Docker'ı bir öğrenme aracı olarak da kullanır:

- **Multi-stage builds**: backend (`node:20-alpine` builder → runner, non-root
  `app` user, tini), frontend (builder → `nginx:1.27-alpine` static),
  nginx (`nginx:alpine`).
- **İki ağ segmentasyonu**: `app_net` (frontend + backend + nginx) ve
  `data_net` (DB + Redis + backend) — backend köprü görevi görür.
- **Healthcheck'ler** her serviste + `depends_on: condition: service_healthy`.
- **Resource limit'ler** her serviste (`cpus`, `memory`).
- **Log rotation**: `json-file` driver, max 10 MB × 3 dosya.
- **Named volume** `ht-pgdata` DB persistence için.
- **Production hardening**: non-root user, `trust proxy: 1` (nginx arkasında
  doğru IP), `internal: true` data ağı.

---

## Roadmap

Şu anki kapsam dışı (backlog):

- Wearable entegrasyonu (Apple Health, Google Fit, Garmin)
- Gerçek zamanlı (WebSocket / SSE) push
- Gelişmiş tıbbi modüller (ilaç hatırlatma, reçete OCR, doktor portalı)
- Multi-tenant / organizasyon
- GraphQL veya gRPC API
- Kubernetes / Helm chart
- PWA offline mode
- AI-generated insights (anomali tespiti)

Bunlar mevcut REST API üzerine eklenebilir; şema geriye dönük uyumlu tutulur.

---

## Lisans

MIT (veya tercihe göre değiştirilir).
