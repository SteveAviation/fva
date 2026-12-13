import { timingSafeEqual } from 'node:crypto';
import { json } from './http.js';
import { sql } from './core.js';
import { SCHEMA } from './schema.js';
import { commandList } from './discord.js';

const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y); };

// Open /api/setup?key=<SETUP_KEY> once after deploying: creates the tables and registers the slash commands.
export async function handleSetup(request, url) {
  if (!process.env.SETUP_KEY) return json({ error: 'Not found.' }, 404); // disabled unless SETUP_KEY is set
  if (!same(url.searchParams.get('key') || '', process.env.SETUP_KEY)) return json({ error: 'Wrong key.' }, 403);
  const out = {};
  const q = sql();
  for (const stmt of SCHEMA) await q.query(stmt);
  out.database = 'tables ready';
  const { DISCORD_APP_ID, DISCORD_BOT_TOKEN } = process.env;
  if (!DISCORD_APP_ID || !DISCORD_BOT_TOKEN) {
    out.discord = 'skipped: set DISCORD_APP_ID and DISCORD_BOT_TOKEN, then open this page again';
  } else {
    const res = await fetch(`https://discord.com/api/v10/applications/${DISCORD_APP_ID}/commands`, {
      method: 'PUT',
      headers: { Authorization: 'Bot ' + DISCORD_BOT_TOKEN, 'Content-Type': 'application/json' },
      body: JSON.stringify(commandList())
    });
    out.discord = res.ok ? 'commands registered: ' + (await res.json()).map((c) => '/' + c.name).join(', ') : 'Discord said ' + res.status + ': ' + (await res.text()).slice(0, 300);
  }
  return json(out);
}
