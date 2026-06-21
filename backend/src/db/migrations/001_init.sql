-- =====================================================
-- 001 — Users, refresh tokens, password reset tokens
-- =====================================================

-- ----- users -----
CREATE TABLE users (
  id              BIGSERIAL PRIMARY KEY,
  email           CITEXT UNIQUE NOT NULL,
  password_hash   TEXT NOT NULL,
  display_name    TEXT NOT NULL,
  locale          TEXT NOT NULL DEFAULT 'tr'
                  CHECK (locale IN ('tr', 'en')),
  theme           TEXT NOT NULL DEFAULT 'system'
                  CHECK (theme IN ('light', 'dark', 'system')),
  units           TEXT NOT NULL DEFAULT 'metric'
                  CHECK (units IN ('metric', 'imperial')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at      TIMESTAMPTZ
);

CREATE INDEX users_active_idx
  ON users (id) WHERE deleted_at IS NULL;

-- ----- refresh tokens -----
-- Opaque random tokens (NOT JWT). Stored as bcrypt hash.
-- Rotation: every refresh issues a new token and revokes the old one.
-- Reuse of a revoked token revokes the entire user session.
CREATE TABLE refresh_tokens (
  id              BIGSERIAL PRIMARY KEY,
  user_id         BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash      TEXT NOT NULL,
  user_agent      TEXT,
  ip              INET,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at      TIMESTAMPTZ NOT NULL,
  revoked_at      TIMESTAMPTZ,
  replaced_by_id  BIGINT REFERENCES refresh_tokens(id) ON DELETE SET NULL
);

CREATE INDEX refresh_tokens_lookup_idx
  ON refresh_tokens (token_hash);

CREATE INDEX refresh_tokens_user_active_idx
  ON refresh_tokens (user_id)
  WHERE revoked_at IS NULL;

-- ----- password resets -----
CREATE TABLE password_resets (
  id          BIGSERIAL PRIMARY KEY,
  user_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  TEXT NOT NULL,
  expires_at  TIMESTAMPTZ NOT NULL,
  used_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX password_resets_user_idx
  ON password_resets (user_id)
  WHERE used_at IS NULL;
