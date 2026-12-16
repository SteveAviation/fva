import { verify, createPublicKey } from 'node:crypto';
import { json } from './http.js';
import { pilotByDiscord, createPilot, setPasscode, filePirep, listPireps, listAircraft, addAircraft, assignAircraft, releaseAircraft } from './core.js';
import { rules, dur } from './game.js';

// ---- signature check (Discord rejects the endpoint if this is wrong) ----
const SPKI = Buffer.from('302a300506032b6570032100', 'hex'); // Ed25519 public key wrapper
function validSignature(request, raw) {
  try {
    const sig = request.headers.get('x-signature-ed25519'), ts = request.headers.get('x-signature-timestamp');
    if (!sig || !ts || !process.env.DISCORD_PUBLIC_KEY) return false;
    if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false;
    const key = createPublicKey({ key: Buffer.concat([SPKI, Buffer.from(process.env.DISCORD_PUBLIC_KEY, 'hex')]), format: 'der', type: 'spki' });
    return verify(null, Buffer.from(ts + raw), key, Buffer.from(sig, 'hex'));
  } catch { return false; }
}

// ---- reply helpers ----
const say = (content) => ({ type: 4, data: { content, flags: 64, allowed_mentions: { parse: [] } } }); // private account actions
const sayPublic = (content) => ({ type: 4, data: { content, allowed_mentions: { parse: [] } } }); // public fleet actions
const field = (id, label, min, max, description) => ({
  type: 18, label, description,
  component: { type: 4, custom_id: id, style: 1, min_length: min, max_length: max, required: true }
});
const modal = (id, title, fields) => ({ type: 9, data: { custom_id: id, title, components: fields } });

// Collects {custom_id: value} from a modal submit, whatever nesting Discord uses.
function modalValues(components, out = {}) {
  for (const c of components || []) {
    if (c.custom_id && typeof c.value === 'string') out[c.custom_id] = c.value;
    if (c.component) modalValues([c.component], out);
    if (c.components) modalValues(c.components, out);
  }
  return out;
}
const opts = (data) => Object.fromEntries((data.options || []).map((o) => [o.name, o.value]));
const where = () => {
  const url = process.env.SITE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? 'https://' + process.env.VERCEL_PROJECT_PRODUCTION_URL : '');
  return url ? ' Sign in at ' + url : '';
};

async function onCommand(body, userId) {
  const name = body.data.name;
  const pilot = await pilotByDiscord(userId);

  if (name === 'register') {
    if (pilot) return say(`You are already registered as **${pilot.username}**. Use /passcode if you forgot your passcode.`);
    return modal('register', 'Register for the crew centre', [
      field('username', 'Username', 3, 20, 'Your Infinite Flight Community username'),
      field('passcode', 'Passcode', 6, 64, 'Used to sign in on the website. Only you can see this box.')
    ]);
  }
  if (name === 'fleet') { const rows=await listAircraft(); return sayPublic(rows.length ? '**Aircraft Fleet**\n'+rows.map(a=>'**'+a.registration+'** · '+a.model+' · '+a.location+' · '+a.status+(a.assigned_to?' · Assigned: '+a.assigned_to:' · Available')).join('\n') : 'The fleet is currently empty. An administrator must add aircraft first.'); }
  if (!pilot) return say('You do not have an account yet. Run **/register** first.');

  if (name === 'aircraft-add') { if(!pilot.is_staff) return sayPublic('Administrator permission required.'); const o=opts(body.data); const r=await addAircraft({registration:o.registration,model:o.model,location:o.location,status:o.status||'AT HUB'}); return sayPublic(r.error?'Could not add aircraft: '+r.error:'Aircraft **'+r.aircraft.registration+'** added to the fleet.'); }
  if (name === 'aircraft-assign') { const o=opts(body.data); const r=await assignAircraft(o.registration,pilot.id); return sayPublic(r.error?r.error:'**'+r.registration+'** has been assigned to **'+pilot.username+'**.'); }
  if (name === 'aircraft-release') { const o=opts(body.data); const r=await releaseAircraft(o.registration,pilot.id); return sayPublic(r.error?r.error:'**'+r.registration+'** has been released by **'+pilot.username+'**.'); }

  if (name === 'passcode') return modal('passcode', 'New website passcode', [field('passcode', 'New passcode', 6, 64, 'Replaces your old passcode')]);

  if (name === 'pirep') {
    const o = opts(body.data);
    const r = await filePirep(pilot.id, {
      flightNo: o.flight_no, dep: o.dep, arr: o.arr, aircraft: o.aircraft, type: o.type,
      minutes: (o.hours || 0) * 60 + (o.minutes || 0), remarks: o.remarks
    }, 'discord');
    if (r.error) return say('Could not file that PIREP: ' + r.error);
    const p = r.pirep;
    const pay = p.ap ? `Estimated reward: **${p.ap.toLocaleString('en-US')} AP** once approved.` : p.type === 'cargo' ? 'Logistic Coins are paid after review.' : 'Casual flights build rank hours only.';
    return say(`PIREP filed: **${p.flightNo}** ${p.dep} to ${p.arr}, ${dur(p.minutes)}, ${p.type}. Status: pending. ${pay}`);
  }

  if (name === 'logbook') {
    const rows = (await listPireps(pilot.id, 5));
    if (!rows.length) return say('No flights logged yet. Use **/pirep** to file your first one.');
    return say('**Your last flights**\n' + rows.map((p) => `${p.date} · ${p.flightNo} ${p.dep} to ${p.arr} · ${dur(p.minutes)} · ${p.status}`).join('\n'));
  }
  return say('Unknown command.');
}

async function onModal(body, userId) {
  const id = body.data.custom_id, v = modalValues(body.data.components);
  if (id === 'register') {
    if (await pilotByDiscord(userId)) return say('You are already registered.');
    const r = await createPilot(userId, (v.username || '').trim(), v.passcode || '');
    return r.error ? say('Registration failed: ' + r.error) : sayPublic(`🎉 Welcome aboard, **${r.pilot.username}**! Your crew centre account has been created successfully. We are pleased to welcome you to the crew!`);
  }
  if (id === 'passcode') {
    const pilot = await pilotByDiscord(userId);
    if (!pilot) return say('You do not have an account yet. Run **/register** first.');
    const r = await setPasscode(pilot.id, v.passcode || '');
    return say(r.error ? r.error : 'Passcode updated. You have been signed out everywhere.');
  }
  return say('Unknown form.');
}

export async function handleDiscord(request) {
  if (request.method !== 'POST') return json({ error: 'Use POST.' }, 405);
  const raw = await request.text(); // must be the exact raw body for the signature check
  if (!validSignature(request, raw)) return new Response('invalid request signature', { status: 401 });
  const body = JSON.parse(raw);
  if (body.type === 1) return json({ type: 1 }); // Discord's endpoint ping
  const userId = (body.member && body.member.user && body.member.user.id) || (body.user && body.user.id);
  try {
    if (body.type === 2) return json(await onCommand(body, userId));
    if (body.type === 5) return json(await onModal(body, userId));
  } catch (e) {
    console.error(e);
    return json(say('Something went wrong on our side. Please try again in a moment.'));
  }
  return json(say('Unsupported interaction.'));
}

// ---- slash command definitions (sent to Discord by /api/setup) ----
export function commandList() {
  const F = rules();
  return [
    { name: 'register', description: 'Create your crew centre account', type: 1 },
    { name: 'passcode', description: 'Set a new website passcode', type: 1 },
    { name: 'logbook', description: 'Show your last 5 flights', type: 1 },
    { name: 'fleet', description: 'Show the public aircraft fleet', type: 1 },
    { name: 'aircraft-add', description: 'Add an aircraft (administrators only)', type: 1, options: [
      {type:3,name:'registration',description:'Aircraft registration, e.g. OH-LWA',required:true,min_length:2,max_length:12},
      {type:3,name:'model',description:'Aircraft model, e.g. Airbus A350-900',required:true,max_length:80},
      {type:3,name:'location',description:'Current location, e.g. Helsinki (EFHK)',required:true,max_length:80},
      {type:3,name:'status',description:'AT HUB, FERRY, IN FLIGHT or MAINTENANCE',required:false,choices:[{name:'AT HUB',value:'AT HUB'},{name:'FERRY',value:'FERRY'},{name:'IN FLIGHT',value:'IN FLIGHT'},{name:'MAINTENANCE',value:'MAINTENANCE'}]}
    ]},
    { name: 'aircraft-assign', description: 'Assign an available aircraft to yourself', type: 1, options:[{type:3,name:'registration',description:'Aircraft registration',required:true,min_length:2,max_length:12}]},
    { name: 'aircraft-release', description: 'Release an aircraft assigned to you', type: 1, options:[{type:3,name:'registration',description:'Aircraft registration',required:true,min_length:2,max_length:12}]},
    {
      name: 'pirep', description: 'File a PIREP (flight log)', type: 1,
      options: [
        { type: 3, name: 'flight_no', description: 'Flight number, e.g. AY15', required: true, max_length: 8 },
        { type: 3, name: 'dep', description: 'Departure ICAO, e.g. EFHK', required: true, min_length: 4, max_length: 4 },
        { type: 3, name: 'arr', description: 'Arrival ICAO, e.g. KJFK', required: true, min_length: 4, max_length: 4 },
        { type: 3, name: 'aircraft', description: 'Aircraft registration from /fleet', required: true, max_length: 12 },
        { type: 3, name: 'type', description: 'Flight type', required: true, choices: [{ name: 'Casual', value: 'casual' }, { name: 'Career', value: 'career' }, { name: 'Cargo', value: 'cargo' }] },
        { type: 4, name: 'hours', description: 'Flight time: hours', required: true, min_value: 0, max_value: 99 },
        { type: 4, name: 'minutes', description: 'Flight time: minutes', min_value: 0, max_value: 59 },
        { type: 3, name: 'remarks', description: 'Anything notable (optional)', max_length: 500 }
      ]
    }
  ];
}
