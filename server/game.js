import { readFileSync } from 'node:fs';
import vm from 'node:vm';

let cached;
export function rules() {
  if (!cached) {
    const src = readFileSync(new URL('../config.js', import.meta.url), 'utf8');
    const box = { window: {} };
    vm.runInNewContext(src, box);
    cached = box.window.FVA;
  }
  return cached;
}

export const TYPES = ['casual', 'career', 'cargo'];

export function rankFor(hours) {
  const ranks = rules().ranks;
  let i = 0;
  ranks.forEach((r, j) => { if (hours >= r.hours) i = j; });
  return ranks[i];
}

// Mirrors the estimate shown on the File a PIREP page. Only Career mode earns Aurora Points.
export function reward({ type, minutes, dep, arr, approvedMinutes }) {
  const F = rules();
  if (type !== 'career') return { ap: 0, lc: 0 };
  const hl = F.points.haul.find((x) => minutes / 60 < x.max);
  const spot = F.points.spotlight.includes(dep + '-' + arr) ? 2 : 1;
  const mult = rankFor(approvedMinutes / 60).mult || 1;
  return { ap: Math.round((hl.ap + hl.bonus) * spot * mult), lc: 0 };
}

// Validates and normalises a PIREP from the website or from Discord.
export function cleanPirep(i) {
  const F = rules();
  const flightNo = String(i.flightNo || '').trim().toUpperCase();
  const dep = String(i.dep || '').trim().toUpperCase();
  const arr = String(i.arr || '').trim().toUpperCase();
  const aircraft = String(i.aircraft || '');
  const type = String(i.type || 'casual');
  const minutes = Math.floor(Number(i.minutes));
  const fuel = Math.floor(Number(i.fuel) || 0);
  const remarks = String(i.remarks || '').trim().slice(0, 500);
  if (!/^[A-Z0-9-]{1,8}$/.test(flightNo)) return { error: 'Flight number must be 1-8 letters or digits, like AY15.' };
  if (!/^[A-Z]{4}$/.test(dep) || !/^[A-Z]{4}$/.test(arr)) return { error: 'Airports must be 4-letter ICAO codes, like EFHK.' };
  if (!F.fleet.includes(aircraft)) return { error: 'Choose an aircraft from the fleet list.' };
  if (!TYPES.includes(type)) return { error: 'Flight type must be casual, career or cargo.' };
  if (!Number.isFinite(minutes) || minutes < 1 || minutes > 99 * 60 + 59) return { error: 'Enter a flight time between 1 minute and 99h 59m.' };
  if (fuel < 0 || fuel > 10000000) return { error: 'Fuel used is out of range.' };
  return { value: { flightNo, dep, arr, aircraft, type, minutes, fuel, event: '', remarks } };
}

export function dur(m) { return Math.floor(m / 60) + 'h ' + String(m % 60).padStart(2, '0') + 'm'; }
