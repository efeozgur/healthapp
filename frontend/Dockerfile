# syntax=docker/dockerfile:1.7

# ---------- builder ----------
FROM node:20-alpine AS builder
WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build

# ---------- runner ----------
FROM nginx:1.27-alpine AS runner

# Copy built static assets
COPY --from=builder /app/dist /usr/share/nginx/html

# Copy nginx config (SPA fallback, gzip, cache headers)
COPY nginx.conf /etc/nginx/conf.d/default.conf

# Use shell form for HEALTHCHECK to avoid exec-form quirks under Docker Desktop WSL2.
# wget against a local stub endpoint with explicit timeout.
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
  CMD wget -q -T 3 -O /dev/null http://127.0.0.1:80/_health || exit 1

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
