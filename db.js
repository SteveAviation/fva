// Data layer. Every function talks to the server (/api/rpc), which holds the Neon database.
// No database address or key ever appears here: those live in Vercel environment variables.
(function () {
  async function call(method, args) {
    var res;
    try {
      res = await fetch('/api/rpc', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ method: method, args: args || {} })
      });
    } catch (e) { return { status: 0, data: { error: 'Cannot reach the server. Check your connection.' } }; }
    var data = null;
    try { data = await res.json(); } catch (e) {}
    if (res.status === 401 && method !== 'signIn' && method !== 'session' && location.hash !== '#login') location.hash = '#login';
    return { status: res.status, data: data || { error: 'The server did not answer. Is the site deployed with its /api folder?' } };
  }
  var emptyPilot = { id: null, ap: 0, lc: 0, licence: null, staff: false };

  window.DB = {
    // Accounts are created with /register in Discord; the website only signs in.
    signIn: async function (username, passcode) {
      username = (username || '').trim();
      if (!username || !passcode) return { ok: false, error: 'Enter your username and passcode.' };
      var r = await call('signIn', { username: username, passcode: passcode });
      return r.status === 200 ? { ok: true } : { ok: false, error: r.data.error };
    },
    session: async function () { var r = await call('session'); return r.status === 200 ? r.data.session : null; },
    signOut: async function () { await call('signOut'); },
    getPilot: async function () { var r = await call('getPilot'); return r.status === 200 ? r.data.pilot : emptyPilot; },
    listPireps: async function () { var r = await call('listPireps'); return r.status === 200 ? r.data.pireps : []; },
    createPirep: async function (p) {
      var r = await call('createPirep', p);
      return r.status === 200 ? { ok: true, pirep: r.data.pirep } : { ok: false, error: r.data.error };
    },
    // Staff only; the server checks it. Approving credits the report's AP and LC to the pilot.
    reviewPirep: async function (id, status) {
      var r = await call('reviewPirep', { id: id, status: status });
      return r.status === 200 ? { ok: true } : { ok: false, error: r.data.error };
    }
  };
})();
