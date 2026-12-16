(function () {
  var F = window.FVA;
  var $ = function (s) { return document.querySelector(s); };
  var $$ = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };
  var root = document.documentElement;
  var star = '<svg><use href="#i-star"/></svg>', coin = '<svg><use href="#i-lc"/></svg>';
  var mult = 1; // AP multiplier of the current rank (Sovereign 1.2×, Luminary 1.5×)
  var canReview = false; // staff accounts see Approve / Reject in the Logbook

  // UTC clock
  var clock = $('#t');
  function tick() {
    var d = new Date(), p = function (n) { return String(n).padStart(2, '0'); };
    clock.textContent = p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()) + ':' + p(d.getUTCSeconds());
  }
  tick(); setInterval(tick, 1000);

  // Hide the clock only when the name pill leaves no room for it
  function fit() {
    var b = document.body; b.classList.remove('no-clock');
    var c = $('.clock'), i = $('.icons');
    if (c.offsetParent && c.getBoundingClientRect().right > i.getBoundingClientRect().left - 4) b.classList.add('no-clock');
  }
  addEventListener('resize', fit);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);

  // Theme (saved in this browser)
  try { var saved = localStorage.getItem('fva-theme'); if (saved) root.setAttribute('data-theme', saved); } catch (e) {}
  $('#mode').addEventListener('click', function () {
    var cur = root.getAttribute('data-theme');
    var dark = cur ? cur === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
    var next = dark ? 'light' : 'dark';
    root.setAttribute('data-theme', next);
    try { localStorage.setItem('fva-theme', next); } catch (e) {}
  });

  function set(sel, v) { $$(sel).forEach(function (e) { e.textContent = v; }); }
  function dur(m) { return Math.floor(m / 60) + 'h ' + String(m % 60).padStart(2, '0') + 'm'; }
  function num(n) { return n.toLocaleString('en-US'); }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function idx(list, key, v) { var i = 0; list.forEach(function (x, j) { if (v >= x[key]) i = j; }); return i; }
  function longDate(iso) { return new Date(iso + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }); }

  // Rank ladder, licences and tiers
  function ladder(ri) {
    $('#ladder').innerHTML = F.ranks.map(function (r, i) {
      var pills = '<span class="pill">' + num(r.hours) + 'h+</span>' + (i === ri ? '<span class="pill here">You are here</span>' : '') +
        (r.exclusive ? '<span class="pill ex">Exclusive</span>' : '') + (r.mult ? '<span class="pill mu">' + r.mult + '× AP</span>' : '');
      var stripes = ''; for (var k = 0; k <= i; k++) stripes += '<i></i>';
      return '<article class="rk' + (i === ri ? ' on' : '') + '"><div class="ins"><div>' + stripes + '</div><b>' + (i + 1) + '</b></div>' +
        '<div class="rt"><div class="rh"><h3>' + r.name + '</h3>' + pills + '</div><p>' + r.blurb + '</p><ul>' +
        r.perks.map(function (p) { return '<li>' + p + '</li>'; }).join('') + '</ul></div></article>';
    }).join('');
    $('#lic').innerHTML = F.licences.map(function (l) {
      return '<div class="li"><b>' + l.name + '</b><span>' + num(l.ap) + ' AP</span><small>' + l.note + '</small></div>';
    }).join('');
    $('#tiers').innerHTML = F.tiers.map(function (t) {
      return '<div class="li t"><i style="background:' + t.color + '"></i><b>' + t.name + '</b><span>' + num(t.ap) + '+ AP</span></div>';
    }).join('');
  }

  // Logbook
  var TYPES = { casual: 'Casual', career: 'Career', cargo: 'Cargo' };
  function logbook(rows) {
    $('#lg').innerHTML = rows.length ? rows.map(function (p) {
      var ok = p.status === 'approved';
      var pts = ok && p.ap ? star + num(p.ap) : ok && p.lc ? coin + num(p.lc) + ' LC' : '—';
      var rv = p.status === 'pending' ? 'Awaiting review' : (ok ? 'Approved' : 'Rejected') + ' by ' + esc(p.reviewer);
      var demo = canReview && p.status === 'pending'
        ? '<div class="demo">Staff review: <button data-rv="approved" data-id="' + esc(p.id) + '">Approve</button><button data-rv="rejected" data-id="' + esc(p.id) + '">Reject</button></div>' : '';
      return '<div class="lg"><div><div class="rt2">' + esc(p.dep) + ' → ' + esc(p.arr) + '</div><div class="mt">' + esc(p.flightNo) + ' · ' + longDate(p.date) +
        ' · ' + esc(p.time) + 'Z · ' + TYPES[p.type] + '</div><div class="rv">' + rv + '</div>' + demo + '</div><div class="pts">' + pts +
        '</div><span class="st ' + p.status + '">' + p.status + '</span></div>';
    }).join('') : '<div class="empty">No flights logged yet. <a href="#file-pirep">File your first PIREP</a></div>';
  }
  $('#lg').addEventListener('click', async function (e) {
    var b = e.target.closest('[data-rv]'); if (!b) return;
    var res = await DB.reviewPirep(b.dataset.id, b.dataset.rv);
    if (!res.ok) { toast(res.error); return; }
    await render(); toast('PIREP ' + b.dataset.rv);
  });

  // Dashboard values
  async function render() {
    var got = await Promise.all([DB.getPilot(), DB.listPireps(), DB.session()]), pilot = got[0], list = got[1], sess = got[2];
    canReview = !!pilot.staff;
    var approved = list.filter(function (p) { return p.status === 'approved'; });
    var total = approved.reduce(function (a, p) { return a + p.minutes; }, 0); // only approved reports count
    var ri = idx(F.ranks, 'hours', total / 60), cur = F.ranks[ri], next = F.ranks[ri + 1];
    var ti = idx(F.tiers, 'ap', pilot.ap), tier = F.tiers[ti], nt = F.tiers[ti + 1];
    mult = cur.mult || 1;
    set('.v-ap', num(pilot.ap)); set('.v-lc', num(pilot.lc)); set('.v-name', (sess && sess.username) || 'Pilot'); fit();
    set('.v-rank', cur.name); set('.v-rankn', ri + 1); set('.v-tier', tier.name);
    set('.v-lic', pilot.licence || 'None licence');
    $('#nt').textContent = nt ? num(nt.ap - pilot.ap) + ' AP to ' + nt.name : 'Top tier reached';
    set('.v-time', dur(total)); set('.v-count', list.length);
    if (next) {
      var left = Math.max(0, Math.floor((next.hours * 60 - total) / 60)), done = total - cur.hours * 60;
      $('#rr').innerHTML = left + 'h to <b>' + next.name + '</b>';
      set('.v-next', next.name); set('.v-togo', left + 'h to go');
      $('#rb').style.width = done > 0 ? Math.max(1, Math.min(100, done / ((next.hours - cur.hours) * 60) * 100)) + '%' : '0';
    } else {
      $('#rr').innerHTML = '<b>Max rank</b>'; set('.v-next', 'Max rank'); set('.v-togo', ''); $('#rb').style.width = '100%';
    }
    var rows = list.slice().sort(function (a, b) { return (a.date + a.time) < (b.date + b.time) ? 1 : -1; });
    if (rows[0]) {
      var days = Math.round((Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate()) - Date.parse(rows[0].date + 'T00:00:00Z')) / 864e5);
      set('.v-ago', days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : days + ' days ago'); set('.v-date', longDate(rows[0].date));
    } else { set('.v-ago', 'None yet'); set('.v-date', 'File your first PIREP'); }
    logbook(rows); ladder(ri);
    estimate();
  }

  // File a PIREP: form and estimated reward
  var fp = $('#fp');
  var v = function (n) { return fp.elements[n].value; };
  async function loadAircraftOptions() { var fleet = await DB.listAircraft(); $('[name=aircraft]').innerHTML = '<option value="">Select aircraft…</option>' + fleet.map(function(a){return '<option value="'+esc(a.registration)+'">'+esc(a.registration+' · '+a.model)+'</option>';}).join(''); }
  loadAircraftOptions();
  var NOTES = {
    casual: 'Casual mode builds rank hours only — no Aurora Points, Logistic Coins or on-time bonus. Switch the flight type to Career or Cargo to earn rewards.',
    career: 'Career mode earns Aurora Points by haul length once your report is approved. Filing on time adds a flat haul bonus.',
    cargo: 'Cargo mode builds rank hours and pays Logistic Coins after review.'
  };
  function estimate() {
    var type = v('type'), min = (+v('h') || 0) * 60 + (+v('m') || 0), ap = 0, big = 'Flight time only', sub = '— · Casual mode', apT = '—', lcT = '—';
    if (type === 'career') {
      sub = '— · Career mode'; big = 'Enter flight time';
      if (min > 0) {
        var hl = F.points.haul.filter(function (x) { return min / 60 < x.max; })[0]; // Short <2h, Medium 2–6h, Long 6–15h, Ultra-long 15h+
        var spot = F.points.spotlight.indexOf(v('dep').toUpperCase() + '-' + v('arr').toUpperCase()) >= 0 ? 2 : 1; // spotlight sectors pay 2×
        ap = Math.round((hl.ap + hl.bonus) * spot * mult); // on-time bonus assumed; the real on-time rule comes from the database
        big = star + num(ap) + ' AP'; apT = star + num(ap);
        sub = hl.name + ' haul · Career mode' + (hl.bonus ? ' · includes +' + hl.bonus + ' on-time bonus' : '') + (spot > 1 ? ' · Spotlight 2×' : '');
      }
    } else if (type === 'cargo') { big = 'Logistic Coins after review'; sub = '— · Cargo mode'; lcT = 'After review'; }
    $('#rwb').innerHTML = big; $('#rws').textContent = sub; $('#rwa').innerHTML = apT; $('#rwl').textContent = lcT;
    $('#rwt').textContent = min > 0 ? dur(min) : '—'; $('#fnote').textContent = NOTES[type];
    return { type: type, min: min, ap: ap };
  }
  fp.addEventListener('input', estimate);
  fp.addEventListener('submit', async function (e) {
    e.preventDefault();
    var r = estimate();
    if (r.min < 1) { $('#perr').textContent = 'Enter the flight time (hours and minutes).'; return; }
    $('#perr').textContent = '';
    var go = $('.fpgo'); go.disabled = true;
    var res = await DB.createPirep({ // the server works out points and the filing time itself
      flightNo: v('flightNo').trim(), dep: v('dep').trim(), arr: v('arr').trim(), aircraft: v('aircraft'),
      minutes: r.min, type: r.type, fuel: +v('fuel') || 0, remarks: v('remarks').trim()
    });
    go.disabled = false;
    if (!res.ok) { $('#perr').textContent = res.error; return; }
    fp.reset(); await render(); location.hash = '#logbook'; toast('PIREP submitted');
  });

  // Live aircraft fleet
  async function renderFleet() {
    var me = await DB.getPilot(), rows = await DB.listAircraft();
    $('#fleet-admin').hidden = !me.staff;
    $('#fleet-list').innerHTML = rows.length ? rows.map(function(a){
      var mine = String(a.assigned_pilot_id) === String(me.id);
      var state = a.status === 'FERRY' ? 'FERRY 1.5×' : a.status;
      var actions = me.staff ? '<div class="fleet-line"></div><div class="fleet-assigned"><span>Admin controls</span><span><button class="fleet-edit" data-edit="'+esc(a.id)+'">Edit</button> <button class="fleet-delete" data-delete="'+esc(a.id)+'">Delete</button></span></div>' : '';
      var assignment = a.assigned_to ? '<div class="fleet-assigned"><span>Assigned · <strong>'+esc(a.assigned_to)+'</strong></span>'+(mine?'<button class="fleet-release" data-release="'+esc(a.registration)+'">Release</button>':'')+'</div>' : '<button class="fleet-action" data-assign="'+esc(a.registration)+'" '+(['MAINTENANCE','IN FLIGHT'].indexOf(a.status)>=0?'disabled':'')+'>Assign to me</button>';
      return '<article class="fleet-card"><div class="fleet-head"><span class="fleet-reg">'+esc(a.registration)+'</span><span class="fleet-state '+(a.status==='FERRY'?'ferry':a.status==='MAINTENANCE'?'maintenance':'')+'">'+esc(state)+'</span></div><div class="fleet-model">'+esc(a.model)+'</div><div class="fleet-meta">Currently at<strong>'+esc(a.location)+'</strong></div><div class="fleet-line"></div>'+assignment+actions+'</article>';
    }).join('') : '<div class="empty">No aircraft have been added yet. An administrator must add aircraft to the fleet first.</div>';
    await loadAircraftOptions();
  }
  $('#fleet-list').addEventListener('click', async function(e){
    var b=e.target.closest('button'); if(!b)return; var res;
    if(b.dataset.assign) res=await DB.assignAircraft(b.dataset.assign);
    else if(b.dataset.release) res=await DB.releaseAircraft(b.dataset.release);
    else if(b.dataset.delete && confirm('Delete this aircraft from the fleet?')) res=await DB.deleteAircraft(b.dataset.delete);
    else if(b.dataset.edit){ var row=(await DB.listAircraft()).find(function(x){return x.id===b.dataset.edit}); if(!row)return; var reg=prompt('Registration',row.registration); if(reg===null)return; var model=prompt('Aircraft model',row.model); if(model===null)return; var loc=prompt('Current location',row.location); if(loc===null)return; var status=prompt('Status: AT HUB, FERRY, IN FLIGHT, MAINTENANCE',row.status); if(status===null)return; res=await DB.updateAircraft({id:row.id,registration:reg,model:model,location:loc,status:status}); }
    if(res){ if(!res.ok)toast(res.error); else toast('Fleet updated'); await renderFleet(); }
  });
  $('#aircraft-form').addEventListener('submit',async function(e){e.preventDefault();var f=e.currentTarget,err=$('#fleet-error'),btn=f.querySelector('button');err.textContent='';btn.disabled=true;var res=await DB.addAircraft({registration:f.registration.value,model:f.model.value,location:f.location.value,status:f.status.value});btn.disabled=false;if(!res.ok){err.textContent=res.error;return;}f.reset();toast('Aircraft added');await renderFleet();});

  // Glass menu
  var menu = $('#menu'), scrim = $('#scrim');
  function show(on) {
    menu.classList.toggle('on', on); scrim.classList.toggle('on', on);
    ['#mb', '#u'].forEach(function (s) { $(s).setAttribute('aria-expanded', on); });
  }
  function toggleMenu() { show(!menu.classList.contains('on')); }
  $('#mb').addEventListener('click', toggleMenu);
  $('#u').addEventListener('click', toggleMenu);
  scrim.addEventListener('click', function () { show(false); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') show(false); });
  $$('[data-pirep]').forEach(function (b) { b.addEventListener('click', function () { location.hash = '#file-pirep'; }); });
  var tm;
  function toast(msg) {
    var e = $('#toast'); e.textContent = msg; e.classList.add('on');
    clearTimeout(tm); tm = setTimeout(function () { e.classList.remove('on'); }, 2200);
  }
  $$('[data-soon]').forEach(function (a) {
    a.addEventListener('click', function (e) { e.preventDefault(); show(false); toast('Coming soon'); });
  });
  $('#out').addEventListener('click', async function () { await DB.signOut(); show(false); location.hash = '#login'; });

  // Sign-in
  $('#lf').addEventListener('submit', async function (e) {
    e.preventDefault();
    var f = e.target, btn = f.querySelector('.go'); btn.disabled = true;
    var r = await DB.signIn(f.user.value, f.pass.value);
    btn.disabled = false;
    if (!r.ok) { $('#lerr').textContent = r.error; return; }
    f.reset(); $('#lerr').textContent = ''; location.hash = '#dashboard';
  });

  // Routes: #login, #dashboard, #ranks, #logbook, #file-pirep
  var views = ['login', 'dashboard', 'ranks', 'logbook', 'file-pirep', 'fleet'];
  async function route() {
    var h = (location.hash || '').slice(1), s = await DB.session();
    if (views.indexOf(h) < 0) h = s ? 'dashboard' : 'login';
    if (!s && h !== 'login') { location.replace('#login'); return; }
    if (s && h === 'login') { location.replace('#dashboard'); return; }
    views.forEach(function (n) { $('#v-' + n).hidden = n !== h; });
    document.body.classList.toggle('is-login', h === 'login'); fit();
    $$('.nav a[data-v]').forEach(function (a) { a.classList.toggle('on', a.dataset.v === h); });
    show(false); scrollTo(0, 0);
    if (h !== 'login') render();
    if (h === 'fleet') renderFleet();
  }
  addEventListener('hashchange', route);

  // Scroll progress line under the header
  var prog = $('#prog');
  addEventListener('scroll', function () {
    var h = root.scrollHeight - innerHeight;
    prog.style.width = (h > 0 ? scrollY / h * 100 : 0) + '%';
  }, { passive: true });

  route();
})();
