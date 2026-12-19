ALTER TABLE generations ADD COLUMN IF NOT EXISTS idempotency_key UUID;
ALTER TABLE generations ADD COLUMN IF NOT EXISTS request_hash TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS generations_request ON generations(user_id, idempotency_key);
CREATE INDEX IF NOT EXISTS generations_day ON generations(created_at);

CREATE TABLE IF NOT EXISTS deleted_usage (
  id SERIAL PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  day_start TIMESTAMPTZ NOT NULL,
  amount INTEGER NOT NULL CHECK (amount > 0),
  UNIQUE (user_id, day_start)
);
