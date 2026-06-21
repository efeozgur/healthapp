FROM nginx:1.27-alpine

RUN apk add --no-cache curl

# Default config shipped with the image is fine for our needs; we only override
# the site config. Uncomment the TLS cert lines when deploying to production.
COPY conf.d/default.conf /etc/nginx/conf.d/default.conf

HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=5 \
  CMD ["curl", "-fsS", "-o", "/dev/null", "http://127.0.0.1/healthz"]

EXPOSE 80 443
CMD ["nginx", "-g", "daemon off;"]
