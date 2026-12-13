// One function serves every endpoint (vercel.json rewrites /api/rpc, /api/discord and /api/setup here).
import { json } from '../server/http.js';
import { handleRpc } from '../server/rpc.js';
import { handleDiscord } from '../server/discord.js';
import { handleSetup } from '../server/setup.js';

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const route = url.searchParams.get('route') || url.pathname.replace(/^\/api\/?/, '');
    try {
      if (route === 'rpc') return await handleRpc(request);
      if (route === 'discord') return await handleDiscord(request);
      if (route === 'setup') return await handleSetup(request, url);
    } catch (e) {
      console.error(e);
      return json({ error: 'Server error. Check the Vercel function logs.' }, 500);
    }
    return json({ error: 'Not found.' }, 404);
  }
};
