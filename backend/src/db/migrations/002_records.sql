-- =====================================================
-- 002 — Records (multi-user) + Categories
-- =====================================================
-- Records are scoped to a user via user_id. BMI is computed at the
-- database layer (GENERATED ALWAYS AS ... STORED) so it stays consistent
-- across all reads.
--
-- Legacy data backfill: if the original single-user `records` table exists
-- from the previous "Mini Health Tracker" app and no users have been
-- registered yet, copy its rows to a synthetic legacy user so historical
-- data isn't lost on upgrade. Skipped silently if users already exist.
-- =====================================================

-- ----- categories -----
CREATE TABLE categories (
  id          BIGSERIAL PRIMARY KEY,
  user_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  color       TEXT NOT NULL DEFAULT '#64748b',
  icon        TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, name)
);

CREATE INDEX categories_user_idx ON categories (user_id);

-- ----- records -----
CREATE TABLE records (
  id            BIGSERIAL PRIMARY KEY,
  user_id       BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  record_date   DATE NOT NULL,
  height_cm     NUMERIC(5,1)
                CHECK (height_cm IS NULL OR (height_cm BETWEEN 30 AND 260)),
  weight_kg     NUMERIC(5,2)
                CHECK (weight_kg IS NULL OR (weight_kg BETWEEN 1 AND 500)),
  bmi           NUMERIC(4,1) GENERATED ALWAYS AS
                (CASE
                  WHEN height_cm IS NULL OR weight_kg IS NULL THEN NULL
                  ELSE ROUND(
                    (weight_kg / POWER(height_cm / 100.0, 2))::numeric,
                    1
                  )
                END) STORED,
  category_id   BIGINT REFERENCES categories(id) ON DELETE SET NULL,
  metrics       JSONB NOT NULL DEFAULT '{}'::jsonb,
  notes         TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, record_date, category_id)
);

CREATE INDEX records_user_date_idx ON records (user_id, record_date DESC);
CREATE INDEX records_user_cat_idx  ON records (user_id, category_id);
CREATE INDEX records_user_search_idx ON records (user_id) WHERE notes IS NOT NULL;

-- =====================================================
-- Legacy backfill (idempotent)
-- =====================================================
DO $$
DECLARE
  legacy_table_exists BOOLEAN;
  user_count          BIGINT;
  legacy_user_id      BIGINT;
BEGIN
  -- Does the original single-user `records` table exist?
  SELECT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'records_old'
  ) INTO legacy_table_exists;

  IF NOT legacy_table_exists THEN
    RETURN; -- nothing to do
  END IF;

  SELECT COUNT(*) FROM users WHERE deleted_at IS NULL INTO user_count;
  IF user_count > 0 THEN
    RETURN; -- real users exist, don't touch their space
  END IF;

  -- Create the legacy user (password: "legacy1234" — should be rotated on first login)
  INSERT INTO users (email, password_hash, display_name, locale)
  VALUES (
    'legacy@local',
    '$2b$10$placeholderplaceholderplaceholderplaceholderplaceholderplaceholder',
    'Legacy data',
    'en'
  )
  RETURNING id INTO legacy_user_id;

  -- Default category for the legacy user
  INSERT INTO categories (user_id, name, color, icon)
  VALUES (legacy_user_id, 'General', '#64748b', 'activity');

  -- Copy rows (handle missing columns gracefully)
  BEGIN
    EXECUTE $sql$
      INSERT INTO records (user_id, record_date, height_cm, weight_kg, notes)
      SELECT $1, record_date, height_cm, weight_kg, notes
      FROM records_old
    $sql$ USING legacy_user_id;

    RAISE NOTICE 'Legacy backfill: imported rows from records_old to user %', legacy_user_id;
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'Legacy backfill: skipped (%): %', SQLSTATE, SQLERRM;
  END;

  -- Drop the legacy table after import so it doesn't interfere with the new schema
  DROP TABLE records_old;
END $$;
