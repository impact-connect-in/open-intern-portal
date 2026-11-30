-- Open Intern Portal: database schema (Cloudflare D1 / SQLite)
CREATE TABLE IF NOT EXISTS oip_records (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL, email TEXT NOT NULL DEFAULT '',
  college_id TEXT NOT NULL DEFAULT '', data TEXT NOT NULL, created TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS oip_records_kind_email ON oip_records (kind, email);
CREATE INDEX IF NOT EXISTS oip_records_college ON oip_records (college_id);
CREATE TABLE IF NOT EXISTS oip_auth (
  id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, hash TEXT NOT NULL,
  email TEXT NOT NULL, role TEXT NOT NULL, ref TEXT NOT NULL DEFAULT '', expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS oip_auth_hash ON oip_auth (hash);
CREATE TABLE IF NOT EXISTS oip_kv (k TEXT PRIMARY KEY, v TEXT NOT NULL, exp INTEGER NOT NULL DEFAULT 0);
-- Only used when MAIL_PROVIDER=log (testing). Nothing is sent.
CREATE TABLE IF NOT EXISTS oip_maillog (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, to_addr TEXT, subject TEXT, body TEXT);
