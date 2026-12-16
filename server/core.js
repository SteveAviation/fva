import { neon } from '@neondatabase/serverless';
import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { cleanPirep, reward } from './game.js';

const scryptAsync = promisify(scrypt);
let _sql;
// The connection string only ever comes from the DATABASE_URL environment variable.
export function sql() {
  if (!_sql) {
    if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');
    _sql = neon(process.env.DATABASE_URL);
  }
  return _sql;
}

// ---- passcodes ----
export async function hashPasscode(p) {
  const salt = randomBytes(16);
  const key = await scryptAsync(p, salt, 64);
  return 's1:' + salt.toString('hex') + ':' + key.toString('hex');
}
export async function checkPasscode(p, stored) {
  const parts = String(stored).split(':');
  if (parts.length !== 3 || parts[0] !== 's1') return false;
  const key = await scryptAsync(p, Buffer.from(parts[1], 'hex'), 64);
  const want = Buffer.from(parts[2], 'hex');
  return want.length === key.length && timingSafeEqual(key, want);
}
let _dummy;
export function dummyHash() { return (_dummy ||= hashPasscode('not-a-real-passcode')); }

// ---- validation ----
export function checkUsername(u) {
  return /^[A-Za-z0-9_.-]{3,20}$/.test(u) ? null : 'Username must be 3-20 characters: letters, numbers, _ . -';
}
export function checkPasscodeRule(p) {
  return p.length >= 6 && p.length <= 64 ? null : 'Passcode must be 6-64 characters.';
}

// ---- pilots ----
export async function pilotByDiscord(discordId) {
  const r = await sql()`SELECT id, username, ap, lc, is_staff FROM pilots WHERE discord_id = ${discordId}`;
  return r[0] || null;
}

export async function createPilot(discordId, username, passcode) {
  const bad = checkUsername(username) || checkPasscodeRule(passcode);
  if (bad) return { error: bad };
  const q = sql();
  const taken = await q`SELECT 1 FROM pilots WHERE lower(username) = lower(${username})`;
  if (taken.length) return { error: 'That username is already taken.' };
  const h = await hashPasscode(passcode);
  try {
    const r = await q`INSERT INTO pilots (username, discord_id, passcode_hash) VALUES (${username}, ${discordId}, ${h}) RETURNING id, username`;
    return { pilot: r[0] };
  } catch (e) {
    if (e && e.code === '23505') return { error: 'That username or Discord account is already registered.' };
    throw e;
  }
}

export async function setPasscode(pilotId, passcode) {
  const bad = checkPasscodeRule(passcode);
  if (bad) return { error: bad };
  const h = await hashPasscode(passcode);
  await sql()`UPDATE pilots SET passcode_hash = ${h}, failed_logins = 0, locked_until = NULL WHERE id = ${pilotId}`;
  await sql()`DELETE FROM sessions WHERE pilot_id = ${pilotId}`;
  return { ok: true };
}

// ---- PIREPs ----
const PIREP_COLS = `id::text AS id, flight_no AS "flightNo", dep, arr, aircraft, minutes, type, fuel, event, remarks, ap, lc, status, reviewer,
  to_char(filed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS date, to_char(filed_at AT TIME ZONE 'UTC', 'HH24:MI') AS time`;

export async function listPireps(pilotId, limit = 500) {
  return sql().query(`SELECT ${PIREP_COLS} FROM pireps WHERE pilot_id = $1 ORDER BY filed_at DESC LIMIT $2`, [pilotId, limit]);
}

// Points are always worked out here, never trusted from the browser or the bot.
export async function filePirep(pilotId, input, source) {
  const c = cleanPirep(input);
  if (c.error) return { error: c.error };
  const p = c.value, q = sql();
  const aircraftRow = await q`SELECT id FROM aircraft WHERE lower(registration) = lower(${p.aircraft}) OR lower(model) = lower(${p.aircraft}) LIMIT 1`;
  if (!aircraftRow.length) return { error: 'This aircraft is not in the active fleet. Ask an administrator to add it first.' };
  const t = await q`SELECT COALESCE(SUM(minutes), 0)::int AS m FROM pireps WHERE pilot_id = ${pilotId} AND status = 'approved'`;
  const rw = reward({ type: p.type, minutes: p.minutes, dep: p.dep, arr: p.arr, approvedMinutes: t[0].m });
  const r = await q.query(
    `INSERT INTO pireps (pilot_id, flight_no, dep, arr, aircraft, minutes, type, fuel, event, remarks, ap, lc, source)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING ${PIREP_COLS}`,
    [pilotId, p.flightNo, p.dep, p.arr, p.aircraft, p.minutes, p.type, p.fuel, p.event, p.remarks, rw.ap, rw.lc, source]
  );
  return { pirep: r[0] };
}

// Staff only (checked by the caller). Approving credits AP/LC in the same statement.
export async function reviewPirep(id, status, reviewer) {
  if (!/^\d{1,18}$/.test(String(id))) return { error: 'Unknown PIREP.' };
  if (status !== 'approved' && status !== 'rejected') return { error: 'Status must be approved or rejected.' };
  const r = await sql()`
    WITH upd AS (
      UPDATE pireps SET status = ${status}, reviewer = ${reviewer}, reviewed_at = now()
      WHERE id = ${String(id)}::bigint AND status = 'pending'
      RETURNING pilot_id, ap, lc, status
    ), cred AS (
      UPDATE pilots SET ap = pilots.ap + upd.ap, lc = pilots.lc + upd.lc
      FROM upd WHERE pilots.id = upd.pilot_id AND upd.status = 'approved'
      RETURNING pilots.id
    )
    SELECT status FROM upd`;
  return r.length ? { ok: true } : { error: 'That PIREP was not found or is already reviewed.' };
}

// ---- sessions ----
const sha = (s) => createHash('sha256').update(s).digest('hex');
export async function newSession(pilotId) {
  const token = randomBytes(32).toString('base64url');
  await sql()`DELETE FROM sessions WHERE expires_at < now()`;
  await sql()`INSERT INTO sessions (token_hash, pilot_id, expires_at) VALUES (${sha(token)}, ${pilotId}, now() + interval '30 days')`;
  return token;
}
export async function sessionFor(token) {
  if (!token) return null;
  const r = await sql()`SELECT p.id, p.username, p.is_staff AS staff FROM sessions s JOIN pilots p ON p.id = s.pilot_id WHERE s.token_hash = ${sha(token)} AND s.expires_at > now()`;
  return r[0] || null;
}
export async function endSession(token) {
  if (token) await sql()`DELETE FROM sessions WHERE token_hash = ${sha(token)}`;
}

// ---- fleet management ----
export async function listAircraft() {
  return sql().query(`SELECT a.id::text AS id, a.registration, a.model, a.location, a.status,
    p.username AS assigned_to, a.assigned_pilot_id::text AS assigned_pilot_id
    FROM aircraft a LEFT JOIN pilots p ON p.id = a.assigned_pilot_id ORDER BY a.registration ASC`);
}
export async function addAircraft(input) {
  const registration = String(input.registration || '').trim().toUpperCase();
  const model = String(input.model || '').trim();
  const location = String(input.location || 'Unknown').trim().toUpperCase();
  const status = String(input.status || 'AT HUB').toUpperCase();
  if (!/^[A-Z0-9-]{2,12}$/.test(registration)) return { error: 'Registration must be 2-12 letters, numbers or hyphens.' };
  if (!model || model.length > 80) return { error: 'Enter an aircraft model (max 80 characters).' };
  if (!location || location.length > 80) return { error: 'Enter a current location (max 80 characters).' };
  if (!['AT HUB','FERRY','IN FLIGHT','MAINTENANCE'].includes(status)) return { error: 'Invalid aircraft status.' };
  try {
    const rows = await sql()`INSERT INTO aircraft (registration, model, location, status) VALUES (${registration}, ${model}, ${location}, ${status}) RETURNING id::text AS id, registration, model, location, status`;
    return { aircraft: rows[0] };
  } catch (e) { if (e && e.code === '23505') return { error: 'That registration already exists.' }; throw e; }
}
export async function updateAircraft(input) {
  const id = String(input.id || '');
  const registration = String(input.registration || '').trim().toUpperCase();
  const model = String(input.model || '').trim();
  const location = String(input.location || '').trim().toUpperCase();
  const status = String(input.status || '').toUpperCase();
  if (!/^\d{1,18}$/.test(id) || !/^[A-Z0-9-]{2,12}$/.test(registration) || !model || model.length > 80 || !location || location.length > 80 || !['AT HUB','FERRY','IN FLIGHT','MAINTENANCE'].includes(status)) return { error: 'Check the aircraft details and try again.' };
  try { const rows = await sql()`UPDATE aircraft SET registration=${registration}, model=${model}, location=${location}, status=${status}, updated_at=now() WHERE id=${id} RETURNING id::text AS id`; return rows.length ? { ok:true } : { error:'Aircraft not found.' }; }
  catch(e) { if(e && e.code==='23505') return {error:'That registration already exists.'}; throw e; }
}
export async function deleteAircraft(id) {
  if (!/^\d{1,18}$/.test(String(id))) return { error:'Aircraft not found.' };
  const rows = await sql()`DELETE FROM aircraft WHERE id=${String(id)} RETURNING id`;
  return rows.length ? {ok:true} : {error:'Aircraft not found.'};
}
export async function assignAircraft(registration, pilotId) {
  const rows = await sql()`UPDATE aircraft SET assigned_pilot_id=${pilotId}, updated_at=now() WHERE lower(registration)=lower(${String(registration).trim()}) AND assigned_pilot_id IS NULL AND status IN ('AT HUB','FERRY') RETURNING registration`;
  return rows.length ? {ok:true, registration:rows[0].registration} : {error:'Aircraft is unavailable or already assigned.'};
}
export async function releaseAircraft(registration, pilotId) {
  const rows = await sql()`UPDATE aircraft SET assigned_pilot_id=NULL, updated_at=now() WHERE lower(registration)=lower(${String(registration).trim()}) AND assigned_pilot_id=${pilotId} RETURNING registration`;
  return rows.length ? {ok:true, registration:rows[0].registration} : {error:'You do not hold this aircraft.'};
}
