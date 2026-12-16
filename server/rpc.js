import { json } from './http.js';
import {
  sql, checkPasscode, dummyHash, newSession, sessionFor, endSession,
  listPireps, filePirep, reviewPirep, listAircraft, addAircraft, updateAircraft, deleteAircraft, assignAircraft, releaseAircraft
} from './core.js';

const COOKIE = 'fva_session';
const MAX_AGE = 60 * 60 * 24 * 30;

function tokenFrom(request) {
  const m = (request.headers.get('cookie') || '').match(new RegExp('(?:^|; )' + COOKIE + '=([^;]+)'));
  return m ? m[1] : '';
}
const setCookie = (v, age) => ({ 'Set-Cookie': `${COOKIE}=${v}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${age}` });

async function signIn(args) {
  const username = String(args.username || '').trim(), pass = String(args.passcode || '');
  if (!username || !pass) return json({ error: 'Enter your username and passcode.' }, 400);
  const q = sql();
  const rows = await q`SELECT id, passcode_hash, locked_until FROM pilots WHERE lower(username) = lower(${username})`;
  const p = rows[0];
  if (p && p.locked_until && new Date(p.locked_until) > new Date()) {
    return json({ error: 'Too many wrong attempts. Try again in 15 minutes.' }, 429);
  }
  const ok = await checkPasscode(pass, p ? p.passcode_hash : await dummyHash());
  if (!p || !ok) {
    if (p) {
      await q`UPDATE pilots SET failed_logins = failed_logins + 1,
        locked_until = CASE WHEN failed_logins + 1 >= 5 THEN now() + interval '15 minutes' ELSE locked_until END WHERE id = ${p.id}`;
    }
    return json({ error: 'Wrong username or passcode. New here? Use /register in Discord.' }, 401);
  }
  await q`UPDATE pilots SET failed_logins = 0, locked_until = NULL WHERE id = ${p.id}`;
  const token = await newSession(p.id);
  return json({ ok: true }, 200, setCookie(token, MAX_AGE));
}

export async function handleRpc(request) {
  if (request.method !== 'POST') return json({ error: 'Use POST.' }, 405);
  // JSON-only bodies: browsers can't send these cross-site without a CORS preflight, which blocks forged requests.
  if (!(request.headers.get('content-type') || '').includes('application/json')) return json({ error: 'Bad request.' }, 400);
  let body;
  try { body = await request.json(); } catch { return json({ error: 'Bad request.' }, 400); }
  const method = body && body.method, args = (body && body.args) || {};

  if (method === 'signIn') return signIn(args);

  const token = tokenFrom(request);
  const me = await sessionFor(token);
  if (method === 'session') return json({ session: me ? { username: me.username, staff: me.staff } : null });
  if (method === 'signOut') { await endSession(token); return json({ ok: true }, 200, setCookie('', 0)); }
  if (!me) return json({ error: 'Please sign in.' }, 401);

  if (method === 'getPilot') {
    const r = await sql()`SELECT id, ap, lc, licence, is_staff AS staff FROM pilots WHERE id = ${me.id}`;
    return json({ pilot: r[0] });
  }
  if (method === 'listPireps') return json({ pireps: await listPireps(me.id) });
  if (method === 'listAircraft') return json({ aircraft: await listAircraft() });
  if (method === 'assignAircraft') { const r = await assignAircraft(args.registration, me.id); return r.error ? json({error:r.error},409) : json(r); }
  if (method === 'releaseAircraft') { const r = await releaseAircraft(args.registration, me.id); return r.error ? json({error:r.error},400) : json(r); }
  if (method === 'addAircraft' || method === 'updateAircraft' || method === 'deleteAircraft') {
    if (!me.staff) return json({ error: 'Administrator only.' }, 403);
    const r = method === 'addAircraft' ? await addAircraft(args) : method === 'updateAircraft' ? await updateAircraft(args) : await deleteAircraft(args.id);
    return r.error ? json({error:r.error},400) : json(r);
  }
  if (method === 'createPirep') {
    const r = await filePirep(me.id, args, 'web');
    return r.error ? json({ error: r.error }, 400) : json({ pirep: r.pirep });
  }
  if (method === 'reviewPirep') {
    if (!me.staff) return json({ error: 'Staff only.' }, 403);
    const r = await reviewPirep(args.id, args.status, me.username);
    return r.error ? json({ error: r.error }, 400) : json({ ok: true });
  }
  return json({ error: 'Unknown method.' }, 400);
}
