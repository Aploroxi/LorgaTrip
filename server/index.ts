import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  clearSessionCookie,
  createSession,
  deleteExpiredSessions,
  deleteSession,
  generateToken,
  hashPassword,
  normalizeIdentifier,
  requireAdmin,
  requireAuth,
  setSessionCookie,
  verifyPassword,
} from './auth.js';
import { initDb, pool } from './db.js';
import {
  buildOwnTracksConfig,
  buildOwnTracksDays,
  toParisDateStr,
  type OwnTracksPointRow,
} from './owntracks.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3001;

app.set('trust proxy', 1);
app.use(cookieParser());
app.use(express.json({ limit: '25mb' }));

function getRequestOrigin(req: Request): string {
  const protoHeader = req.get('x-forwarded-proto');
  const proto = protoHeader ? protoHeader.split(',')[0].trim() : req.protocol || 'https';
  const hostHeader = req.get('x-forwarded-host') || req.get('host') || `localhost:${PORT}`;
  const host = hostHeader.split(',')[0].trim();
  return `${proto}://${host}`;
}

function getParamId(req: Request): string {
  const val = req.params.id;
  return Array.isArray(val) ? val[0] : val;
}

// ---------- Health ----------
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true });
});

// ---------- Proxy tuiles OpenStreetMap (0 CORS pour génération PDF côté client) ----------
app.get('/api/map-tile/:z/:x/:y.png', requireAuth, async (req: Request, res: Response) => {
  const zRaw = Array.isArray(req.params.z) ? req.params.z[0] : req.params.z;
  const xRaw = Array.isArray(req.params.x) ? req.params.x[0] : req.params.x;
  const yRaw = Array.isArray(req.params.y) ? req.params.y[0] : req.params.y;
  const z = Number.parseInt(zRaw, 10);
  const x = Number.parseInt(xRaw, 10);
  const y = Number.parseInt(yRaw, 10);

  if (
    !Number.isInteger(z) ||
    !Number.isInteger(x) ||
    !Number.isInteger(y) ||
    z < 0 ||
    z > 19 ||
    x < 0 ||
    y < 0 ||
    x >= 2 ** z ||
    y >= 2 ** z
  ) {
    res.status(400).json({ error: 'Coordonnées de tuile invalides.' });
    return;
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const tileRes = await fetch(`https://tile.openstreetmap.org/${z}/${x}/${y}.png`, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'LorgaTrip/1.0 (https://lorgatrip-production.up.railway.app)',
      },
    });
    clearTimeout(timeout);

    if (!tileRes.ok) {
      res.status(tileRes.status === 404 ? 404 : 502).end();
      return;
    }

    const buf = Buffer.from(await tileRes.arrayBuffer());
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(buf);
  } catch {
    res.status(502).end();
  }
});

// ---------- Auth ----------
const USER_LOGIN_LOOKUP_SQL = `
  SELECT id, identifier, email, username, display_name, role, password_hash, owntracks_token
  FROM users
  WHERE LOWER(identifier) = $1 OR LOWER(email) = $1 OR LOWER(username) = $1
  LIMIT 1
`;

app.post('/api/auth/check-identifier', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const raw = typeof req.body?.identifier === 'string' ? req.body.identifier : '';
    const identifier = normalizeIdentifier(raw);
    if (!identifier) {
      res.status(400).json({ error: 'Veuillez saisir votre adresse email ou nom d’utilisateur.' });
      return;
    }

    const result = await pool.query<{
      display_name: string;
      password_hash: string | null;
    }>(
      `SELECT display_name, password_hash FROM users
       WHERE LOWER(identifier) = $1 OR LOWER(email) = $1 OR LOWER(username) = $1
       LIMIT 1`,
      [identifier]
    );

    const user = result.rows[0];
    if (!user) {
      res.json({ status: 'unknown' });
      return;
    }

    if (!user.password_hash) {
      res.json({ status: 'needs_password', displayName: user.display_name });
      return;
    }

    res.json({ status: 'has_password', displayName: user.display_name });
  } catch (err) {
    next(err);
  }
});

app.post('/api/auth/setup-password', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const rawIdentifier = typeof req.body?.identifier === 'string' ? req.body.identifier : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const identifier = normalizeIdentifier(rawIdentifier);

    if (!identifier) {
      res.status(400).json({ error: 'Identifiant manquant.' });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: 'Le mot de passe doit contenir au moins 6 caractères.' });
      return;
    }

    const result = await pool.query<{
      id: string;
      identifier: string;
      email: string | null;
      username: string | null;
      display_name: string;
      role: string;
      password_hash: string | null;
      owntracks_token: string;
    }>(USER_LOGIN_LOOKUP_SQL, [identifier]);

    const user = result.rows[0];
    if (!user) {
      res.status(404).json({ error: 'Compte introuvable.' });
      return;
    }
    if (user.password_hash !== null) {
      res.status(409).json({
        error: 'Un mot de passe est déjà défini pour ce compte. Veuillez vous connecter.',
      });
      return;
    }

    const passwordHash = hashPassword(password);
    await pool.query(
      'UPDATE users SET password_hash = $1, last_login_at = NOW() WHERE id = $2',
      [passwordHash, user.id]
    );

    const token = await createSession(user.id);
    setSessionCookie(res, token);

    res.json({
      user: {
        id: user.id,
        identifier: user.identifier,
        email: user.email,
        username: user.username,
        displayName: user.display_name,
        role: user.role === 'admin' ? 'admin' : 'user',
        owntracksToken: user.owntracks_token,
      },
    });
  } catch (err) {
    next(err);
  }
});

app.post('/api/auth/login', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const rawIdentifier = typeof req.body?.identifier === 'string' ? req.body.identifier : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const identifier = normalizeIdentifier(rawIdentifier);

    if (!identifier || !password) {
      res.status(400).json({ error: 'Veuillez renseigner votre identifiant et votre mot de passe.' });
      return;
    }

    const result = await pool.query<{
      id: string;
      identifier: string;
      email: string | null;
      username: string | null;
      display_name: string;
      role: string;
      password_hash: string | null;
      owntracks_token: string;
    }>(USER_LOGIN_LOOKUP_SQL, [identifier]);

    const user = result.rows[0];
    if (!user || !user.password_hash) {
      res.status(401).json({ error: 'Identifiant ou mot de passe incorrect.' });
      return;
    }

    if (!verifyPassword(password, user.password_hash)) {
      res.status(401).json({ error: 'Identifiant ou mot de passe incorrect.' });
      return;
    }

    await pool.query('UPDATE users SET last_login_at = NOW() WHERE id = $1', [user.id]);
    const token = await createSession(user.id);
    setSessionCookie(res, token);

    res.json({
      user: {
        id: user.id,
        identifier: user.identifier,
        email: user.email,
        username: user.username,
        displayName: user.display_name,
        role: user.role === 'admin' ? 'admin' : 'user',
        owntracksToken: user.owntracks_token,
      },
    });
  } catch (err) {
    next(err);
  }
});

app.post('/api/auth/logout', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const token = req.cookies?.lorgatrip_session;
    if (typeof token === 'string' && token) {
      await deleteSession(token);
    }
    clearSessionCookie(res);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

app.get('/api/auth/me', requireAuth, (req: Request, res: Response) => {
  res.json({ user: req.user });
});

// ---------- Admin ----------
app.get('/api/admin/users', requireAuth, requireAdmin, async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await pool.query<{
      id: string;
      identifier: string;
      email: string | null;
      username: string | null;
      display_name: string;
      role: string;
      password_hash: string | null;
      owntracks_token: string;
      created_at: Date;
      last_login_at: Date | null;
      trip_count: string;
      owntracks_point_count: string;
    }>(`
      SELECT
        u.id,
        u.identifier,
        u.email,
        u.username,
        u.display_name,
        u.role,
        u.password_hash,
        u.owntracks_token,
        u.created_at,
        u.last_login_at,
        (SELECT COUNT(*) FROM trips t WHERE t.user_id = u.id) AS trip_count,
        (SELECT COUNT(*) FROM owntracks_points p WHERE p.user_id = u.id) AS owntracks_point_count
      FROM users u
      ORDER BY u.role DESC, u.created_at ASC
    `);

    const users = result.rows.map((u) => ({
      id: u.id,
      identifier: u.identifier,
      email: u.email,
      username: u.username,
      displayName: u.display_name,
      role: u.role === 'admin' ? 'admin' : 'user',
      hasPassword: u.password_hash !== null,
      owntracksToken: u.owntracks_token,
      tripCount: Number(u.trip_count) || 0,
      owntracksPointCount: Number(u.owntracks_point_count) || 0,
      createdAt: u.created_at.toISOString(),
      lastLoginAt: u.last_login_at ? u.last_login_at.toISOString() : null,
    }));

    res.json({ users });
  } catch (err) {
    next(err);
  }
});

app.post('/api/admin/users', requireAuth, requireAdmin, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const rawEmail = typeof req.body?.email === 'string' ? req.body.email : '';
    const rawUsername = typeof req.body?.username === 'string' ? req.body.username : '';
    const rawIdentifier = typeof req.body?.identifier === 'string' ? req.body.identifier : '';
    const rawDisplayName = typeof req.body?.displayName === 'string' ? req.body.displayName : '';

    let email = rawEmail.trim() ? normalizeIdentifier(rawEmail) : null;
    let username = rawUsername.trim() ? normalizeIdentifier(rawUsername) : null;

    // Compatibilité si seul "identifier" est fourni
    if (!email && !username && rawIdentifier.trim()) {
      const normalized = normalizeIdentifier(rawIdentifier);
      if (normalized.includes('@')) email = normalized;
      else username = normalized;
    }

    if (email && username && email === username) {
      if (email.includes('@')) username = null;
      else email = null;
    }

    if (!email && !username) {
      res.status(400).json({
        error: 'Veuillez renseigner au moins une adresse email ou un nom d’utilisateur.',
      });
      return;
    }

    if (email && (!email.includes('@') || /\s/.test(email))) {
      res.status(400).json({ error: 'L’adresse email saisie n’est pas valide.' });
      return;
    }

    if (username && (username.length < 2 || /\s/.test(username))) {
      res.status(400).json({
        error: 'Le nom d’utilisateur doit contenir au moins 2 caractères et aucun espace.',
      });
      return;
    }

    // Vérification anti-doublons croisée sur identifier, email et username
    const candidates: string[] = [];
    if (email) candidates.push(email);
    if (username) candidates.push(username);

    const existing = await pool.query<{
      identifier: string;
      email: string | null;
      username: string | null;
    }>(
      `SELECT identifier, email, username
       FROM users
       WHERE LOWER(identifier) = ANY($1)
          OR LOWER(email) = ANY($1)
          OR LOWER(username) = ANY($1)
       LIMIT 1`,
      [candidates]
    );

    if (existing.rows.length > 0) {
      const row = existing.rows[0];
      const existingValues = new Set(
        [row.identifier, row.email, row.username]
          .filter((v): v is string => Boolean(v))
          .map((v) => v.toLowerCase())
      );
      if (email && existingValues.has(email)) {
        res.status(409).json({
          error: `L’adresse email « ${email} » est déjà utilisée par un autre compte.`,
        });
        return;
      }
      if (username && existingValues.has(username)) {
        res.status(409).json({
          error: `Le nom d’utilisateur « ${username} » est déjà utilisé par un autre compte.`,
        });
        return;
      }
      res.status(409).json({ error: 'Un compte avec cet identifiant existe déjà.' });
      return;
    }

    const identifier = email || username!;
    const displayName = rawDisplayName.trim() || username || email || identifier;

    const id = crypto.randomUUID();
    const owntracksToken = generateToken(24);
    const result = await pool.query<{
      id: string;
      identifier: string;
      email: string | null;
      username: string | null;
      display_name: string;
      role: string;
      owntracks_token: string;
      created_at: Date;
    }>(
      `INSERT INTO users (id, identifier, email, username, display_name, role, password_hash, owntracks_token)
       VALUES ($1, $2, $3, $4, $5, 'user', NULL, $6)
       RETURNING id, identifier, email, username, display_name, role, owntracks_token, created_at`,
      [id, identifier, email, username, displayName, owntracksToken]
    );

    const u = result.rows[0];
    res.status(201).json({
      user: {
        id: u.id,
        identifier: u.identifier,
        email: u.email,
        username: u.username,
        displayName: u.display_name,
        role: 'user',
        hasPassword: false,
        owntracksToken: u.owntracks_token,
        tripCount: 0,
        owntracksPointCount: 0,
        createdAt: u.created_at.toISOString(),
        lastLoginAt: null,
      },
    });
  } catch (err) {
    next(err);
  }
});

app.post(
  '/api/admin/users/:id/reset-password',
  requireAuth,
  requireAdmin,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const targetId = getParamId(req);
      const result = await pool.query('UPDATE users SET password_hash = NULL WHERE id = $1 RETURNING id', [
        targetId,
      ]);
      if (result.rows.length === 0) {
        res.status(404).json({ error: 'Compte introuvable.' });
        return;
      }
      await pool.query('DELETE FROM sessions WHERE user_id = $1', [targetId]);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  }
);

app.delete(
  '/api/admin/users/:id',
  requireAuth,
  requireAdmin,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const targetId = getParamId(req);
      if (targetId === req.user?.id) {
        res.status(400).json({ error: 'Vous ne pouvez pas supprimer votre propre compte administrateur.' });
        return;
      }
      const result = await pool.query('DELETE FROM users WHERE id = $1 RETURNING id', [targetId]);
      if (result.rows.length === 0) {
        res.status(404).json({ error: 'Compte introuvable.' });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  }
);

app.get(
  '/api/admin/users/:id/owntracks-config',
  requireAuth,
  requireAdmin,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const targetId = getParamId(req);
      const result = await pool.query<{ display_name: string; owntracks_token: string }>(
        'SELECT display_name, owntracks_token FROM users WHERE id = $1',
        [targetId]
      );
      const user = result.rows[0];
      if (!user) {
        res.status(404).json({ error: 'Compte introuvable.' });
        return;
      }
      const origin = getRequestOrigin(req);
      res.json(buildOwnTracksConfig(origin, user.owntracks_token, user.display_name));
    } catch (err) {
      next(err);
    }
  }
);

// ---------- Trips ----------
app.get('/api/trips', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await pool.query<{ data: Record<string, unknown> }>(
      'SELECT data FROM trips WHERE user_id = $1 ORDER BY updated_at DESC',
      [req.user!.id]
    );
    res.json({ trips: result.rows.map((r) => r.data) });
  } catch (err) {
    next(err);
  }
});

app.put('/api/trips/:id', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const tripId = getParamId(req);
    const body = req.body;
    if (!body || typeof body !== 'object' || body.id !== tripId) {
      res.status(400).json({ error: 'Données de voyage invalides.' });
      return;
    }

    const existing = await pool.query<{ user_id: string }>('SELECT user_id FROM trips WHERE id = $1', [
      tripId,
    ]);
    if (existing.rows.length > 0 && existing.rows[0].user_id !== req.user!.id) {
      res.status(403).json({ error: 'Ce voyage appartient à un autre compte.' });
      return;
    }

    const title = typeof body.title === 'string' ? body.title : '';
    const nowIso = new Date().toISOString();
    const createdAt = typeof body.createdAt === 'string' ? body.createdAt : nowIso;
    const updatedAt = typeof body.updatedAt === 'string' ? body.updatedAt : nowIso;

    await pool.query(
      `INSERT INTO trips (id, user_id, title, data, created_at, updated_at)
       VALUES ($1, $2, $3, $4::jsonb, $5, $6)
       ON CONFLICT (id) DO UPDATE SET
         title = EXCLUDED.title,
         data = EXCLUDED.data,
         updated_at = EXCLUDED.updated_at
       WHERE trips.user_id = EXCLUDED.user_id`,
      [tripId, req.user!.id, title, JSON.stringify(body), createdAt, updatedAt]
    );

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

app.delete('/api/trips/:id', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const tripId = getParamId(req);
    await pool.query('DELETE FROM trips WHERE id = $1 AND user_id = $2', [tripId, req.user!.id]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

app.post('/api/trips/bulk', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  const client = await pool.connect();
  try {
    const trips = Array.isArray(req.body?.trips) ? req.body.trips : null;
    const mode = req.body?.mode === 'replace' ? 'replace' : 'merge';
    if (!trips) {
      res.status(400).json({ error: 'Liste de voyages invalide.' });
      return;
    }

    await client.query('BEGIN');

    if (mode === 'replace') {
      await client.query('DELETE FROM trips WHERE user_id = $1', [req.user!.id]);
    }

    let imported = 0;
    const nowIso = new Date().toISOString();
    for (const rawTrip of trips) {
      if (!rawTrip || typeof rawTrip !== 'object' || typeof rawTrip.id !== 'string') continue;

      const existing = await client.query<{ user_id: string }>('SELECT user_id FROM trips WHERE id = $1', [
        rawTrip.id,
      ]);
      // Si un ID entre en collision avec un autre compte, on lui attribue un nouvel ID
      const tripId =
        existing.rows.length > 0 && existing.rows[0].user_id !== req.user!.id
          ? crypto.randomUUID()
          : rawTrip.id;
      const normalizedTrip = { ...rawTrip, id: tripId };
      const title = typeof normalizedTrip.title === 'string' ? normalizedTrip.title : '';
      const createdAt = typeof normalizedTrip.createdAt === 'string' ? normalizedTrip.createdAt : nowIso;
      const updatedAt = typeof normalizedTrip.updatedAt === 'string' ? normalizedTrip.updatedAt : nowIso;

      await client.query(
        `INSERT INTO trips (id, user_id, title, data, created_at, updated_at)
         VALUES ($1, $2, $3, $4::jsonb, $5, $6)
         ON CONFLICT (id) DO UPDATE SET
           title = EXCLUDED.title,
           data = EXCLUDED.data,
           updated_at = EXCLUDED.updated_at
         WHERE trips.user_id = EXCLUDED.user_id`,
        [tripId, req.user!.id, title, JSON.stringify(normalizedTrip), createdAt, updatedAt]
      );
      imported += 1;
    }

    await client.query('COMMIT');
    res.json({ ok: true, count: imported });
  } catch (err) {
    await client.query('ROLLBACK');
    next(err);
  } finally {
    client.release();
  }
});

// ---------- OwnTracks ----------
app.post('/api/owntracks/:token', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const token = Array.isArray(req.params.token) ? req.params.token[0] : req.params.token;
    if (!token) {
      res.status(200).json([]);
      return;
    }

    const userResult = await pool.query<{ id: string }>(
      'SELECT id FROM users WHERE owntracks_token = $1',
      [token]
    );
    const user = userResult.rows[0];
    if (!user) {
      res.status(200).json([]);
      return;
    }

    const events = Array.isArray(req.body) ? req.body : req.body ? [req.body] : [];
    for (const item of events) {
      if (!item || typeof item !== 'object' || item._type !== 'location') continue;

      const lat = Number(item.lat);
      const lng = Number(item.lon);
      const acc = item.acc !== undefined ? Number(item.acc) : null;
      const vel = item.vel !== undefined ? Number(item.vel) : null;
      const batt = item.batt !== undefined ? Math.round(Number(item.batt)) : null;
      const tid = typeof item.tid === 'string' ? item.tid.slice(0, 8) : null;
      const tst = Number(item.tst);
      const recordedAt =
        Number.isFinite(tst) && tst > 0 ? new Date(tst * 1000) : new Date();

      const validCoords =
        Number.isFinite(lat) &&
        Number.isFinite(lng) &&
        lat >= -90 &&
        lat <= 90 &&
        lng >= -180 &&
        lng <= 180;
      const goodAccuracy = acc === null || !Number.isFinite(acc) || acc <= 150;

      if (validCoords && goodAccuracy) {
        const dateStr = toParisDateStr(recordedAt);
        await pool.query(
          `INSERT INTO owntracks_points (user_id, recorded_at, date_str, lat, lng, acc, vel, batt, tid)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [
            user.id,
            recordedAt.toISOString(),
            dateStr,
            lat,
            lng,
            acc !== null && Number.isFinite(acc) ? acc : null,
            vel !== null && Number.isFinite(vel) ? vel : null,
            batt !== null && Number.isFinite(batt) ? batt : null,
            tid,
          ]
        );
      }
    }

    res.status(200).json([]);
  } catch (err) {
    next(err);
  }
});

app.get('/api/owntracks/days', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await pool.query<OwnTracksPointRow>(
      `SELECT recorded_at, date_str, lat, lng, acc, vel, batt, tid
       FROM owntracks_points
       WHERE user_id = $1
       ORDER BY recorded_at ASC`,
      [req.user!.id]
    );
    const days = buildOwnTracksDays(result.rows);
    res.json({ days, totalPoints: result.rows.length });
  } catch (err) {
    next(err);
  }
});

app.delete(
  '/api/owntracks/days/:date',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const dateStr = Array.isArray(req.params.date) ? req.params.date[0] : req.params.date;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
        res.status(400).json({ error: 'Format de date invalide (attendu : YYYY-MM-DD).' });
        return;
      }

      const result = await pool.query(
        'DELETE FROM owntracks_points WHERE user_id = $1 AND date_str = $2',
        [req.user!.id, dateStr]
      );
      res.json({ ok: true, deletedCount: result.rowCount ?? 0 });
    } catch (err) {
      next(err);
    }
  }
);

app.get('/api/owntracks/config', requireAuth, (req: Request, res: Response) => {
  const origin = getRequestOrigin(req);
  res.json(buildOwnTracksConfig(origin, req.user!.owntracksToken, req.user!.displayName));
});

// ---------- Erreurs API ----------
app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'Route API introuvable.' });
});

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error('[LorgaTrip Server Error]', err);
  res.status(500).json({ error: 'Erreur interne du serveur.' });
});

// ---------- Fichiers statiques + SPA fallback ----------
const distDir = path.resolve(__dirname, '..', 'dist');
app.use(express.static(distDir));
app.get('/{*splat}', (_req: Request, res: Response) => {
  res.sendFile(path.join(distDir, 'index.html'));
});

async function start(): Promise<void> {
  await initDb();
  await deleteExpiredSessions().catch(() => undefined);
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[LorgaTrip] Serveur démarré sur http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error('[LorgaTrip] Échec du démarrage :', err);
  process.exit(1);
});
