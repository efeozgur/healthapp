# Mini Health Tracker 🏥

**Amaç:** Bu küçük proje, Docker kavramlarını **uygulamalı olarak** öğretmek için hazırlanmıştır. Bir Node.js + Express + PostgreSQL uygulamasını Docker imajına dönüştürüp, **iki servisli (app + veritabanı)** bir mimariyi tek komutla ayağa kaldırmayı gösterir. Üretim kalitesinde bir uygulama değildir; **kod bilinçli olarak sade tutulmuştur** ki Docker'a odaklanabilesiniz.

---

## 🚀 Hızlı Başlangıç

Gereksinim: [Docker Desktop](https://www.docker.com/products/docker-desktop/) (veya Docker Engine + Compose eklentisi).

```bash
docker compose up -d
```

Tarayıcıdan açın: **http://localhost:3000**

Durdurmak için:

```bash
docker compose down         # container'ları siler ama veriyi KORUR
docker compose down -v      # hem container'ları hem volume'u siler (veri de gider)
```

Logları izlemek için:

```bash
docker compose logs -f app   # sadece uygulama logları
docker compose logs -f db    # sadece postgres logları
```

PostgreSQL'e bağlanmak için (isteğe bağlı):

```bash
docker compose exec db psql -U health -d healthdb
# çıkmak için: \q
```

---

## 🧱 Proje Yapısı

```
dockerogren/
├── Dockerfile              # Uygulama imajı (Node.js 20 Alpine)
├── docker-compose.yml      # İki servis + volume tanımı (app + db)
├── package.json            # Node bağımlılıkları
├── server.js               # Express + PostgreSQL (pg)
├── public/                 # Frontend (HTML + CSS + Vanilla JS)
│   ├── index.html
│   ├── style.css
│   └── script.js
└── README.md
```

---

## 🧩 Mimari: İki Servis, Tek `docker compose up`

Bu projede artık **iki container** birlikte çalışır:

```
┌──────────────────────┐        ┌──────────────────────┐
│  app (Node/Express)  │ ─────▶ │  db (PostgreSQL 16)  │
│  localhost:3000      │        │  port 5432 (iç ağ)   │
└──────────────────────┘        └──────────────────────┘
        │                                  │
        │        volume: postgres-data     │
        └──────────────────────────────────┘
                  (kalıcı veri)
```

- `app` → bizim yazdığımız Express sunucusu (3000 portu host'a açık).
- `db` → Postgres 16 Alpine imajı (5432 portu **yalnızca compose iç ağında**, host'a açık değil).
- `app`, `db`'ye `DB_HOST=db` üzerinden DNS ile bağlanır (Compose, servis isimlerini otomatik çözer).

---

## 📚 Docker Kavramları ve Bu Projede Nasıl Kullanıldıkları

### 1) Docker Image nedir?

**Image**, bir uygulamanın çalışması için gereken **her şeyin paketlenmiş halidir**: işletim sistemi katmanı, runtime (ör. Node.js), kütüphaneler, uygulama kodu.

- Image'ler **salt okunur** (immutable) katmanlardan oluşur.
- Bir image'dan istenildiği kadar **container** başlatılabilir (her biri aynı kalıba sahip bağımsız çalışan örneklerdir).
- Image'ler genelde bir **registry**'de (Docker Hub, GHCR vb.) saklanır ve `docker pull` ile indirilir.

**Bu projede iki farklı image kullanılır:**

- `app` → **Bu projede yazılı** `Dockerfile`'dan build edilir. Node 20 Alpine tabanlıdır.
- `db` → Docker Hub'dan **doğrudan çekilir**: `postgres:16-alpine`. Bunun için Dockerfile yazmaya gerek yok; `image:` anahtarına yazmak yeterli.

İmajı build edip görmek için:

```bash
docker compose build          # tüm servislerin image'larını build eder
docker images                 # indirilen ve build edilen imajları listeler
docker history mini-health-tracker-app   # app imajının katmanları
```

---

### 2) Docker Container nedir?

**Container**, bir image'ın **çalışan örneğidir**. Image bir sınıf tanımıysa, container o sınıftan yaratılmış bir nesnedir.

- Her container kendi dosya sistemine, process alanına ve ağ arayüzüne sahiptir (izole çalışır).
- Container **geçicidir** (ephemeral): durdurup sildiğinizde içindeki dosyalar (volume'a bağlanmayanlar) kaybolur.

**Bu projede:**

`docker compose up -d` komutu:

1. Yoksa `app` imajını build eder ve `db` imajını pull eder.
2. İki **container** oluşturur ve başlatır.
3. Arka planda (`-d`) çalışmaya devam eder.

Container'larla etkileşim:

```bash
docker compose ps                   # compose servislerini listele
docker ps -a                        # tüm container'ları (durmuş olanlar dahil) listele
docker compose logs -f app          # uygulama logları
docker compose logs -f db           # postgres logları
docker compose exec app sh          # uygulama container'ına gir
docker compose exec db psql -U health -d healthdb   # postgres shell'i
docker compose stop                 # durdur (container'lar durur, silinmez)
docker compose down                 # sil (volume'lar KALIR)
```

Port yönlendirme: `docker-compose.yml`'deki

```yaml
ports:
  - "3000:3000"
```

satırı, `app` container'ının 3000 portunu **host makinenin 3000 portuna** bağlar. Bu sayede `localhost:3000` ile uygulamaya ulaşırız.

`db` servisinde `ports:` olmadığına dikkat edin — Postgres yalnızca compose iç ağından erişilebilir, host'a açılmaz. Bu **güvenli varsayılan** davranıştır.

---

### 3) Docker Volume nedir?

Container'lar varsayılan olarak **geçici** dosya sistemine sahiptir; container silindiğinde içindeki yazılmış dosyalar da gider. **Kalıcı veri** istiyorsak **volume** kullanırız.

Volume, Docker'ın host makinede yönettiği **isimlendirilmiş bir disk alanıdır**. Container'a bağlandığında, container bu dizine yazılan her şey volume'da tutulur.

**Bu projede:**

Postgres, verilerini `/var/lib/postgresql/data` altında tutar. Bu yol, compose dosyasında bir volume'a bağlanmış:

```yaml
services:
  db:
    volumes:
      - postgres-data:/var/lib/postgresql/data

volumes:
  postgres-data:
    name: mini-health-tracker-pgdata
```

Bu ne demek?

- `db` container'ı Postgres dosyalarını aslında `postgres-data` isimli volume'un içinde tutar.
- Container'ı silip (`docker compose down`) tekrar başlatsanız bile volume kalır, dolayısıyla **tablolar ve kayıtlar kaybolmaz**.
- Volume'u da silmek isterseniz: `docker compose down -v`.

Volume'u incelemek için:

```bash
docker volume ls
docker volume inspect mini-health-tracker-pgdata
```

> **Not:** Önceki sürümde veriler `/app/data` altında, SQLite dosyası olarak duruyordu. Postgres'e geçince veri artık `db` container'ının yönettiği volume'da yaşıyor; `app` container'ında kalıcı veri tutmuyoruz.

---

### 4) Docker Compose nedir?

**Docker Compose**, birden fazla servisi (container) tek bir YAML dosyasıyla tanımlayıp **tek komutla** ayağa kaldırmayı sağlar.

Tipik kullanım:

- Web uygulaması + veritabanı + cache gibi servisleri birlikte çalıştırmak.
- Geliştirme ortamını hızlıca kurmak.

**Bu projede:**

`docker-compose.yml` dosyası **iki servis** ve **bir volume** tanımlar:

```yaml
services:
  db:
    image: postgres:16-alpine
    environment:
      POSTGRES_USER: health
      POSTGRES_PASSWORD: healthpass
      POSTGRES_DB: healthdb
    volumes:
      - postgres-data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U health -d healthdb"]
      interval: 5s
      timeout: 3s
      retries: 10

  app:
    build: .
    environment:
      DB_HOST: db
      DB_PORT: 5432
      DB_USER: health
      DB_PASSWORD: healthpass
      DB_NAME: healthdb
    ports:
      - "3000:3000"
    depends_on:
      db:
        condition: service_healthy

volumes:
  postgres-data:
    name: mini-health-tracker-pgdata
```

**Akış:**

1. `docker compose up -d` → `db` imajı pull edilir, `app` imajı build edilir.
2. Önce `db` container'ı başlatılır; `healthcheck` ile hazır olması beklenir.
3. `app` container'ı başlatılır; `depends_on: condition: service_healthy` sayesinde Postgres gerçekten hazır olduktan sonra ayağa kalkar.
4. `app`, `DB_HOST=db` üzerinden Postgres'e bağlanır.
5. Uygulama, başlatılırken `records` tablosunu yoksa oluşturur (`CREATE TABLE IF NOT EXISTS`).

### 🆕 Bu projede öğrenilecek ek Docker kavramları

#### Servisler arası iletişim (Compose DNS)

`docker-compose.yml`'de `app` servisi, `DB_HOST=db` env değişkeniyle Postgres'e bağlanır. Compose, servis isimlerini otomatik olarak container IP'lerine çözen **dahili bir DNS** sağlar. Bu sayede IP adreslerini bilmemize gerek kalmaz.

#### `depends_on` + `condition: service_healthy`

`depends_on` tek başına "diğer servis **başlatıldıktan sonra** başla" demektir; ama Postgres **başlatıldı** demek, henüz sorgu kabul ediyor demek değildir. Bu yüzden:

- `db` servisinde bir **healthcheck** tanımladık: `pg_isready` ile Postgres'in hazır olup olmadığını 5 saniyede bir yokluyoruz.
- `app` servisinde `depends_on: db: condition: service_healthy` diyerek **Postgres gerçekten sorgu kabul edene kadar** uygulamanın başlamasını engelledik.

Bu pattern, "race condition" (yarış durumu) hatalarını önler.

#### `environment` ile konfigürasyon

Uygulamanın hangi DB'ye, hangi kullanıcıyla bağlanacağı **kodda değil**, ortam değişkenlerinde tanımlı. Bu sayede:

- Aynı imajı farklı ortamlarda (dev / staging / prod) sorunsuz kullanabilirsiniz.
- Şifreler kodun içinde dolaşmaz.

#### Multi-container kurulumda volume yeri

Postgres volume'u `app` servisine değil, **`db` servisine** bağlı. Çünkü kalıcı veriyi yöneten servisin kendisi. `app` geçici bir istemci; onun yeniden başlatılması veriyi etkilememeli.

---

## 🛠️ Bu Projede Öne Çıkan Docker Detayları

### Basit (tek-aşamalı) Dockerfile

Önceki sürümde `better-sqlite3` native modül olduğu için multi-stage build gerekliydi. `pg` paketi saf JavaScript olduğundan artık tek-aşamalı basit bir imaj yeterli:

```dockerfile
FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev
COPY server.js ./
COPY public ./public
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s \
  CMD wget --quiet --tries=1 --spider http://localhost:3000/ || exit 1
CMD ["node", "server.js"]
```

### HEALTHCHECK

`app` imajında her 30 saniyede `localhost:3000` adresine istek atılır; alamazsa container **unhealthy** olarak işaretlenir. `docker compose ps` ile durumu görebilirsiniz.

### Volume ile kalıcılık

Postgres verileri `/var/lib/postgresql/data` volume'unda. Container silinse bile volume kalır, veri korunur.

### Port yönlendirme (sadece app)

`app` için `ports: ["3000:3000"]` ile dış dünyaya açılır. `db` host'a açılmaz — yalnızca compose iç ağından erişilir. Bu, **en küçük yetki prensibi** (least privilege) için iyi bir örnek.

---

## 🧪 Kendiniz Deneyin

Eğitim amaçlı birkaç öneri:

1. **Container'ı silip verinin kaldığını görün:**
   ```bash
   docker compose down
   docker compose up -d
   # http://localhost:3000 adresinde kayıtlar hâlâ orada mı?
   ```

2. **Volume'u da silip verinin gittiğini görün:**
   ```bash
   docker compose down -v
   docker compose up -d
   # Bu sefer boş bir liste göreceksiniz.
   ```

3. **Postgres'e doğrudan bağlanıp tabloyu inceleyin:**
   ```bash
   docker compose exec db psql -U health -d healthdb
   \dt               # tabloları listele
   SELECT * FROM records;
   \q
   ```

4. **Uygulama container'ına girip env değişkenlerini inceleyin:**
   ```bash
   docker compose exec app sh
   env | grep DB_
   exit
   ```

5. **Servislerin başlatılma sırasını gözlemleyin:**
   ```bash
   docker compose up
   # (Ctrl+C ile çıkın; -d kullanmadan çalıştırırsanız logları anlık görürsünüz)
   # "db healthy" mesajından SONRA app'in ayağa kalktığına dikkat edin.
   ```

6. **Sadece tek bir servisi yeniden başlatın:**
   ```bash
   docker compose restart app
   ```

---

## 🔄 Eski SQLite Sürümünden Farklar

| Konu | SQLite sürümü | PostgreSQL sürümü |
|---|---|---|
| Veritabanı | Tek dosya (`health.db`) | Ayrı container (`db`) |
| Volume | `app` servisinde (`/app/data`) | `db` servisinde (`/var/lib/postgresql/data`) |
| Servis sayısı | 1 | 2 |
| Başlatma sırası | Yok | `depends_on` + healthcheck |
| Şema kurulumu | Dosya yoksa otomatik | Uygulama başlarken `CREATE TABLE IF NOT EXISTS` |
| Kütüphane | `better-sqlite3` (native) | `pg` (saf JS) |
| Dockerfile | Multi-stage (derleme araçları gerekiyordu) | Tek-aşamalı |

---

## 📝 Özet

| Kavram | Tek cümle |
|---|---|
| **Image** | Çalıştırılmaya hazır, değişmez bir uygulama kalıbı. |
| **Container** | Image'ın çalışan, izole bir örneği. |
| **Volume** | Container silinse bile yaşayan kalıcı veri alanı. |
| **Compose** | Birden fazla servisi tek bir YAML ile tanımlayıp tek komutla yönetmek. |
| **`depends_on` + healthcheck** | Bir servis hazır olmadan diğerini başlatmamak için kullanılan güvenli başlatma düzeni. |
| **Compose DNS** | Servis isimlerini (`db` gibi) otomatik olarak container IP'lerine çözen dahili isim çözümü. |

İyi öğrenmeler! 🎓
