# ---- Mini Health Tracker Dockerfile ----
# Eğitim amaçlı, sade ve anlaşılır tutulmuştur.

# Tek-aşamalı basit bir imaj yeterli; pg (node-postgres) saf JS olduğu için
# native derleme araçlarına ihtiyaç yok.
FROM node:20-alpine

WORKDIR /app

# Önce sadece package.json'ları kopyala ki cache iyi çalışsın
COPY package*.json ./
RUN npm install --omit=dev

# Uygulama kaynak kodu
COPY server.js ./
COPY package*.json ./
COPY public ./public

# Sağlık kontrolü (opsiyonel ama öğretici)
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s \
  CMD wget --quiet --tries=1 --spider http://localhost:3000/ || exit 1

ENV NODE_ENV=production
ENV PORT=3000

EXPOSE 3000

CMD ["node", "server.js"]
