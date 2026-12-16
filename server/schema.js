// Tables are created with IF NOT EXISTS, so running setup twice is safe.
export const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS pilots (
    id            SERIAL PRIMARY KEY,
    username      TEXT NOT NULL,
    discord_id    TEXT UNIQUE,
    passcode_hash TEXT NOT NULL,
    ap            INTEGER NOT NULL DEFAULT 0,
    lc            INTEGER NOT NULL DEFAULT 0,
    licence       TEXT,
    is_staff      BOOLEAN NOT NULL DEFAULT FALSE,
    failed_logins INTEGER NOT NULL DEFAULT 0,
    locked_until  TIMESTAMPTZ,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS pilots_username_lower ON pilots (lower(username))`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    pilot_id   INTEGER NOT NULL REFERENCES pilots(id) ON DELETE CASCADE,
    expires_at TIMESTAMPTZ NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS sessions_pilot ON sessions (pilot_id)`,
  `CREATE TABLE IF NOT EXISTS pireps (
    id          BIGSERIAL PRIMARY KEY,
    pilot_id    INTEGER NOT NULL REFERENCES pilots(id) ON DELETE CASCADE,
    flight_no   TEXT NOT NULL,
    dep         TEXT NOT NULL,
    arr         TEXT NOT NULL,
    aircraft    TEXT NOT NULL,
    minutes     INTEGER NOT NULL CHECK (minutes > 0),
    type        TEXT NOT NULL CHECK (type IN ('casual','career','cargo')),
    fuel        INTEGER NOT NULL DEFAULT 0,
    event       TEXT NOT NULL DEFAULT '',
    remarks     TEXT NOT NULL DEFAULT '',
    ap          INTEGER NOT NULL DEFAULT 0,
    lc          INTEGER NOT NULL DEFAULT 0,
    status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
    reviewer    TEXT,
    source      TEXT NOT NULL DEFAULT 'web',
    filed_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    reviewed_at TIMESTAMPTZ
  )`,
  `CREATE INDEX IF NOT EXISTS pireps_pilot ON pireps (pilot_id, filed_at DESC)`,
  `CREATE TABLE IF NOT EXISTS aircraft (
    id BIGSERIAL PRIMARY KEY, registration TEXT NOT NULL UNIQUE, model TEXT NOT NULL, location TEXT NOT NULL DEFAULT 'Unknown',
    status TEXT NOT NULL DEFAULT 'AT HUB' CHECK (status IN ('AT HUB','FERRY','IN FLIGHT','MAINTENANCE')),
    assigned_pilot_id INTEGER REFERENCES pilots(id) ON DELETE SET NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS aircraft_registration_lower ON aircraft (lower(registration))`
];
