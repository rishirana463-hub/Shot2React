ALTER TABLE sessions ADD COLUMN IF NOT EXISTS user_id text REFERENCES users(id) ON DELETE CASCADE;
UPDATE sessions SET user_id=sess->>'userId' WHERE sess->>'userId' IN (SELECT id FROM users);
DELETE FROM sessions WHERE sess->>'userId' IS NOT NULL AND user_id IS NULL;
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expire);
CREATE TABLE IF NOT EXISTS storage_deletions (image_key text PRIMARY KEY,created_at timestamptz NOT NULL DEFAULT now());
