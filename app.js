'use strict';
/* Training Log: a private, offline workout log. No server, no accounts, no third-party code.
   Planned workouts (plan) and completed workouts (sessions) are separate records, so editing one never changes the other.
   Every record has a stable id and updatedAt, so sync can be added later without changing the data. */

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clone = o => JSON.parse(JSON.stringify(o));
const uid = p => p + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const CLOSE = '<button class="x" data-act="close" aria-label="Close"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M4 4l12 12M16 4L4 16"/></svg></button>';
const CHECK = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10.5l4.5 4.5L17 5"/></svg>';

/* ---------- Dates ---------- */
const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const today = () => iso(new Date());
const day = s => new Date(s + 'T12:00:00');
const fmt = (s, o) => day(s).toLocaleDateString('en-US', o);
const short = s => fmt(s, { month: 'short', day: 'numeric' }) + (s.slice(0, 4) !== today().slice(0, 4) && s < today() ? ', ' + s.slice(0, 4) : '');
const weekday = s => fmt(s, { weekday: 'long' });
const plusDays = (s, n) => { const d = day(s); d.setDate(d.getDate() + n); return iso(d); };
const relative = s => s === today() ? 'today' : s === plusDays(today(), 1) ? 'tomorrow' : weekday(s) + ', ' + short(s);

/* ---------- Storage (IndexedDB, on this device only) ---------- */
const db = {
  h: null, plan: {}, sessions: {}, exercises: {}, meta: {},
  open() {
    return new Promise((ok, no) => {
      const r = indexedDB.open('training-log', 1);
      r.onupgradeneeded = () => ['plan', 'sessions', 'exercises', 'meta'].forEach(s => r.result.createObjectStore(s, { keyPath: 'id' }));
      r.onsuccess = () => { db.h = r.result; ok(); };
      r.onerror = () => no(r.error);
    });
  },
  async load() {
    for (const s of ['plan', 'sessions', 'exercises', 'meta'])
      await new Promise((ok, no) => {
        const r = db.h.transaction(s).objectStore(s).getAll();
        r.onsuccess = () => { for (const x of r.result) db[s][x.id] = x; ok(); };
        r.onerror = () => no(r.error);
      });
  },
  put(store, recs) {
    const list = [].concat(recs);
    for (const x of list) db[store][x.id] = x;
    return new Promise((ok, no) => {
      const t = db.h.transaction(store, 'readwrite');
      for (const x of list) t.objectStore(store).put(clone(x));
      t.oncomplete = ok; t.onerror = t.onabort = () => no(t.error);
    }).catch(e => { toast('Not saved. Your phone may be out of storage.'); throw e; });
  }
};
const touch = x => { x.updatedAt = new Date().toISOString(); return x; };
const saveSession = s => db.put('sessions', touch(s));
const savePlan = p => db.put('plan', touch(p));
const setMeta = (id, value) => db.put('meta', { id, value });
const meta = id => db.meta[id]?.value;

/* ---------- Exercises ---------- */
let library = {};
const exercise = id => db.exercises[id] || library[id] || { id, name: id, cat: 'Other', group: '', unit: 'reps', side: '', aka: [], cue: '' };
const allExercises = () => Object.values({ ...library, ...db.exercises }).sort((a, b) => a.name.localeCompare(b.name));
const matches = (e, q) => q.toLowerCase().split(/\s+/).every(w => (e.name + ' ' + e.aka.join(' ') + ' ' + e.cat + ' ' + (e.gear || '')).toLowerCase().includes(w));

/* Warm-up and cool-down runs read better by their job than as "Easy run". */
const label = i => (i.unit === 'min' && /^(Warm-up|Cool-down)/.exec(i.note || '')?.[0]) || exercise(i.ex).name;

/* ---------- Formatting sets ---------- */
const clock = s => Math.floor(s / 60) + ':' + String(Math.round(s % 60)).padStart(2, '0');
const amount = (v, unit) => v == null ? (unit === 'reps' ? 'max' : 'best') : unit === 'time' ? clock(v) : unit === 'reps' ? '' + v : unit === 'lap' ? v + (v === 1 ? ' lap' : ' laps') : v + ' ' + unit;
/* Weights are always stored in kg. An exercise with lb: true is shown, entered and stepped in pounds. */
const LB = 2.20462262, round = (n, d) => Math.round(n * 10 ** d) / 10 ** d;
const show = (w, lb) => w == null ? null : lb ? round(w * LB, 1) : round(w, 2);
const toKg = (n, lb) => n == null ? null : lb ? round(n / LB, 3) : n;
/* Nearest weight you can actually load with that kind of plate. */
const snap = (w, lb) => { const n = lb ? w * LB : w, s = lb ? (n < 10 ? 2.5 : 5) : (n < 20 ? 0.5 : 2.5); return toKg(Math.max(s, Math.round(n / s) * s), lb); };
const load = (w, two, lb, both) => w == null ? '' : (two ? '2×' : '') + show(w, lb) + (lb ? ' lb' : ' kg') + (both ? ` (${lb ? round(w, 0) + ' kg' : round(w * LB, 0) + ' lb'})` : '');
function setsText(sets, it, both) {
  const runs = [];
  for (const s of sets) {
    const r = runs[runs.length - 1];
    if (r && r.v === s.v && r.w === s.w && !!r.max === !!s.max) r.n++; else runs.push({ v: s.v, w: s.w, max: !!s.max, n: 1 });
  }
  const sameLoad = runs.every(r => r.w === runs[0]?.w);
  const side = it.side ? ' per ' + it.side : '';
  const part = r => r.v == null && r.n > 1 ? 'best of ' + r.n : (r.n > 1 ? r.n + '×' : '') + amount(r.v, it.unit) + (r.max && r.v != null ? ' (max)' : '') + (!sameLoad && r.w != null ? ' at ' + load(r.w, it.two, it.lb, both) : '');
  return runs.map(part).join(', ') + side + (sameLoad && runs[0]?.w != null ? ' at ' + load(runs[0].w, it.two, it.lb, both) : '');
}
const doneSets = it => it.sets.filter(s => s.done);

/* ---------- History lookups ---------- */
const sessions = () => Object.values(db.sessions).filter(s => !s.deleted);
const finished = () => sessions().filter(s => s.status === 'done').sort((a, b) => b.date.localeCompare(a.date) || (b.startedAt || '').localeCompare(a.startedAt || ''));
const active = () => sessions().find(s => s.status === 'active');
const FEEL = { easy: 'felt easy', good: 'felt good', hard: 'felt hard' };
function entryText(it, inLb) {
  if (it.raw) return it.raw;
  const d = doneSets(it);
  return d.length ? setsText(d, it, inLb !== undefined && !!it.lb !== inLb) + (it.feel ? ', ' + FEEL[it.feel] : '') + (it.memo ? '. ' + it.memo : '') : '';
}
function historyOf(id, skipSession) {
  const out = [];
  for (const s of finished()) {
    if (s.id === skipSession) continue;
    const items = s.items.filter(i => (i.ex === id || (i.also || []).includes(id)) && entryText(i));
    if (items.length) out.push({ s, items, text: items.map(i => entryText(i)).join('; ') });
  }
  return out;
}
function lastTime(id, skipSession, inLb) {
  const real = historyOf(id, skipSession).map(h => ({ ...h, main: h.items.filter(i => !i.opt && !i.test) }));
  const h = real.find(x => x.main.length) || real[0];
  if (h) return { date: h.s.date, text: (h.main.length ? h.main : h.items).map(i => entryText(i, inLb)).join('; '), items: h.main.length ? h.main : h.items };
  const group = exercise(id).group;
  if (!group || ['mobility', 'run', 'cardio', 'med-ball'].includes(group)) return null;
  for (const s of finished()) {
    const i = s.items.find(i => exercise(i.ex).group === group && entryText(i));
    if (i) return { date: s.date, text: entryText(i, inLb), similar: exercise(i.ex).name };
  }
  return null;
}
const lastLoad = (id, skipSession) => {
  for (const h of historyOf(id, skipSession)) for (const i of h.items) if (i.sets) {
    const w = doneSets(i).map(s => s.w).filter(w => w != null);
    if (w.length) return i.lb ? snap(Math.max(...w), false) : Math.max(...w);
  }
  return null;
};

/* ---------- Progress ---------- */
/* Read a weight and reps or seconds out of a note imported as text, such as "3x5 at 100 kg" or "225 lb x 3".
   Weights need a unit, or an @ in front. A bare @ weight takes the unit written elsewhere in the same note, else lb
   for med balls, else kg. "@40s" is a weight, not seconds. "x2" right after a weight is one in each hand or 2 sets,
   and a capital "X3" is 3 sets, so neither counts as reps. Parts split by "//", ";" or ", " are read on their own, so
   the reps that go with the heaviest weight are the ones shown. Anything else stays as text. Weights come back in kg. */
function readRaw(text, id) {
  const U = '(kg|kgs|kilos?|lbs?|pounds?|#)(?![a-wyz]|x[a-z])', isLb = u => /^(lb|pound|#)/.test(u), NUM = '(\\d+(?:[.,]\\d+)?)';
  const all = String(text).replace(/×/g, 'x').replace(/\sX\s*\d+(?![\d.])/g, ' ').toLowerCase();
  const units = [...all.matchAll(new RegExp('\\d\\s*' + U, 'g'))].map(m => m[1]);
  const bareLb = units.length ? units.every(isLb) : id != null && exercise(id).group === 'med-ball';
  const read = t => {
    const ws = [
      ...[...t.matchAll(new RegExp(NUM + '\\s*' + U, 'g'))].map(m => [m[1], isLb(m[2])]),
      ...[...t.matchAll(new RegExp('@\\s*' + NUM + '(?![\\d.,]|\\s*' + U + '|\\s*x\\s*\\d+(?:[.,]\\d+)?\\s*' + U + ')', 'g'))].map(m => [m[1], bareLb])
    ].map(([n, lb]) => { n = +n.replace(',', '.'); return lb ? round(n / LB, 3) : n; });
    const r = t.replace(new RegExp('((?:@\\s*|\\d\\s*' + U + ')[\\d.,]*)\\s*x\\s*2(?![\\d.])', 'g'), '$1');
    const vs = [
      ...[...r.matchAll(/(?<![\d.,])(\d+)\s*x\s*(\d+)(?![\d.,]*\s*(?:kg|kilo|lb|pound|#))/g)].map(m => +m[2]),
      ...[...r.matchAll(new RegExp(U + '\\s*x\\s*(\\d+)', 'g'))].map(m => +m[2]),
      ...[...r.matchAll(/(?:^|[\s(/])x\s*(\d+)(?![\d.,]*\s*(?:kg|kilo|lb|pound|#|laps?\b))/g)].map(m => +m[1]),
      ...[...r.matchAll(/(\d+)\s*(?:reps?\b|@|\/\s*(?:leg|arm|side)\b)/g)].map(m => +m[1]),
      ...[...r.matchAll(/^(\d+)\s+(?!(?:kgs?|kilos?|lbs?|pounds?|s|secs?|seconds?|mins?|minutes?|mi|miles?|m|laps?|rounds?|sets?)\b)[a-z]/g)].map(m => +m[1])
    ];
    const ss = [...t.matchAll(/(?<![\d.@])(\d+(?:\.\d+)?)\s*(s|sec|secs|seconds|min|mins|minutes)(?![a-z])/g)].map(m => /^m/.test(m[2]) ? +m[1] * 60 : +m[1]);
    const max = a => a.length ? Math.max(...a) : null;
    return { w: max(ws), v: max(vs), s: max(ss) };
  };
  const whole = read(all);
  if (whole.w == null && whole.v == null && whole.s == null) return null;
  if (whole.w == null) return whole;
  const top = all.split(/\s*(?:\/\/|;|,\s)\s*/).map(read).filter(p => p.w === whole.w).reduce((a, p) => (p.v ?? 0) > (a.v ?? 0) ? p : a);
  return { ...whole, v: top.v ?? whole.v };
}
/* One point per workout: the heaviest set for lifts with weight, otherwise the best reps, seconds or distance. */
function progress(id) {
  const pts = [], unread = [], tests = [];
  let lb = false;
  for (const h of [...historyOf(id)].reverse()) {
    let best = null, fromText = false, raw = [];
    for (const i of h.items) {
      if (i.test) tests.push({ date: h.s.date, text: entryText(i, false) });
      if (i.raw && i.ex !== id) continue; // a note shared by several exercises charts only the first, so its numbers can't land on the wrong lift
      if (i.raw) { const r = readRaw(i.raw, id); if (r) { best = better(best, r); fromText = true; raw.push(i.raw); } else unread.push({ date: h.s.date, text: i.raw }); continue; }
      lb = !!i.lb;
      for (const x of doneSets(i)) best = better(best, { w: x.w ?? null, v: i.unit === 'reps' ? x.v : null, s: ['s', 'min', 'time'].includes(i.unit) ? (i.unit === 'min' ? x.v * 60 : x.v) : null, m: i.unit === 'm' ? x.v : null, lower: i.unit === 'time' });
    }
    if (best) pts.push({ date: h.s.date, ...best, fromText, raw: raw.join('; ') });
  }
  const u = exercise(id).unit;
  const key = pts.some(p => p.w != null) ? 'w' : ['s', 'min', 'time'].includes(u) ? 's' : u === 'm' ? 'm' : 'v';
  const lower = pts.some(p => p.lower);
  const shown = pts.filter(p => p[key] != null).map(p => ({ ...p, y: p[key] }));
  // On a weight chart, a note with reps and no weight was bodyweight or a band: left off, not unclear.
  if (key !== 'w') pts.filter(p => p[key] == null && p.raw).forEach(p => unread.push({ date: p.date, text: p.raw }));
  /* Charts are for lifts you load, distances and timed holds. Reps-only work, drills, stretches and sessions in minutes
     are listed in History instead. Notes with no numbers, or bodyweight warm-ups, aren't flagged as unclear. */
  const charted = !['mobility', 'drill'].includes(exercise(id).group) && (key === 'w' || key === 'm' || (key === 's' && u !== 'min'));
  const unclear = charted ? unread.filter(x => /\d/.test(x.text) && !/\b(bw|bodyweight|body weight)\b/i.test(x.text)) : [];
  return { pts: charted ? shown : [], key, lb, lower, unread: unclear, tests };
}
function better(a, b) {
  if (!a) return { ...b };
  const out = { ...a };
  if (b.w != null && (a.w == null || b.w > a.w || (b.w === a.w && (b.v ?? 0) > (a.v ?? 0)))) { out.w = b.w; out.v = b.v; }
  else if (a.w == null && b.w == null && b.v != null && (a.v == null || b.v > a.v)) out.v = b.v;
  if (b.s != null && (a.s == null || (b.lower ? b.s < a.s : b.s > a.s))) out.s = b.s;
  if (b.m != null && (a.m == null || b.m > a.m)) out.m = b.m;
  out.lower = a.lower || b.lower;
  return out;
}
const progValue = (p, key, lb) => key === 'w' ? load(p.w, false, lb) + (p.v ? ' × ' + p.v : '') : key === 'v' ? p.v + ' reps' : key === 's' ? (p.s >= 60 ? clock(p.s) : p.s + ' s') : p.m + ' m';
/* A small line chart drawn here, so nothing has to download. Solid dots were logged in the app, hollow ones read from notes. */
function chart(pts, key, lb) {
  const W = 320, H = 150, L = 44, R = 10, T = 12, B = 26;
  const ys = pts.map(p => key === 'w' ? show(p.y, lb) : p.y), lo = Math.min(...ys), hi = Math.max(...ys), pad = (hi - lo) * 0.15 || Math.max(1, hi * 0.1);
  const y0 = lo - pad, y1 = hi + pad, ts = pts.map(p => +day(p.date)), t0 = Math.min(...ts), t1 = Math.max(...ts);
  const X = t => L + (t1 === t0 ? (W - L - R) / 2 : (t - t0) / (t1 - t0) * (W - L - R)), Y = v => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B);
  const fmtY = v => key === 's' && v >= 60 ? clock(Math.round(v)) : String(round(v, 1));
  const line = pts.map((p, n) => `${n ? 'L' : 'M'}${X(ts[n]).toFixed(1)},${Y(ys[n]).toFixed(1)}`).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(`${pts.length} workouts from ${short(pts[0].date)} to ${short(pts.at(-1).date)}, between ${fmtY(lo)} and ${fmtY(hi)}`)}">` +
    `<line x1="${L}" x2="${W - R}" y1="${Y(hi)}" y2="${Y(hi)}" class="grid"/><line x1="${L}" x2="${W - R}" y1="${Y(lo)}" y2="${Y(lo)}" class="grid"/>` +
    `<text x="${L - 6}" y="${Y(hi) + 4}" text-anchor="end">${esc(fmtY(hi))}</text><text x="${L - 6}" y="${Y(lo) + 4}" text-anchor="end">${esc(fmtY(lo))}</text>` +
    `<path d="${line}" class="line"/>` + pts.map((p, n) => `<circle cx="${X(ts[n]).toFixed(1)}" cy="${Y(ys[n]).toFixed(1)}" r="4.5" class="${p.fromText ? 'hollow' : 'dot'}"/>`).join('') +
    `<text x="${L}" y="${H - 6}">${esc(short(pts[0].date))}</text><text x="${W - R}" y="${H - 6}" text-anchor="end">${esc(short(pts.at(-1).date))}</text></svg>`;
}
function progressBlock(id) {
  const { pts, key, lb, lower, unread, tests } = progress(id);
  if (!pts.length && !tests.length && !unread.length) return '';
  let h = '<h2 class="part">Progress</h2>';
  if (pts.length) {
    const best = pts.reduce((a, p) => (lower ? p.y < a.y : p.y > a.y) || (p.y === a.y && key === 'w' && (p.v ?? 0) > (a.v ?? 0)) ? p : a), first = pts[0], last = pts.at(-1);
    const label = { w: 'Heaviest set', v: 'Most reps', s: lower ? 'Best time' : 'Longest', m: 'Farthest' }[key];
    const diff = last.y - first.y, unit = key === 'w' ? (lb ? ' lb' : ' kg') : key === 'v' ? ' reps' : key === 'm' ? ' m' : ' s';
    const change = pts.length > 1 && diff ? `${(diff > 0) !== lower ? 'Up' : 'Down'} ${key === 'w' ? show(Math.abs(diff), lb) : key === 's' && Math.abs(diff) >= 60 ? clock(Math.abs(diff)) : round(Math.abs(diff), 1)}${key === 's' && Math.abs(diff) >= 60 ? '' : unit} since ${short(first.date)}.` : pts.length > 1 ? `Same as ${short(first.date)}.` : '';
    h += `<p class="prog"><b>${label}: ${esc(progValue(best, key, lb))}</b>, ${short(best.date)}. ${esc(change)}</p>`;
    if (pts.length > 1) h += chart(pts, key, lb) + (pts.some(p => p.fromText) ? '<p class="small muted">Hollow dots were read from your notes.</p>' : '');
  }
  if (tests.length > 1) h += `<p class="prog"><b>Tests:</b> ${esc(short(tests[0].date))}, ${esc(tests[0].text)}. Latest ${esc(short(tests.at(-1).date))}, ${esc(tests.at(-1).text)}.</p>`;
  else if (tests.length) h += `<p class="prog"><b>Baseline test</b> ${esc(short(tests[0].date))}: ${esc(tests[0].text)}. Retest to compare.</p>`;
  if (unread.length) h += `<p class="small muted">Not on the chart, because the numbers weren’t clear: ${unread.map(u => esc(short(u.date) + ', “' + u.text + '”')).join('; ')}.</p>`;
  return h;
}

/* ---------- Bests and max sets ---------- */
/* Estimated one-rep max (Epley). Past 10 reps the guess is too rough to show. */
const e1rm = (w, r) => w == null || !r || r > 10 ? null : r === 1 ? w : round(w * (1 + r / 30), 2);
const REP_BESTS = [1, 3, 5, 8, 10];
/* Every logged set with reps, newest workout first. Notes imported as text and warm-ups don't count. */
function repSets(id) {
  const out = [];
  for (const h of historyOf(id)) for (const i of h.items) if (!i.raw && i.unit === 'reps') for (const x of doneSets(i)) if (x.v != null) out.push({ date: h.s.date, sid: h.s.id, w: x.w ?? null, v: x.v, max: !!x.max, two: !!i.two, lb: !!i.lb });
  return out;
}
/* The heaviest weight for at least 1, 3, 5, 8 and 10 reps (a rep count is left out when a higher one matched it), the best estimated one-rep max, and every max set with the best one marked. Ties go to the first time you did it. */
function bests(id) {
  const sets = repSets(id), lifted = sets.filter(x => x.w != null);
  const top = (list, score) => list.reduce((a, x) => !a || score(x) >= score(a) ? x : a, null); // newest first, so >= keeps the oldest of a tie
  let reps = REP_BESTS.map(n => ({ n, set: top(lifted.filter(x => x.v >= n), x => x.w) })).filter(r => r.set);
  reps = reps.filter((r, k) => !reps.slice(k + 1).some(o => o.set.w === r.set.w));
  const est = top(lifted.filter(x => e1rm(x.w, x.v) != null && x.v > 1), x => e1rm(x.w, x.v));
  const maxes = sets.filter(x => x.max);
  const best = top(maxes, x => (x.w ?? 0) * (1 + x.v / 30) * 1000 + x.v);
  return { reps, est: est && { ...est, e: e1rm(est.w, est.v) }, maxes, best, lb: sets[0]?.lb ?? false };
}
const setValue = (x, lb) => x.w != null ? load(x.w, x.two, lb) + ' × ' + x.v : x.v + (x.v === 1 ? ' rep' : ' reps');
function bestsBlock(id) {
  const { reps, est, maxes, best, lb } = bests(id);
  let h = '';
  const row = (name, value, x, note = '') => `<tr><th scope="row">${name}</th><td><b class="num">${esc(value)}</b>${note ? `<span class="small muted">${esc(note)}</span>` : ''}</td><td><a href="#session/${esc(x.sid)}">${esc(short(x.date))}</a></td></tr>`;
  if (reps.length || est) {
    h += '<h2 class="part">Bests</h2><table class="bests">';
    if (est) h += row('Estimated 1-rep max', (est.two ? '2×' : '') + round(show(est.e, lb), 0) + (lb ? ' lb' : ' kg'), est, 'from ' + setValue(est, lb));
    for (const r of reps) h += row(r.n === 1 ? '1 rep' : r.n + ' reps', load(r.set.w, r.set.two, lb), r.set, r.set.v > r.n ? 'did ' + r.set.v : '');
    h += '</table>';
  }
  if (maxes.length) {
    h += '<h2 class="part">Max sets</h2><table class="bests">';
    for (const x of maxes) h += `<tr${x === best && maxes.length > 1 ? ' class="pb"' : ''}><th scope="row"><a href="#session/${esc(x.sid)}">${esc(short(x.date))}</a></th><td><b class="num">${esc(setValue(x, lb))}</b>${x === best && maxes.length > 1 ? '<span class="small muted">best</span>' : ''}</td></tr>`;
    h += '</table>';
  }
  return h;
}

/* ---------- Rest ---------- */
/* Seconds of rest after a set. Your own choice for an exercise wins, then the plan's note, then these defaults. 0 means no timer. */
const REST_ID = { 'back-squat': 180, 'trap-bar-deadlift': 180, deadlift: 180, 'bench-press': 120, 'push-press': 120, 'overhead-press': 120, 'knee-extension-sl': 30, pogo: 30, 'pogo-sl': 30, 'shuttle-5-10-5': 120, 'face-pull': 45, strides: 0 };
const REST_CAT = { Prep: 0, Mobility: 0, 'Running and cardio': 0, Jumps: 60, 'Speed and agility': 60, 'Squat and lunge': 90, 'Hinge and hamstrings': 90, Knee: 60, 'Calf and shin': 60, Adductors: 45, Push: 90, Pull: 90, Arms: 45, 'Core and carries': 45 };
const REST_GROUP = { drill: 0, sprint: 90 };
const REST_CHOICES = [0, 30, 45, 60, 90, 120, 150, 180, 240];
function restFor(i) {
  const mine = meta('rest')?.[i.ex]; if (mine != null) return mine;
  const note = /Rest (\d+) s/.exec(i.note || ''); if (note) return +note[1];
  if (i.part === 'Prep' || i.part === 'Warm-up' || i.part === 'Any time today') return 0;
  const e = exercise(i.ex);
  return REST_ID[i.ex] ?? REST_GROUP[e.group] ?? REST_CAT[e.cat] ?? 60;
}
/* In a superset, rest comes after the last exercise of the pair, not between them. */
const midSuperset = (s, i) => { const m = /^([A-Z])(\d)$/.exec(i.ss || ''); return !!m && s.items.some(x => x.ss === m[1] + (+m[2] + 1) && !settled(x)); };
function startRest(s, i) {
  const more = s.items.some(x => !settled(x)), sec = more && !midSuperset(s, i) ? restFor(i) : 0;
  s.restSec = sec; s.restUntil = sec ? new Date(Date.now() + sec * 1000).toISOString() : null;
  if (sec) sound.ready();
}
const stopRest = s => { s.restUntil = null; };
/* Two short beeps, generated here so nothing has to download. iPhones only allow sound after a tap, so ready() runs on the tap that logs a set. */
const sound = {
  ctx: null,
  ready() {
    try {
      if (navigator.audioSession) navigator.audioSession.type = 'ambient';
      sound.ctx ??= new (window.AudioContext || window.webkitAudioContext)();
      if (sound.ctx.state !== 'running') sound.ctx.resume().catch(() => {});
    } catch { sound.ctx = null; }
  },
  beep() {
    const c = sound.ctx; if (!c || c.state !== 'running') return;
    for (const at of [0, 0.28]) {
      const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + at;
      o.frequency.value = 880; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.4, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
      o.connect(g).connect(c.destination); o.start(t); o.stop(t + 0.22);
    }
  }
};

/* ---------- Warm-up ---------- */
/* Ramp up to the first working set on barbell lifts: the empty bar, then about 40, 60 and 80 percent.
   Deadlifts start from the floor with plates on, so they skip the empty bar. warmup: true or false on a plan item overrides this. */
const BAR = { 'trap-bar-deadlift': [25, 55] }, FROM_FLOOR = ['deadlift', 'trap-bar-deadlift'];
const RAMP = [[0, 10], [0.4, 5], [0.6, 3], [0.8, 2]];
const barbell = i => ['barbell', 'trap bar'].includes(exercise(i.ex).gear);
const wantsWarmup = i => i.warmup != null ? !!i.warmup : barbell(i) && exercise(i.ex).cat !== 'Arms' && !i.side && i.unit === 'reps' && !i.two;
function ramp(i) {
  const top = i.sets[0]?.w; if (top == null || !wantsWarmup(i)) return [];
  const [kg, lb] = BAR[i.ex] || [20, 45], bar = barbell(i) ? (i.lb ? toKg(lb, true) : kg) : 0, gap = i.lb ? 10 : 5, out = [];
  for (const [pct, v] of RAMP) {
    if (!pct && (!bar || FROM_FLOOR.includes(i.ex))) continue;
    const w = pct ? snap(top * pct, i.lb) : bar, prev = out.at(-1);
    if (w < bar || show(w, i.lb) >= show(top, i.lb) || (prev && show(w, i.lb) - show(prev.w, i.lb) < gap)) continue;
    out.push(pct ? { w, v } : { w, v, bar: true });
  }
  return out;
}
/* Logged warm-ups live in i.warm. Steps still to do come from today's working weight, so they follow any change to it.
   Each step has fewer reps than the one before, so only steps past the last logged one are left. */
/* ---------- Plates ---------- */
/* What to load on each side of the bar, from a standard set of plates. Barbell lifts only. */
const PLATES = { kg: [25, 20, 15, 10, 5, 2.5, 1.25], lb: [45, 35, 25, 10, 5, 2.5] };
function perSide(i, w) {
  if (w == null || i.two || !barbell(i)) return '';
  const [kg, lb] = BAR[i.ex] || [20, 45];
  let left = round((show(w, i.lb) - (i.lb ? lb : kg)) / 2, 3); const out = [];
  if (left < 0) return ''; if (left === 0) return 'Empty bar';
  for (const p of PLATES[i.lb ? 'lb' : 'kg']) while (left >= p - 1e-9) { out.push(p); left = round(left - p, 3); }
  return (out.length ? out.join(' + ') + ' per side' : 'Empty bar') + (left > 0 ? `, ${round(left * 2, 2)} ${i.lb ? 'lb' : 'kg'} short` : '');
}
const plateLine = (i, x) => { const t = !x.done && perSide(i, x.w); return t ? `<span class="per">${esc(t)}</span>` : ''; };
const warmups = i => { const done = (i.warm || []).map(x => ({ ...x, done: true })), last = done.at(-1); return [...done, ...ramp(i).filter(x => !last || (x.w > last.w && x.v < last.v))]; };

/* ---------- Plan ---------- */
const planDays = () => Object.values(db.plan).filter(p => !p.deleted).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
const planSession = p => sessions().find(s => s.planId === p.id && s.status === 'done');
const planState = p => planSession(p) ? 'done' : p.status === 'skipped' ? 'skipped' : 'open';
const phases = () => meta('block')?.phases || [];
const phaseOn = d => phases().find(p => p.from <= d && d <= p.to);
function upNext() {
  const t = today(), ph = phaseOn(t), start = ph ? ph.from : t;
  return planDays().find(p => p.kind !== 'rest' && planState(p) === 'open' && p.date >= start);
}

function itemFrom(p, skipSession) {
  const base = p.bw || p.sets.some(s => s.w != null) ? null : lastLoad(p.ex, skipSession);
  const w = base == null ? null : Math.max(0, base + (p.add || 0));
  const sets = p.sets.map(s => ({ v: s.v, w: s.w ?? w, done: false, ...(isMax(s, p) ? { max: true } : {}) }));
  return { ...clone(p), id: uid('i'), target: clone(p.sets), sets, feel: '', memo: '', skipped: false };
}
/* A max set: as many good reps as you can. In a plan it's a set with no reps (or max: true); once logged it keeps max: true and the reps you got. Reps only. */
const isMax = (x, i) => !!x.max || (x.v == null && i.unit === 'reps');
/* A plan item's max set, if it sits first or last next to ordinary sets, and the ordinary ("work") sets. */
function splitMax(i) {
  const l = i.sets, work = l.filter(x => !isMax(x, i));
  if (i.unit !== 'reps' || !work.length || work.length === l.length) return { at: '', work: l };
  if (isMax(l[0], i) && l.length - work.length === 1) return { at: 'first', work };
  if (isMax(l[l.length - 1], i) && l.length - work.length === 1) return { at: 'last', work };
  return { at: '', work: l };
}
function withMax(i, at) {
  const { work } = splitMax(i), m = { v: null, w: work[0]?.w ?? null, max: true };
  i.sets = at === 'first' ? [m, ...work] : at === 'last' ? [...work, m] : work;
}
function freshItem(id) {
  const e = exercise(id), w = lastLoad(id);
  const v = { reps: 8, s: 30, m: 20, lap: 1, min: 10, cm: null, time: null }[e.unit] ?? null;
  const n = ['min', 'time'].includes(e.unit) ? 1 : 3;
  return { id: uid('i'), ex: id, unit: e.unit, side: e.side, note: '', part: 'Added', target: [], sets: Array.from({ length: n }, () => ({ v, w, done: false })), feel: '', memo: '', skipped: false };
}
async function startWorkout(p) {
  const a = active();
  if (a) return go('#log/' + a.id);
  const s = { id: uid('s'), date: today(), title: p ? p.title : 'Workout', kind: p ? p.kind : 'other', planId: p ? p.id : null, tip: p?.tip || '', source: 'app', status: 'active', startedAt: new Date().toISOString(), note: '', items: p ? p.items.map(i => itemFrom(i)) : [] };
  await saveSession(s);
  openItem = s.items[0]?.id; editing = null; quick = false;
  navigator.storage?.persist?.().catch(() => {});
  go('#log/' + s.id);
}

/* ---------- Screens ---------- */
let openItem = null, editing = null, quick = false, planEditing = false, arranging = false, search = '', category = '';
const go = h => { if (location.hash === h) render(); else location.hash = h; };
const gear = '<button class="link" data-act="backup">Backup</button>';
const plate = (p, label) => {
  const st = planState(p);
  if (p.kind === 'rest') return `<span class="plate rest">${label}</span>`;
  return `<span class="plate ${st === 'done' ? 'on' : st === 'skipped' ? 'skip' : ''}">${st === 'done' ? CHECK : label}</span>`;
};
const preview = items => `<ul class="preview">${items.map(i => `<li><span>${esc(label(i))}${i.test ? ' (test)' : i.opt ? ' (optional)' : ''}</span><span class="num">${esc(setsText(i.sets, i))}</span></li>`).join('')}</ul>`;

const screens = {
  today() {
    const t = today(), ph = phaseOn(t), a = active(), next = upNext();
    if (!planDays().length && !sessions().length) return welcome();
    let h = `<div class="top"><div><h1>${fmt(t, { weekday: 'long' })}</h1><p class="muted">${fmt(t, { month: 'long', day: 'numeric' })}${ph ? ', ' + esc(ph.name) : ''}</p></div>${gear}</div>`;
    if (ph) {
      const inPhase = planDays().filter(p => p.date >= ph.from && p.date <= ph.to);
      if (inPhase.length) h += `<div class="week">${inPhase.map(p => `<div class="k-${esc(p.kind)} ${p.date === t ? 'now' : ''}"><a href="#day/${esc(p.id)}" aria-label="${esc(weekday(p.date) + ', ' + p.title + ', ' + planState(p))}">${plate(p, day(p.date).getDate())}</a>${fmt(p.date, { weekday: 'short' })}</div>`).join('')}</div>`;
    }
    h += backupNotice();
    const doneToday = finished().filter(s => s.date === t);
    if (a) {
      bar(`<button class="btn" data-act="resume" data-id="${esc(a.id)}">Keep logging</button>`);
      return h + `<div class="k-${esc(a.kind)}"><h2>${esc(a.title)} is in progress</h2><p class="muted">${a.items.reduce((n, i) => n + doneSets(i).length, 0)} sets logged so far.</p></div>`;
    }
    for (const s of doneToday) h += `<p class="notice"><b>${esc(s.title)} is done.</b> <a href="#session/${esc(s.id)}">See what you logged</a></p>`;
    if (ph && !planDays().some(p => p.date >= ph.from && p.date <= ph.to)) h += `<h2>${esc(ph.name)}</h2><p>${esc(ph.note)}.</p>`;
    const restDay = planDays().find(p => p.date === t && p.kind === 'rest');
    if (restDay) h += `<h2>Rest day</h2><p>${esc(restDay.tip)}</p><br>`;
    if (next) {
      const late = next.date < t;
      h += `<section class="k-${esc(next.kind)}"><h2>${next.date === t ? '' : 'Next: '}${esc(next.title)}</h2><p class="muted">${late ? 'Planned for ' + weekday(next.date) + '. Pick up here, no need to double up.' : next.date === t ? next.items.length + ' exercises' : 'Planned for ' + relative(next.date)}</p>${next.tip ? `<p class="tip">${esc(next.tip)}</p>` : ''}${preview(next.items)}`;
      h += `<div class="row">${late ? `<button class="chip" data-act="skipday" data-id="${esc(next.id)}">Skip this one</button>` : ''}<button class="chip" data-act="blank">Log something else</button></div></section>`;
      bar(`<button class="btn" data-act="start" data-id="${esc(next.id)}">Start ${esc(next.title)}</button>`);
    } else {
      h += `<h2>Nothing planned</h2><p>You’ve reached the end of the plan. Load a new plan from Backup, or log a workout as you go.</p>`;
      bar(`<button class="btn" data-act="blank">Log a workout</button>`);
    }
    return h;
  },

  plan() {
    const days = planDays();
    let h = `<h1>Plan</h1><p class="muted">${esc(meta('block')?.name || '')}</p>`;
    if (!days.length) return h + `<p>No plan yet. Load your training file from <button class="link" data-act="backup">Backup</button>.</p>`;
    const row = p => `<li class="k-${esc(p.kind)}"><a href="#day/${esc(p.id)}">${plate(p, day(p.date).getDate())}<span><b>${esc(p.title)}</b><span class="small muted">${weekday(p.date)}${planState(p) === 'skipped' ? ', skipped' : p.date === today() ? ', today' : ''}${p.orig ? ', edited' : ''}</span></span></a></li>`;
    const seen = new Set();
    for (const f of phases()) {
      const d = days.filter(p => p.date >= f.from && p.date <= f.to); d.forEach(p => seen.add(p.id));
      h += `<section class="phase"><h2>${esc(f.name)}</h2><p class="muted">${short(f.from)} to ${short(f.to)}. ${esc(f.note)}</p><ul class="list">${d.map(row).join('')}</ul></section>`;
    }
    const rest = days.filter(p => !seen.has(p.id));
    if (rest.length) h += `<section class="phase"><h2>Other days</h2><ul class="list">${rest.map(row).join('')}</ul></section>`;
    return h;
  },

  day(id) {
    const p = db.plan[id]; if (!p) return missing('#plan');
    const done = planSession(p), st = planState(p);
    let h = `<div class="k-${esc(p.kind)}"><a class="back" href="#plan" aria-label="Back to plan">‹</a><h1>${esc(p.title)}</h1><p class="muted">${weekday(p.date)}, ${short(p.date)}${p.step ? ', ' + esc(p.step) : ''}</p>${p.tip ? `<p class="tip">${esc(p.tip)}</p>` : ''}`;
    if (done) h += `<p class="notice">Done ${short(done.date)}. <a href="#session/${esc(done.id)}">See what you logged</a></p>`;
    if (planEditing) {
      h += `<p class="muted">Changes save as you type and only affect this day.</p><label class="small muted" for="pd">Date</label><input class="field" type="date" id="pd" data-plan="date" value="${esc(p.date)}">`;
      h += p.items.map((i, n) => {
        const { at, work } = splitMax(i), vs = new Set(work.map(s => s.v)), ws = new Set(i.sets.map(s => s.w));
        const f = (k, label, val, mixed) => `<label>${label}<input class="field num" inputmode="decimal" data-plan="${k}" data-n="${n}" value="${esc(val ?? '')}" placeholder="${mixed ? 'mixed' : '–'}"></label>`;
        return `<div class="planedit"><h3>${esc(exercise(i.ex).name)}</h3><div class="trio">${f('sets', 'Sets', work.length)}${f('v', i.unit === 'reps' ? 'Reps' : i.unit === 'time' ? 'Seconds' : esc(i.unit), vs.size === 1 ? [...vs][0] : '', vs.size > 1)}${f('w', i.two ? 'kg each' : 'kg', ws.size === 1 ? [...ws][0] : '', ws.size > 1)}</div>${i.unit === 'reps' ? `<div class="row maxrow" role="group" aria-label="Max set for ${esc(exercise(i.ex).name)}"><span class="small muted">Plus a max set</span>${[['', 'No'], ['first', 'First'], ['last', 'Last']].map(([k, t]) => `<button class="chip" data-act="plan-max" data-n="${n}" data-at="${k}" aria-pressed="${at === k}">${t}</button>`).join('')}</div>` : ''}<div class="row"><button class="chip" data-act="plan-swap" data-n="${n}">Swap</button><button class="chip" data-act="plan-remove" data-n="${n}">Remove</button>${n ? `<button class="chip" data-act="plan-up" data-n="${n}">Move up</button>` : ''}</div></div>`;
      }).join('');
      h += `<br><div class="row"><button class="chip" data-act="plan-add">Add exercise</button>${p.orig ? '<button class="chip" data-act="plan-reset">Undo all edits</button>' : ''}</div>`;
      bar(`<button class="btn" data-act="plan-done">Done editing</button>`);
    } else {
      h += parts(p.items, l => preview(l));
      h += `<div class="row"><button class="chip" data-act="plan-edit">Edit or move</button>${!done && p.kind !== 'rest' ? `<button class="chip" data-act="${st === 'skipped' ? 'unskip' : 'skipday'}" data-id="${esc(p.id)}">${st === 'skipped' ? 'Put it back' : 'Skip'}</button>` : ''}</div>`;
      if (!done && p.kind !== 'rest') bar(active() ? `<button class="btn" data-act="resume" data-id="${esc(active().id)}">Keep logging ${esc(active().title)}</button>` : `<button class="btn" data-act="start" data-id="${esc(p.id)}">Start ${esc(p.title)}</button>`);
    }
    return h + '</div>';
  },

  log(id) {
    const s = db.sessions[id]; if (!s || s.deleted) return missing('#today');
    const live = s.status === 'active', shown = s.items.filter(i => !quick || i.core || doneSets(i).length || i.part === 'Added');
    let h = `<div class="k-${esc(s.kind)}"><div class="top"><div><a class="back" href="${live ? '#today' : '#session/' + esc(s.id)}" aria-label="Back">‹</a></div><div class="row">${live && !arranging && s.items.some(i => i.core) && s.items.some(i => !i.core) ? `<button class="chip" data-act="quick" aria-pressed="${quick}">Short on time</button>` : ''}${s.items.length && !arranging ? '<button class="chip" data-act="arrange">Edit list</button>' : ''}</div></div><h1>${esc(s.title)}</h1>`;
    if (arranging) {
      h += `<p class="muted">Drag <span class="gripmark" aria-hidden="true">${GRIP}</span> to reorder. Your logged sets stay with each exercise.</p>` + arrangeList(s) + `<br><div class="row"><button class="chip" data-act="add">Add exercise</button></div></div>`;
      bar(`<button class="btn" data-act="arrange">Done</button>`);
      return h;
    }
    if (quick) h += `<p class="muted">Showing the work that matters most. The rest is hidden, not deleted.</p>`;
    else if (s.tip && !s.items.some(i => doneSets(i).length)) h += `<p class="tip">${esc(s.tip)}</p>`;
    h += parts(shown, l => l.map(i => i.id === openItem ? openCard(s, i) : closedCard(i)).join(''));
    h += `<br><div class="row"><button class="chip" data-act="add">Add exercise</button></div></div>`;
    const next = shown.find(i => !settled(i) && i.id !== openItem), cur = shown.find(i => i.id === openItem);
    const timer = !live ? '' : s.restUntil ? `<div class="resting k-${esc(s.kind)}" id="resting"><span class="left num" id="left"></span><span id="restmsg" role="status"></span><button class="chip" data-act="rest-more">+30 s</button><button class="chip" data-act="rest-skip" id="restskip">Skip</button><i id="restbar"></i></div>` : `<div class="timer num" id="timer" aria-hidden="true"></div>`;
    if (!live) bar(`<button class="btn" data-act="saved">Done editing</button>`);
    else if (next && (!cur || settled(cur))) bar(timer + `<button class="btn" data-act="open" data-id="${esc(next.id)}">Next: ${esc(label(next))}</button>`);
    else bar(timer + `<button class="btn ${shown.length && shown.every(settled) ? '' : 'line'}" data-act="finish">Finish workout</button>`);
    return h;
  },

  session(id) {
    const s = db.sessions[id]; if (!s || s.deleted) return missing('#history');
    const items = s.items.filter(i => entryText(i));
    return `<a class="back" href="#history" aria-label="Back to history">‹</a><h1>${esc(s.title)}</h1><p class="muted">${weekday(s.date)}, ${short(s.date)}${s.source === 'pt' ? ', from your PT notes' : s.source === 'gym' ? ', from your GYM notes' : ''}</p>${s.note ? `<p class="tip">${esc(s.note)}</p>` : ''}<br>` +
      items.map(i => `<div class="hist"><b>${[i.ex, ...(i.also || [])].map(x => `<a href="#exercise/${esc(x)}">${esc(exercise(x).name)}</a>`).join(', ')}</b><br>${esc(entryText(i))}</div>`).join('') +
      (s.source === 'app' ? `<br><div class="row"><button class="chip" data-act="editlog" data-id="${esc(s.id)}">Edit</button><button class="chip" data-act="delete" data-id="${esc(s.id)}">Delete</button></div>` : '');
  },

  history() {
    let h = '<h1>History</h1>', m = '';
    const list = finished();
    if (!list.length) return h + '<p>Workouts you finish show up here.</p>';
    for (const s of list) {
      const k = fmt(s.date, { month: 'long', year: 'numeric' });
      if (k !== m) { h += (m ? '</ul>' : '') + `<section class="phase"><h2>${k}</h2></section><ul class="list">`; m = k; }
      const kind = s.kind || db.plan[s.planId]?.kind || 'other';
      h += `<li class="k-${esc(kind)}"><a href="#session/${esc(s.id)}"><span class="plate on">${day(s.date).getDate()}</span><span><b>${esc(s.title)}</b><span class="small muted">${weekday(s.date)}, ${s.items.filter(i => entryText(i)).length} logged</span></span></a></li>`;
    }
    return h + '</ul>';
  },

  exercises() {
    const cats = [...new Set(allExercises().map(e => e.cat))];
    bar(`<button class="btn" data-act="ex-new">Add an exercise</button>`);
    return `<h1>Exercises</h1><br><input class="field" type="search" id="q" placeholder="Search, e.g. BSS or hammy" aria-label="Search exercises" value="${esc(search)}" autocomplete="off"><div style="height:8px"></div><select class="field" id="cat" aria-label="Category"><option value="">All categories</option>${cats.map(c => `<option ${c === category ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select><ul class="list" id="found">${found()}</ul>`;
  },

  exercise(id) {
    const e = exercise(id), h = historyOf(id), mine = db.exercises[id];
    if (mine) bar(`<button class="btn line" data-act="ex-edit" data-id="${esc(id)}">Edit ${esc(e.name)}</button>`);
    return `<a class="back" href="#exercises" aria-label="Back to exercises">‹</a><h1>${esc(e.name)}</h1><p class="muted">${esc(e.cat)}${e.gear && e.gear !== 'none' ? ', ' + esc(e.gear) : ''}${mine ? ', ' + esc(UNITS.find(u => u[0] === e.unit)?.[1].toLowerCase() || e.unit) + (e.side ? ' per ' + esc(e.side) : '') : ''}</p>${e.cue ? `<p class="tip">${esc(e.cue)}</p>` : ''}${e.aka.length ? `<p class="small muted">Also written as: ${esc(e.aka.join(', '))}</p>` : ''}${progressBlock(id)}${bestsBlock(id)}<h2 class="part">History</h2>` +
      (h.length ? h.map(x => `<div class="hist"><b><a href="#session/${esc(x.s.id)}">${short(x.s.date)}</a></b><br>${esc(x.text)}</div>`).join('') : '<p>Not logged yet.</p>');
  }
};
const missing = back => `<h1>Not found</h1><p>This item isn’t on this phone. <a href="${back}">Go back</a></p>`;
/* Where to reopen a workout: the exercise you were in the middle of, or the first unfinished one. */
const resumeAt = s => (s.items.filter(i => doneSets(i).length && !settled(i)).sort((a, b) => (doneSets(b).at(-1).at || '').localeCompare(doneSets(a).at(-1).at || ''))[0] || s.items.find(i => !settled(i)) || s.items[0])?.id;
const settled = i => i.skipped || (i.sets.length > 0 && i.sets.every(s => s.done));
function parts(items, draw) {
  let h = '', buf = [], cur;
  const flush = () => { if (buf.length) h += (cur ? `<p class="part">${esc(cur)}</p>` : '') + draw(buf); buf = []; };
  for (const i of items) { if ((i.part || '') !== cur) { flush(); cur = i.part || ''; } buf.push(i); }
  flush(); return h;
}
/* Your own exercises: name, category, what you count and whether it's per side. Logged workouts keep their own copy of the unit, so editing never changes history. */
const UNITS = [['reps', 'Reps'], ['s', 'Seconds'], ['min', 'Minutes'], ['m', 'Meters']], SIDES = [['', 'Both sides'], ['leg', 'Per leg'], ['arm', 'Per arm'], ['side', 'Per side']];
function exForm(e) {
  const cats = [...new Set(['My exercises', ...allExercises().map(x => x.cat)])];
  const pick = (k, list, now) => `<div class="restpick two" role="group" aria-label="${k === 'unit' ? 'What you count' : 'Sides'}">${list.map(([v, t]) => `<button class="chip" data-act="ex-pick" data-k="${k}" data-v="${esc(v)}" aria-pressed="${v === now}">${t}</button>`).join('')}</div>`;
  openSheet(`<div class="top"><h2>${e.id ? 'Edit exercise' : 'Add an exercise'}</h2>${CLOSE}</div><div class="stack"><label class="small muted" for="xn">Name</label><input class="field" id="xn" maxlength="80" autocomplete="off" value="${esc(e.name)}" aria-describedby="xmsg"><p class="small" id="xmsg" role="status"></p><label class="small muted" for="xc">Category</label><select class="field" id="xc">${cats.map(c => `<option ${c === e.cat ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select><span class="small muted">What you count</span>${pick('unit', UNITS, e.unit)}<span class="small muted">Sides</span>${pick('side', SIDES, e.side)}<button class="btn" data-act="ex-save" data-id="${esc(e.id || '')}">Save</button></div>`);
}
const found = () => {
  const l = allExercises().filter(e => (!category || e.cat === category) && (!search.trim() || matches(e, search.trim())));
  return l.map(e => `<li><a href="#exercise/${esc(e.id)}"><span><b>${esc(e.name)}</b><span class="small muted">${esc(e.cat)}</span></span></a></li>`).join('') || '<li><br>No match. Tap Add an exercise to make your own.</li>';
};
function welcome() {
  bar('<button class="btn" data-act="import">Load my training file</button>');
  return `<h1>Training Log</h1><br><p>Load your training file to bring in your plan and past workouts. It stays on this phone.</p><br><p class="muted">Save <b>my-training-data.json</b> to Files on your iPhone first, then tap the button below and pick it.</p><br><button class="link" data-act="blank">Start without a file</button>`;
}

/* ---------- Workout cards ---------- */
/* Move an exercise one place up or down. Moving past the edge of a part (say from Warm-up into Main) first makes it part of that one, so it stays where you put it. Returns false at the ends. */
function moveItem(items, n, d) {
  const m = n + d; if (m < 0 || m >= items.length) return false;
  const x = items[n], y = items[m];
  if ((x.part || '') !== (y.part || '')) { x.part = y.part; return true; }
  items[n] = y; items[m] = x; return true;
}
/* Edit list: one flat list of part headings and exercise rows, so a row can be dragged past a heading into another part.
   Each row has a big grip on the right to drag, and Swap (only before any set is logged, as in the card) and Remove. */
const GRIP = '<svg viewBox="0 0 24 24" width="24" height="24"><path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';
function arrangeList(s) {
  let h = '', cur = null;
  s.items.forEach((i, n) => {
    if ((i.part || '') !== cur) { cur = i.part || ''; h += `<p class="part" data-part="${esc(cur)}"${cur ? '' : ' hidden'}>${esc(cur)}</p>`; }
    h += arrangeRow(s, i);
  });
  return `<div class="dragl">${h}</div>`;
}
function arrangeRow(s, i) {
  const n = s.items.indexOf(i), d = doneSets(i).length, name = label(i);
  return `<div class="ex arrange" data-n="${n}"><div class="t"><b>${i.ss ? esc(i.ss) + '. ' : ''}${esc(name)}</b><span class="small muted">${i.skipped ? 'Skipped' : d ? `${d} of ${i.sets.length} ${i.sets.length === 1 ? 'set' : 'sets'} logged` : esc(setsText(i.sets, i))}</span>` +
    `<div class="row">${d ? '' : `<button class="chip" data-act="ex-swap" data-n="${n}" aria-label="Swap ${esc(name)}">Swap</button>`}<button class="chip" data-act="ex-remove" data-n="${n}" aria-label="Remove ${esc(name)}">Remove</button></div></div>` +
    `<button class="grip" data-n="${n}" aria-label="Reorder ${esc(name)}. Drag, or use the up and down arrow keys.">${GRIP}</button></div>`;
}
/* The new order after a drag: seq lists the part headings ({ part }) and exercises ({ n }, index into items) as they now stand on screen.
   Each exercise takes the part of the heading above it. Returns the items unchanged if seq doesn't account for every one. */
function placeItems(items, seq) {
  let part = ''; const out = [];
  for (const t of seq) {
    if ('part' in t) { part = t.part; continue; }
    const i = items[t.n]; if (!i || out.includes(i)) continue;
    if ((i.part || '') !== part) i.part = part;
    out.push(i);
  }
  return out.length === items.length ? out : items;
}
function closedCard(i) {
  const d = doneSets(i).length, all = settled(i);
  return `<div class="ex ${all ? 'done' : ''}"><button class="head" data-act="open" data-id="${esc(i.id)}"><span class="plate ${all && !i.skipped ? 'on' : i.skipped ? 'rest' : ''}" style="--s:34px">${all && !i.skipped ? CHECK : ''}</span><span class="t"><b>${i.ss ? esc(i.ss) + '. ' : ''}${esc(label(i))}</b><span class="small muted">${i.skipped ? 'Skipped' : esc(setsText(d ? doneSets(i) : i.sets, i))}</span></span><span class="dots num">${d && !all ? d + ' of ' + i.sets.length : i.opt && !d ? 'Optional' : ''}</span></button></div>`;
}
function openCard(s, i) {
  const e = exercise(i.ex), last = lastTime(i.ex, s.id, !!i.lb), d = doneSets(i).length, left = i.sets.filter(x => !x.done);
  const feel = last?.items?.find(x => x.feel)?.feel;
  const hint = feel === 'hard' ? 'That felt hard. If it does again, drop about 5%.' : feel === 'easy' && i.sets.some(x => x.w != null) ? 'That felt easy. Add ' + (i.lb ? '5 lb' : '2.5 kg') + ' if today’s first set does too.' : '';
  let h = `<div class="ex open" id="open"><h2>${i.ss ? esc(i.ss) + '. ' : ''}${esc(label(i))}</h2>`;
  if (i.target.length) h += `<p class="target num">${esc(setsText(i.target, { ...i, lb: false }, i.lb))}</p>`;
  h += `<div class="facts">${i.note ? `<p>${esc(i.note)}</p>` : ''}${e.cue ? `<p class="muted">${esc(e.cue)}</p>` : ''}${last ? `<p><b>${last.similar ? 'Closest match, ' + esc(last.similar) + ', ' : 'Last time, '}${short(last.date)}:</b> ${esc(last.text)}</p>` : ''}${hint ? `<p>${hint}</p>` : ''}</div>`;
  if (i.skipped) return h + `<button class="btn line" data-act="unskip-ex">Bring it back</button></div>`;
  if (i.sets.some(x => x.w != null) || (editing != null && weighted(i))) h += `<div class="units" role="group" aria-label="Weight unit"><button data-act="unit" data-u="kg" aria-pressed="${!i.lb}">kg</button><button data-act="unit" data-u="lb" aria-pressed="${!!i.lb}">lb</button></div>`;
  h += warmRows(i);
  i.sets.forEach((x, n) => {
    h += `<div class="set ${x.done ? 'ok' : ''}"><span class="n num">${n + 1}</span><button class="val num" data-act="edit" data-n="${n}" aria-expanded="${editing === n}" aria-label="Change set ${n + 1}">${x.w != null ? `${i.two ? '2×' : ''}${show(x.w, i.lb)} <small>${i.lb ? 'lb' : 'kg'}</small> × ` : ''}${x.v == null ? (x.max ? 'Max <small>tap to enter reps</small>' : '<small>tap to enter</small>') : i.unit === 'reps' ? x.v + (x.w == null ? ' <small>reps</small>' : '') + (x.max ? ' <small class="maxtag">max</small>' : '') : esc(amount(x.v, i.unit))}${i.side && x.v != null ? ` <small>per ${esc(i.side)}</small>` : ''}${plateLine(i, x)}</button><button class="plate ${x.done ? 'on' : ''}" data-act="tick" data-n="${n}" aria-pressed="${!!x.done}" aria-label="Log set ${n + 1}">${x.done ? CHECK : ''}</button></div>`;
    if (editing === n) h += editor(i, x, n);
  });
  h += '<div class="after">';
  if (left.length > 1 && left.every(x => x.v != null)) h += `<button class="btn line" data-act="all">Log ${d ? 'the rest' : 'all ' + i.sets.length + ' sets'} as shown</button>`;
  if (d && e.cat !== 'Mobility' && e.cat !== 'Prep' && !i.test) h += `<div><p class="small muted" id="fl" style="margin-bottom:6px">How many good reps were left?</p><div class="feel" role="group" aria-labelledby="fl">${[['easy', 'Easy', '4 or more'], ['good', 'Good', '2 or 3'], ['hard', 'Hard', '0 or 1']].map(([k, a, b]) => `<button class="chip" data-act="feel" data-k="${k}" aria-pressed="${i.feel === k}">${a}<small>${b}</small></button>`).join('')}</div></div>`;
  h += `<input class="field" id="memo" placeholder="Add a note" aria-label="Note for this exercise" value="${esc(i.memo)}" autocomplete="off">`;
  h += `<div class="row"><button class="chip" data-act="swap">Swap</button><button class="chip" data-act="rest">${restFor(i) ? 'Rest ' + clock(restFor(i)) : 'No timer'}</button><button class="chip" data-act="plus">Add set</button>${i.sets.length > 1 && !i.sets[i.sets.length - 1].done ? '<button class="chip" data-act="minus">Remove set</button>' : ''}${d ? '' : '<button class="chip" data-act="skip-ex">Skip</button>'}</div></div></div>`;
  return h;
}
/* Warm-ups sit above the work sets until the first work set is logged, then shrink to one line, so a mis-tap can still be undone. They never count as work sets. */
function warmRows(i) {
  const l = warmups(i), done = l.filter(x => x.done), unit = i.lb ? 'lb' : 'kg';
  if (doneSets(i).length) {
    if (!done.length) return '';
    const plates = done.filter(x => !x.bar).map(x => show(x.w, i.lb));
    return `<p class="warmed small muted">Warm-up: ${esc([...(done.some(x => x.bar) ? ['bar'] : []), ...plates].join(', '))}${plates.length ? ' ' + unit : ''}</p>`;
  }
  if (!l.length) return '';
  const load = x => x.bar ? 'Bar' : `${i.two ? '2×' : ''}${esc(show(x.w, i.lb))} <small>${unit}</small>`;
  return `<p class="part warmhead">Warm-up</p>` + l.map((x, n) => `<div class="set warm ${x.done ? 'ok' : ''}"><span class="n"></span><span class="val num"><span>${load(x)} × ${esc(x.v)}</span>${x.bar ? '' : plateLine(i, x)}</span><button class="plate ${x.done ? 'on' : ''}" data-act="warm" data-n="${n}" aria-pressed="${!!x.done}" aria-label="Log warm-up ${n + 1}">${x.done ? CHECK : ''}</button></div>`).join('') + `<p class="part warmhead">Work sets</p>`;
}
const weighted = i => !['min', 'time', 'cm'].includes(i.unit);
function editor(i, x, n) {
  const step = (k, label, val) => `<div class="step"><span>${label}</span><button data-act="bump" data-k="${k}" data-d="-1" data-n="${n}" aria-label="Less ${label}">−</button><input inputmode="decimal" data-set="${k}" data-n="${n}" aria-label="${label}" value="${val ?? ''}" placeholder="0"><button data-act="bump" data-k="${k}" data-d="1" data-n="${n}" aria-label="More ${label}">+</button></div>`;
  let h = '<div class="edit">';
  if (weighted(i)) h += step('w', (i.lb ? 'lb' : 'kg') + (i.two ? ' each' : ''), show(x.w, i.lb));
  if (i.unit === 'time') h += step('mm', 'Min', x.v == null ? null : Math.floor(x.v / 60)) + step('ss', 'Sec', x.v == null ? null : Math.round(x.v % 60));
  else h += step('v', { reps: 'Reps', s: 'Seconds', m: 'Meters', lap: 'Laps', min: 'Minutes', cm: 'cm' }[i.unit] || 'Reps', x.v);
  if (i.unit === 'reps' && !i.test) h += `<button class="chip maxchip" data-act="set-max" data-n="${n}" aria-pressed="${!!x.max}">Max set: as many reps as I can</button>`;
  return h + `</div>`;
}
const num = t => { const n = parseFloat(String(t).replace(',', '.')); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null; };
/* Changing a set carries forward to the sets after it that are not logged yet and had the same value.
   Not for a measured result that started blank (a shuttle time, a jump in cm): each attempt is its own number. */
const MEASURED = ['s', 'cm', 'time'];
function changeSet(i, n, k, val) {
  const x = i.sets[n];
  if (k === 'mm' || k === 'ss') {
    const m = Math.floor((x.v || 0) / 60), sec = (x.v || 0) % 60;
    const v = k === 'mm' ? (val || 0) * 60 + sec : m * 60 + (val || 0); x.v = v || null; return;
  }
  const old = x[k]; x[k] = val;
  if (x.done || i.test || (k === 'v' && (x.max || (old == null && MEASURED.includes(i.unit))))) return;
  for (let j = n + 1; j < i.sets.length; j++) if (!i.sets[j].done && !(k === 'v' && i.sets[j].max) && i.sets[j][k] === old) i.sets[j][k] = val;
}

/* ---------- Backup ---------- */
function backupNotice() {
  const since = meta('lastBackup') || '', unsaved = finished().filter(s => s.source === 'app' && s.updatedAt > since);
  if (!unsaved.length) return '';
  const oldest = unsaved.map(s => s.updatedAt).sort()[0];
  if (Date.now() - new Date(oldest) < 6 * 864e5) return '';
  return `<div class="notice"><b>Back up your log</b><br>${unsaved.length} ${unsaved.length === 1 ? 'workout is' : 'workouts are'} only on this phone.<div class="row"><button class="chip" data-act="export">Save a backup</button></div></div>`;
}
async function exportData() {
  const at = new Date().toISOString();
  const data = { app: 'training-log', format: 1, exportedAt: at, block: meta('block') || null, plan: Object.values(db.plan), sessions: Object.values(db.sessions), exercises: Object.values(db.exercises), settings: { rest: meta('rest') || {} } };
  const name = 'training-backup-' + today() + '.json', file = new File([JSON.stringify(data, null, 1)], name, { type: 'application/json' });
  try {
    if (/iPhone|iPad|Android/.test(navigator.userAgent) && navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] });
    else { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
  } catch (e) { if (e.name !== 'AbortError') toast('The backup could not be saved. Try again.'); return; }
  await setMeta('lastBackup', at); closeSheet(); render(); toast('Backup saved');
}
/* Merge by id. The most recently changed copy of each record wins, so loading an old file never wipes newer work. */
async function importData(text) {
  let d; try { d = JSON.parse(text); } catch { return toast('That file isn’t a training file.'); }
  if (d?.app !== 'training-log' || d.format !== 1) return toast('That file isn’t a training file.');
  const okId = x => x && typeof x.id === 'string' && /^[\w-]{1,80}$/.test(x.id);
  const okDate = x => typeof x.date === 'string' && /^\d{4}-\d\d-\d\d$/.test(x.date) && !isNaN(day(x.date));
  const okItems = (x, raw) => Array.isArray(x.items) && x.items.every(i => i && typeof i.ex === 'string' && ((raw && typeof i.raw === 'string') || (Array.isArray(i.sets) && i.sets.every(s => s && [s.v, s.w].every(n => n == null || typeof n === 'number')))) && (i.warm == null || (Array.isArray(i.warm) && i.warm.every(x => x && typeof x.w === 'number' && typeof x.v === 'number'))));
  const plan = d.plan ?? [], ses = d.sessions ?? [], exs = d.exercises ?? [];
  const good = [plan, ses, exs].every(Array.isArray) && plan.every(x => okId(x) && okDate(x) && okItems(x)) && ses.every(x => okId(x) && okDate(x) && okItems(x, true)) && exs.every(x => okId(x) && typeof x.name === 'string' && Array.isArray(x.aka));
  if (!good) return toast('That file is damaged, so nothing was changed.');
  const newer = (store, list) => list.filter(x => !db[store][x.id] || (x.updatedAt || '') > (db[store][x.id].updatedAt || ''));
  const running = active();
  const p = newer('plan', plan), s = newer('sessions', ses).map(x => x.status === 'active' && running && x.id !== running.id ? { ...x, status: 'done' } : x), e = newer('exercises', exs);
  if (p.length) await db.put('plan', p); if (s.length) await db.put('sessions', s); if (e.length) await db.put('exercises', e);
  if (d.block && Array.isArray(d.block.phases) && (!meta('block') || d.exportedAt > (meta('blockAt') || ''))) { await setMeta('block', d.block); await setMeta('blockAt', d.exportedAt || ''); }
  const rest = Object.entries(d.settings?.rest || {}).filter(([k, v]) => /^[\w-]{1,80}$/.test(k) && REST_CHOICES.includes(v));
  if (rest.length) await setMeta('rest', { ...Object.fromEntries(rest), ...meta('rest') });
  navigator.storage?.persist?.().catch(() => {});
  closeSheet(); go('#today'); toast(`Loaded ${p.length} planned days and ${s.length} workouts`);
}

/* ---------- Sheets ---------- */
const sheet = $('#sheet');
const openSheet = h => { sheet.innerHTML = h; if (!sheet.open) sheet.showModal(); };
const closeSheet = () => sheet.open && sheet.close();
sheet.addEventListener('click', e => { if (e.target === sheet) closeSheet(); });
let pick = null;
function picker(title, group, cb, not) {
  pick = { group, cb, not };
  openSheet(`<div class="top"><h2>${esc(title)}</h2>${CLOSE}</div><br><input class="field" type="search" id="pq" placeholder="Search all exercises" aria-label="Search all exercises" autocomplete="off"><ul class="list" id="plist">${pickList('')}</ul>`);
}
function pickList(q) {
  const all = allExercises().filter(e => e.id !== pick.not), l = q ? all.filter(e => matches(e, q)) : pick.group ? all.filter(e => e.group === pick.group) : all;
  return (!q && pick.group ? '<li class="part">Same movement pattern</li>' : '') + l.map(e => `<li><button data-act="picked" data-id="${esc(e.id)}"><span><b>${esc(e.name)}</b><span class="small muted">${esc(e.cat)}</span></span></button></li>`).join('') + (q ? `<li><button data-act="create"><span><b>Create “${esc(q)}”</b></span></button></li>` : '');
}

/* ---------- Actions ---------- */
const current = () => { const s = db.sessions[route()[1]]; return [s, s?.items.find(i => i.id === openItem)]; };
const editPlan = async fn => { const p = db.plan[route()[1]]; if (!p.orig) p.orig = { date: p.date, items: clone(p.items) }; fn(p); await savePlan(p); };
const planItem = id => { const { v, n, ...f } = (x => ({ ex: id, unit: x.unit, side: x.side, sets: x.sets.map(s => ({ v: s.v, w: s.w })), note: '', part: 'Added' }))(freshItem(id)); return { ...f, id: uid('i') }; };
const scrollToOpen = () => requestAnimationFrame(() => { const o = $('#open'); if (o) scrollTo({ top: o.getBoundingClientRect().top + scrollY - 70, behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }); });

const acts = {
  start: b => startWorkout(db.plan[b.dataset.id]),
  blank: () => startWorkout(null),
  resume: b => { const s = db.sessions[b.dataset.id]; openItem = resumeAt(s); editing = null; go('#log/' + s.id); },
  async skipday(b) { const p = db.plan[b.dataset.id]; p.status = 'skipped'; await savePlan(p); render(); toast('Skipped', 'Undo', async () => { p.status = 'planned'; await savePlan(p); render(); }); },
  async unskip(b) { const p = db.plan[b.dataset.id]; p.status = 'planned'; await savePlan(p); render(); },
  open(b) { openItem = openItem === b.dataset.id ? null : b.dataset.id; editing = null; render(); scrollToOpen(); },
  quick() { quick = !quick; const [s, i] = current(); if (quick && i && !i.core && i.part !== 'Added' && !doneSets(i).length) openItem = s.items.find(x => x.core && !settled(x))?.id; editing = null; render(); },
  edit(b) { const n = +b.dataset.n; editing = editing === n ? null : n; render(); },
  async tick(b) {
    const [s, i] = current(), n = +b.dataset.n, x = i.sets[n];
    if (!x.done && x.v == null) { editing = n; render(); $(`[data-set=v][data-n="${n}"],[data-set=mm][data-n="${n}"]`)?.focus(); return; }
    x.done = !x.done; x.at = x.done ? new Date().toISOString() : undefined; editing = null;
    if (s.status === 'active') { if (x.done) { s.lastSetAt = x.at; startRest(s, i); } else stopRest(s); }
    render(); await saveSession(s);
  },
  async all() { const [s, i] = current(), at = new Date().toISOString(); i.sets.forEach(x => { if (!x.done) { x.done = true; x.at = at; } }); s.lastSetAt = at; stopRest(s); editing = null; render(); await saveSession(s); },
  /* Ticking a warm-up logs it and any skipped before it. Unticking one takes it and the ones after it back off. No rest timer: just load the bar. */
  async warm(b) {
    const [s, i] = current(), k = +b.dataset.n, had = i.warm?.length || 0;
    if (k < had) { i.warm = i.warm.slice(0, k); if (!i.warm.length) delete i.warm; }
    else {
      const at = new Date().toISOString();
      i.warm = [...(i.warm || []), ...warmups(i).slice(had, k + 1).map(({ w, v, bar }) => bar ? { w, v, bar, at } : { w, v, at })];
      if (s.status === 'active') { s.lastSetAt = at; stopRest(s); }
    }
    render(); await saveSession(s);
  },
  async 'rest-more'() { const s = current()[0], from = Math.max(Date.now(), +new Date(s.restUntil)); s.restUntil = new Date(from + 30000).toISOString(); s.restSec = Math.max(s.restSec, Math.ceil((from + 30000 - Date.now()) / 1000)); sound.ready(); render(); await saveSession(s); },
  async 'rest-skip'() { const s = current()[0]; stopRest(s); render(); await saveSession(s); },
  rest() {
    const i = current()[1], now = restFor(i);
    openSheet(`<div class="top"><h2>Rest after each set</h2>${CLOSE}</div><p class="muted">${esc(label(i))}. Your choice is remembered for next time.</p><div class="restpick">${REST_CHOICES.map(n => `<button class="chip num" data-act="rest-set" data-n="${n}" aria-pressed="${n === now}">${n ? clock(n) : 'No timer'}</button>`).join('')}</div>`);
  },
  async 'rest-set'(b) { const i = current()[1]; await setMeta('rest', { ...meta('rest'), [i.ex]: +b.dataset.n }); closeSheet(); render(); },
  async bump(b) {
    const [s, i] = current(), n = +b.dataset.n, k = b.dataset.k, x = i.sets[n], d = +b.dataset.d;
    const val = k === 'mm' ? Math.floor((x.v || 0) / 60) : k === 'ss' ? (x.v || 0) % 60 : k === 'w' ? show(x.w, i.lb) : x[k];
    const step = k === 'w' ? (i.lb ? 5 : 2.5) : k === 'v' && i.unit === 's' && !i.test ? 5 : k === 'v' && i.unit === 's' ? 0.1 : k === 'v' && i.unit === 'm' ? 5 : 1;
    let next = Math.max(0, Math.round(((val ?? 0) + d * step) * 100) / 100); if (k === 'ss') next = Math.min(59, next);
    if (k === 'w' && next === 0) next = null;
    changeSet(i, n, k, k === 'w' ? toKg(next, i.lb) : next); render(); await saveSession(s);
  },
  /* Switching units rounds the sets you haven't logged to a weight you can load. Logged sets keep their true weight.
     Switching back restores the original number unless you changed it. */
  async unit(b) {
    const [s, i] = current(), lb = b.dataset.u === 'lb'; if (!!i.lb === lb) return;
    i.lb = lb;
    for (const x of i.sets) if (!x.done && x.w != null) { const was = x.w; x.w = x.alt && x.alt.to === x.w ? x.alt.from : snap(x.w, lb); x.alt = { from: was, to: x.w }; }
    render(); await saveSession(s);
  },
  /* Mark a set as a max set (or not). An unlogged one clears its reps so you enter what you got. */
  async 'set-max'(b) {
    const [s, i] = current(), x = i.sets[+b.dataset.n];
    if (x.max) { delete x.max; if (x.v == null) x.v = i.sets.find(y => !y.max && y.v != null)?.v ?? null; }
    else { x.max = true; if (!x.done) x.v = null; }
    render(); await saveSession(s);
  },
  async feel(b) { const [s, i] = current(); i.feel = i.feel === b.dataset.k ? '' : b.dataset.k; render(); await saveSession(s); },
  async plus() { const [s, i] = current(), l = [...i.sets].reverse().find(x => !x.max) || i.sets[i.sets.length - 1]; i.sets.push({ v: i.test || l.max ? null : l.v, w: l.w, done: false, ...(l.max ? { max: true } : {}) }); render(); await saveSession(s); },
  async minus() { const [s, i] = current(); i.sets.pop(); editing = null; render(); await saveSession(s); },
  async 'skip-ex'() { const [s, i] = current(); i.skipped = true; openItem = s.items.slice(s.items.indexOf(i) + 1).find(x => !settled(x) && (!quick || x.core))?.id || null; editing = null; render(); scrollToOpen(); await saveSession(s); },
  async 'unskip-ex'() { const [s, i] = current(); i.skipped = false; render(); await saveSession(s); },
  arrange() { arranging = !arranging; quick = false; editing = null; render(); },
  'ex-swap'(b) { const s = current()[0], i = s.items[+b.dataset.n]; if (!i.id) i.id = uid('i'); openItem = i.id; acts.swap(); },
  async 'ex-remove'(b) {
    const s = current()[0], n = +b.dataset.n, [x] = s.items.splice(n, 1);
    if (openItem === x.id) openItem = null;
    render(); await saveSession(s);
    toast(`Removed ${label(x)}`, 'Undo', async () => { s.items.splice(n, 0, x); render(); await saveSession(s); });
  },
  swap() {
    const [s, i] = current();
    if (doneSets(i).length) return toast('You’ve already logged sets here. Use Add exercise instead.');
    picker('Swap ' + exercise(i.ex).name, exercise(i.ex).group, async id => {
      const f = freshItem(id), same = f.unit === i.unit, w = lastLoad(id);
      Object.assign(i, { swappedFrom: i.swappedFrom || i.ex, ex: id, unit: f.unit, side: f.side, note: '', two: false, lb: false, sets: same ? i.sets.map(x => ({ v: x.v, w, done: false })) : f.sets, target: [] });
      delete i.warm;
      await saveSession(s); render();
    }, i.ex);
  },
  add() { const s = current()[0]; picker('Add exercise', '', async id => { const f = freshItem(id); s.items.push(f); openItem = f.id; editing = null; await saveSession(s); render(); scrollToOpen(); }); },
  finish() {
    const s = current()[0], n = s.items.reduce((a, i) => a + doneSets(i).length, 0), left = s.items.filter(i => !settled(i) && !i.opt).length;
    openSheet(`<h2>Finish ${esc(s.title)}?</h2><p>${n} ${n === 1 ? 'set' : 'sets'} logged.${left ? ` ${left} ${left === 1 ? 'exercise isn’t' : 'exercises aren’t'} complete, and that’s fine.` : ''}</p><div class="stack"><textarea class="field" id="snote" placeholder="How did it go? Anything sore?" aria-label="Workout note">${esc(s.note)}</textarea>${n ? '<button class="btn" data-act="finished">Save workout</button>' : ''}<button class="btn line" data-act="close">Keep going</button><button class="link" data-act="discard">Discard this workout</button></div>`);
  },
  async finished() { const s = current()[0]; s.note = $('#snote').value.trim(); s.status = 'done'; stopRest(s); s.finishedAt = new Date().toISOString(); await saveSession(s); closeSheet(); go('#today');
    /* One tap to back up while it's fresh. The share sheet needs a tap, so this asks rather than saving by itself. */
    toast('Workout saved. Back it up?', 'Back up', exportData, 10000);
  },
  async discard() { const s = current()[0]; s.deleted = true; s.status = 'discarded'; await saveSession(s); closeSheet(); go('#today'); toast('Discarded', 'Undo', async () => { s.deleted = false; s.status = 'active'; await saveSession(s); go('#log/' + s.id); }); },
  async delete(b) { const s = db.sessions[b.dataset.id]; s.deleted = true; await saveSession(s); go('#history'); toast('Deleted', 'Undo', async () => { s.deleted = false; await saveSession(s); render(); }); },
  editlog(b) { quick = false; openItem = null; go('#log/' + b.dataset.id); },
  saved() { go('#session/' + route()[1]); },
  'plan-edit'() { planEditing = true; render(); },
  'plan-done'() { planEditing = false; render(); },
  async 'plan-remove'(b) { await editPlan(p => p.items.splice(+b.dataset.n, 1)); render(); },
  async 'plan-up'(b) { const n = +b.dataset.n; await editPlan(p => { const a = p.items[n - 1]; const x = p.items[n]; x.part = a.part; p.items[n - 1] = x; p.items[n] = a; }); render(); },
  'plan-swap'(b) { const n = +b.dataset.n, i = db.plan[route()[1]].items[n]; picker('Swap ' + exercise(i.ex).name, exercise(i.ex).group, async id => { await editPlan(p => { const f = planItem(id); if (f.unit === i.unit) f.sets = i.sets.map(s => ({ v: s.v, w: null })); p.items[n] = { ...f, part: i.part, core: i.core }; }); render(); }, i.ex); },
  async 'plan-max'(b) { await editPlan(p => withMax(p.items[+b.dataset.n], b.dataset.at)); render(); },
  'plan-add'() { picker('Add exercise', '', async id => { await editPlan(p => p.items.push(planItem(id))); render(); }); },
  async 'plan-reset'() { const p = db.plan[route()[1]]; p.date = p.orig.date; p.items = p.orig.items; delete p.orig; await savePlan(p); render(); },
  backup() {
    const last = meta('lastBackup');
    openSheet(`<div class="top"><h2>Backup</h2>${CLOSE}</div><p>Your log lives only on this phone. Save a backup to iCloud Drive every week or so.</p><p class="muted">${last ? 'Last backup: ' + short(iso(new Date(last))) : 'No backup yet'}. ${finished().length} workouts stored.</p><div class="stack"><button class="btn" data-act="export">Save a backup</button><button class="btn line" data-act="import">Load a file</button></div>`);
  },
  export: exportData,
  import: () => $('#file').click(),
  close: closeSheet,
  async picked(b) { const cb = pick.cb; closeSheet(); await cb(b.dataset.id); },
  async create() {
    const name = $('#pq').value.trim(), cb = pick.cb; if (!name) return;
    const e = { id: uid('x'), name, cat: 'My exercises', group: pick.group || '', gear: '', unit: 'reps', side: '', aka: [], cue: '' };
    await db.put('exercises', touch(e)); closeSheet(); await cb(e.id);
  },
  'ex-new'() { exForm({ name: search.trim(), cat: category || 'My exercises', unit: 'reps', side: '' }); },
  'ex-edit'(b) { exForm(db.exercises[b.dataset.id]); },
  'ex-pick'(b) { b.parentElement.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); },
  async 'ex-save'(b) {
    const name = $('#xn').value.trim().slice(0, 80), val = k => $(`#sheet [data-k="${k}"][aria-pressed="true"]`)?.dataset.v ?? '';
    const same = allExercises().find(x => x.name.toLowerCase() === name.toLowerCase() && x.id !== b.dataset.id);
    if (!name || same) { $('#xmsg').textContent = same ? `${same.name} is already in the list. Pick another name.` : 'Give it a name.'; return $('#xn').focus(); }
    const e = b.dataset.id ? db.exercises[b.dataset.id] : { id: uid('x'), group: '', gear: '', aka: [], cue: '' };
    Object.assign(e, { name, cat: $('#xc').value || 'My exercises', unit: val('unit') || 'reps', side: val('side') });
    await db.put('exercises', touch(e)); closeSheet(); search = ''; go('#exercise/' + e.id); toast(b.dataset.id ? 'Saved' : 'Added ' + name);
  },
  /* Not hideToast(): that is a quiet moment for an update, and the app must not reload while the action runs. */
  toastact() { const f = toastFn; clearTimeout(toastT); $('#toast').classList.remove('show'); f?.(); }
};
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  Promise.resolve(acts[b.dataset.act]?.(b)).catch(err => console.error(err));
});
/* Drag to reorder in the edit list. The row follows the finger and swaps places in the list as it passes the middle of its
   neighbors, headings included, so dropping below a heading moves it into that part. Near the top or bottom the page scrolls. */
let drag = null;
document.addEventListener('pointerdown', e => {
  const g = e.target.closest?.('.grip'); if (!g || e.button > 0 || drag) return;
  e.preventDefault(); try { g.setPointerCapture(e.pointerId); } catch {}
  const row = g.closest('.ex'), r = row.getBoundingClientRect();
  drag = { row, list: row.parentNode, id: e.pointerId, y: e.clientY, grab: e.clientY - r.top };
  row.classList.add('lift'); dragLoop();
});
document.addEventListener('pointermove', e => { if (drag && e.pointerId === drag.id) { e.preventDefault(); drag.y = e.clientY; } }, { passive: false });
function dragStep() {
  const { row, list } = drag, mid = el => { const r = el.getBoundingClientRect(); return r.top + r.height / 2; };
  row.style.transform = '';
  const h = row.offsetHeight, c = drag.y - drag.grab + h / 2;
  let x;
  while ((x = row.nextElementSibling) && c > mid(x)) list.insertBefore(x, row);
  while ((x = row.previousElementSibling) && x !== list.firstElementChild && c < mid(x)) list.insertBefore(row, x);
  row.style.transform = `translateY(${drag.y - drag.grab - row.getBoundingClientRect().top}px)`;
}
function dragLoop() {
  if (!drag) return;
  const edge = 90, bottom = innerHeight - ($('#bar')?.offsetHeight || 0);
  if (drag.y < edge) scrollBy(0, -Math.ceil((edge - drag.y) / 6));
  else if (drag.y > bottom - edge) scrollBy(0, Math.ceil((drag.y - bottom + edge) / 6));
  dragStep(); requestAnimationFrame(dragLoop);
}
async function dragEnd(e) {
  if (!drag || e.pointerId !== drag.id) return;
  const { list } = drag; drag = null;
  const s = current()[0], seq = [...list.children].map(el => el.matches('.part') ? { part: el.dataset.part } : { n: +el.dataset.n });
  const before = s.items.map(i => i.part || ''), was = s.items.slice(), now = placeItems(s.items, seq);
  const changed = now.some((i, k) => i !== was[k] || (i.part || '') !== before[was.indexOf(i)]);
  s.items = now; render();
  if (changed) await saveSession(s);
}
document.addEventListener('pointerup', dragEnd);
document.addEventListener('pointercancel', dragEnd);
/* Without a finger: arrow keys on a grip move that exercise one place. */
document.addEventListener('keydown', async e => {
  const g = e.target.closest?.('.grip'); if (!g || !['ArrowUp', 'ArrowDown'].includes(e.key)) return;
  e.preventDefault();
  const s = current()[0], n = +g.dataset.n, d = e.key === 'ArrowUp' ? -1 : 1, i = s.items[n];
  if (!moveItem(s.items, n, d)) return;
  render(); $(`.grip[data-n="${s.items.indexOf(i)}"]`)?.focus();
  await saveSession(s);
});
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'q') { search = t.value; $('#found').innerHTML = found(); }
  if (t.id === 'pq') $('#plist').innerHTML = pickList(t.value.trim());
  if (t.id === 'memo') { const [s, i] = current(); i.memo = t.value; saveSession(s); }
  if (t.id === 'snote') { const s = current()[0]; s.note = t.value; saveSession(s); }
});
document.addEventListener('focusin', e => { if (e.target.matches?.('[data-set],.trio input')) setTimeout(() => e.target.select?.(), 0); });
document.addEventListener('change', async e => {
  const t = e.target;
  if (t.id === 'cat') { category = t.value; $('#found').innerHTML = found(); }
  if (t.id === 'file') { const f = t.files[0]; t.value = ''; if (f) await importData(await f.text()); }
  if (t.dataset.set) { const [s, i] = current(); const k = t.dataset.set, v = num(t.value); changeSet(i, +t.dataset.n, k, k === 'w' ? toKg(v, i.lb) : v); await saveSession(s); setTimeout(render, 0); }
  if (t.dataset.plan) {
    const k = t.dataset.plan, n = +t.dataset.n, v = num(t.value);
    await editPlan(p => {
      if (k === 'date') { if (t.value) p.date = t.value; return; }
      const i = p.items[n], { at, work } = k === 'w' ? { at: '', work: i.sets } : splitMax(i);
      if (k === 'sets') { const want = Math.min(20, Math.max(1, Math.round(v || 1))); while (work.length > want) work.pop(); while (work.length < want) work.push({ ...work[work.length - 1] }); }
      else if (t.value !== '' || work.every(s => s[k] === work[0][k])) work.forEach(s => { s[k] = v; });
      if (k !== 'w') { i.sets = work; withMax(i, at); }
    });
  }
});

/* ---------- Toast, bar, timer, router ---------- */
let toastT, toastFn;
const hideToast = () => { $('#toast').classList.remove('show'); applyUpdate(); };
function toast(msg, label, fn, ms) { toastFn = fn; $('#toast').innerHTML = esc(msg) + (label ? `<button data-act="toastact">${esc(label)}</button>` : ''); $('#toast').classList.add('show'); clearTimeout(toastT); toastT = setTimeout(hideToast, ms || (label ? 7000 : 3000)); }
const bar = h => { $('#bar').innerHTML = `<div class="in">${h}</div>`; };
let beeped = '';
function tickRest() {
  const s = active(); if (!s?.restUntil) return;
  const left = (new Date(s.restUntil) - Date.now()) / 1000;
  if (left <= 0 && beeped !== s.restUntil) { beeped = s.restUntil; if (left > -3) sound.beep(); }
  const box = $('#resting'); if (!box || current()[0] !== s) return;
  const over = left <= 0, msg = over ? 'Rest is over' : 'Rest';
  box.classList.toggle('over', over);
  $('#left').textContent = over ? 'Go' : clock(Math.ceil(left));
  if ($('#restmsg').textContent !== msg) { $('#restmsg').textContent = msg; $('#restskip').textContent = over ? 'OK' : 'Skip'; }
  $('#restbar').style.transform = `scaleX(${over ? 1 : Math.min(1, left / s.restSec)})`;
}
function tickTimer() {
  tickRest();
  const el = $('#timer'); if (!el) return;
  const s = current()[0]; if (!s?.lastSetAt) { el.innerHTML = ''; return; }
  const sec = Math.max(0, (Date.now() - new Date(s.lastSetAt)) / 1000);
  el.innerHTML = sec > 3600 ? '' : `${clock(Math.floor(sec))}<small>since last set</small>`;
}
setInterval(tickTimer, 250);
const route = () => (location.hash.slice(1) || 'today').split('/').map(decodeURIComponent);
let lastRoute = '', lock = null;
function render() {
  const [name, id] = route(), fn = Object.hasOwn(screens, name) ? screens[name] : screens.today, moved = location.hash !== lastRoute;
  if (moved) { lastRoute = location.hash; planEditing = false; arranging = false; }
  $('#bar').innerHTML = '';
  document.body.classList.toggle('logging', name === 'log');
  $('#view').innerHTML = fn(id);
  const tab = { day: 'plan', session: 'history', exercise: 'exercises' }[name] || name;
  document.querySelectorAll('#tabs a').forEach(a => a.hash === '#' + tab ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  if (moved) { scrollTo(0, 0); wake(name === 'log'); }
  tickTimer(); applyUpdate();
}
async function wake(on) { try { if (on && !lock) { lock = await navigator.wakeLock?.request('screen'); lock?.addEventListener('release', () => { lock = null; }); } else if (!on && lock) { await lock.release(); } } catch { lock = null; } }
addEventListener('hashchange', () => { closeSheet(); render(); });
let shownDay = today();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (route()[0] === 'log') wake(true);
  if (shownDay !== today()) { shownDay = today(); if (route()[0] === 'today') render(); }
  navigator.serviceWorker?.getRegistration().then(r => r?.update()).catch(() => {});
  applyUpdate();
});
sheet.addEventListener('close', () => applyUpdate());

/* ---------- Updates ---------- */
/* A new version downloads in the background and switches on by itself at a quiet moment: no workout running,
   no pop-up open and no Undo on screen. Workouts live in IndexedDB, so the reload that follows loses nothing. */
let newVersion = null;
const quiet = () => !active() && route()[0] !== 'log' && !sheet.open && !$('#toast').classList.contains('show');
function applyUpdate() {
  if (!newVersion || !quiet()) return;
  sessionStorage.setItem('updated', '1'); newVersion.postMessage('update'); newVersion = null;
}

(async () => {
  try {
    await db.open(); await db.load();
    const r = await fetch('data/exercises.json'); for (const e of (await r.json()).exercises) library[e.id] = e;
    const a = active(); if (a) openItem = resumeAt(a);
    render();
    if (sessionStorage.getItem('updated')) { sessionStorage.removeItem('updated'); toast('Updated to the latest version'); }
  } catch (e) {
    console.error(e);
    $('#view').innerHTML = '<h1>The app couldn’t open its storage</h1><p>Close it fully and open it again. If you’re in a private browsing tab, use a normal one.</p>';
  }
  if ('serviceWorker' in navigator) {
    const had = !!navigator.serviceWorker.controller;
    const reg = await navigator.serviceWorker.register('sw.js').catch(() => null); if (!reg) return;
    const ready = w => { newVersion = w; applyUpdate(); };
    if (reg.waiting && had) ready(reg.waiting);
    reg.addEventListener('updatefound', () => { const w = reg.installing; w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) ready(w); }); });
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) location.reload(); });
  }
})();
