import crypto from 'node:crypto';
import pg from 'pg';
import { generateToken, hashPassword, normalizeIdentifier } from './auth.js';

const { Pool } = pg;

function resolveSslOption(databaseUrl: string | undefined): false | { rejectUnauthorized: boolean } {
  if (!databaseUrl) return false;
  if (databaseUrl.includes('sslmode=disable')) return false;
  if (databaseUrl.includes('sslmode=require')) {
    return { rejectUnauthorized: false };
  }
  try {
    const parsed = new URL(databaseUrl);
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.endsWith('.railway.internal')
    ) {
      return false;
    }
    return { rejectUnauthorized: false };
  } catch {
    return false;
  }
}

const connectionString = process.env.DATABASE_URL;

export const pool = new Pool({
  connectionString,
  ssl: resolveSslOption(connectionString),
  max: 10,
  idleTimeoutMillis: 30_000,
});

export async function initDb(): Promise<void> {
  if (!process.env.DATABASE_URL) {
    console.warn('[LorgaTrip] DATABASE_URL non définie : la base PostgreSQL est requise pour fonctionner.');
  }

  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      identifier TEXT UNIQUE NOT NULL,
      display_name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      password_hash TEXT,
      owntracks_token TEXT UNIQUE NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_login_at TIMESTAMPTZ
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TIMESTAMPTZ NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions (user_id);
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS trips (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL DEFAULT '',
      data JSONB NOT NULL,
      created_at TIMESTAMPTZ NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL
    );
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_trips_user_updated ON trips (user_id, updated_at DESC);
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS owntracks_points (
      id BIGSERIAL PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      recorded_at TIMESTAMPTZ NOT NULL,
      date_str TEXT NOT NULL,
      lat DOUBLE PRECISION NOT NULL,
      lng DOUBLE PRECISION NOT NULL,
      acc DOUBLE PRECISION,
      vel DOUBLE PRECISION,
      batt INTEGER,
      tid TEXT
    );
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_owntracks_user_date ON owntracks_points (user_id, date_str, recorded_at);
  `);

  // Seed sécurisé du compte administrateur via variables d'environnement
  const adminIdentifier = normalizeIdentifier(
    process.env.ADMIN_IDENTIFIER || 'lor.vialade@gmail.com'
  );
  const adminPassword = process.env.ADMIN_PASSWORD;
  const adminDisplayName = process.env.ADMIN_DISPLAY_NAME || 'Loris';

  if (adminPassword && adminPassword.length > 0) {
    const existing = await pool.query<{ id: string; password_hash: string | null }>(
      'SELECT id, password_hash FROM users WHERE identifier = $1',
      [adminIdentifier]
    );

    if (existing.rows.length === 0) {
      const id = crypto.randomUUID();
      const owntracksToken = generateToken(24);
      const passwordHash = hashPassword(adminPassword);
      await pool.query(
        `INSERT INTO users (id, identifier, display_name, role, password_hash, owntracks_token)
         VALUES ($1, $2, $3, 'admin', $4, $5)`,
        [id, adminIdentifier, adminDisplayName, passwordHash, owntracksToken]
      );
      console.log(`[LorgaTrip] Compte admin initialisé : ${adminIdentifier}`);
    } else if (!existing.rows[0].password_hash) {
      const passwordHash = hashPassword(adminPassword);
      await pool.query(
        `UPDATE users SET password_hash = $1, role = 'admin' WHERE id = $2`,
        [passwordHash, existing.rows[0].id]
      );
      console.log(`[LorgaTrip] Mot de passe admin initialisé : ${adminIdentifier}`);
    }
  } else {
    console.warn(
      '[LorgaTrip] ADMIN_PASSWORD non défini : aucun compte admin automatique n’a été créé.'
    );
  }
}
