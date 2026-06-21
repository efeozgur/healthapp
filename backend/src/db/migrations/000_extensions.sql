-- Required Postgres extensions.
-- citext: case-insensitive text (used for emails).
-- pgcrypto: gen_random_bytes / gen_random_uuid (used for refresh tokens).

CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
