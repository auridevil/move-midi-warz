// Variations of a phrase, for the downloads: every .mid and Move Set carries the phrase as you hear it plus six
// variations of it (intro, fill, alt A, alt B, thin, peak). Pure and deterministic: the same phrase gives the same six.
// Every rule knows the part's pattern: a rolling psy bass stays on one pitch, a palm-muted riff keeps its chromatic
// accents, a held sub is never chopped, a unison bass always follows the (varied) riff.
import { GEN, PARTS, STEPS, frame, rng, barScale, chordPcs } from './gen.js';
import { applyEnding, applyChaos } from './vary.js';

/** One part's line from the settings: generator → phrase ending → chaos. `over` patches the part's params (seed, density…);
 *  `ending: false` skips the phrase ending (for a bass derived from a lead that already carries it). */
export function renderPart(st, part, lead = [], over = {}, { ending = true, chaos = true } = {}) {
  const P = { ...st.parts[part], ...over }; const f = frame(st);
  let line = GEN[part](f, { pattern: P.pattern, density: P.density, movement: P.movement, octave: P.octave, seed: P.seed, lead });
  if (ending && st.ending?.parts?.[part]) line = applyEnding(f, part, line, st.ending, P.seed);
  if (chaos && st.chaos?.parts?.[part] && !(part === 'bass' && P.pattern === 'unison')) line = applyChaos(f, part, line, st.chaos, st.chaos.seed + PARTS.indexOf(part));
  return line;
}
/** All three lines from the settings (the lead first: a unison bass doubles it). `over(part)` → param patch for that part. */
export function renderAll(st, over = () => ({})) {
  const lead = renderPart(st, 'lead', [], over('lead'));
  return { lead, bass: renderPart(st, 'bass', lead, over('bass')), pad: renderPart(st, 'pad', lead, over('pad')) };
}

export const VARIATIONS = [
  { id: 'intro', name: 'intro', desc: 'Introduction: the pad from the start, swelling in bar by bar, the bass holding the root of each bar, the lead only in the second half.' },
  { id: 'fill', name: 'fill', desc: 'Fill-in: every 8 bars the last beat runs back into the top of the phrase (lead and bass), stabs on the pad.' },
  { id: 'altA', name: 'alt A', desc: 'Alt A, same rhythm, other notes: the melody moves to neighbours in the scale, a pedal note moves to another chord tone, a riff swaps its accents, the pad is voiced differently.' },
  { id: 'altB', name: 'alt B', desc: 'Alt B, another roll of the dice: the same settings regenerated (like pressing Regenerate once), bass and pad move a bit more; locked parts keep their line.' },
  { id: 'thin', name: 'thin', desc: 'Thin: the breakdown. The bass drops out to one note every two bars, an octave up; the lead keeps only its strong beats; the pad stays.' },
  { id: 'peak', name: 'peak', desc: 'Peak: the build. Short notes become repeats, a rolling bass fills its last bar, the lead doubles an octave up in the last bar, everything a touch louder. Held bass notes stay held.' },
];

const pc = (p) => ((p % 12) + 12) % 12;
const clampV = (v) => Math.max(1, Math.min(127, Math.round(v)));
const notesIn = (pcs, lo, hi) => { const out = []; for (let p = lo; p <= hi; p++) if (pcs.includes(pc(p))) out.push(p); return out; };
const nearest = (c, t) => (!c.length ? t : c.reduce((b, p) => (Math.abs(p - t) < Math.abs(b - t) ? p : b), c[0]));
const sorted = (notes) => [...notes].sort((a, b) => a.s - b.s || a.p - b.p);
const barOf = (f, n) => Math.min(f.bars - 1, Math.floor(Math.max(0, n.s) / STEPS));
const scaleV = (notes, k) => notes.map(n => ({ ...n, v: clampV(n.v * k) }));
const noGlide = ({ g, ...n }) => n;
/** The first note (lowest start) of every group of `bars` bars. */
const firstIn = (notes, bars = 1) => { const seen = new Set(); return new Set(sorted(notes).filter(n => { const b = Math.floor(n.s / (STEPS * bars)); if (seen.has(b)) return false; seen.add(b); return true; })); };
/** Notes from `at` on; a note spanning `at` restarts there. */
const from = (notes, at) => notes.flatMap(n => (n.s >= at ? [n] : n.s + n.d > at ? [{ ...n, s: at, d: n.s + n.d - at }] : []));
/** The most common pitch of a line. */
const mode = (notes) => { const c = new Map(); for (const n of notes) c.set(n.p, (c.get(n.p) || 0) + 1); return [...c.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]; };
/** A sibling seed: deterministic, never the same, inside the seed range the app uses. */
export const siblingSeed = (seed, k = 1) => 1 + ((seed * 7919 + k * 104729) % 999999);
const CHROM = [1, 6, 3, 7, 5, -1]; // the palm riff's accent pool (gen.js)
const HELD = 8;                     // a bass note this long (steps) is a sub: never chopped

// ---------------- intro ----------------
/** Intro: the phrase arrives. First half = pad swelling bar by bar, bass = the root of each bar held; the lead only in the
 *  second half. Second half = the phrase. */
function intro(f, st, part, notes) {
  const half = f.total / 2; const ramp = (n) => ({ ...n, v: clampV(n.v * (0.7 + 0.3 * Math.min(1, n.s / f.total))) });
  if (part === 'lead') return sorted(from(notes, half).map(ramp));
  if (part === 'bass') {
    const base = 12 * ((st.parts.bass.octave ?? 1) + 1); const out = [];
    for (let b = 0; b < f.bars / 2; b++) { const root = pc(f.key + f.perBar[b].root); const own = notes.find(n => pc(n.p) === root); const p = own ? own.p - 12 * Math.floor((own.p - base) / 12) : base + root; out.push({ p, s: b * STEPS, d: STEPS - 1, v: 96 }); }
    return sorted(out.concat(from(notes, half)).map(ramp));
  }
  // pad: notes in the first half are split at the bar lines, each piece a little louder than the last
  const out = [];
  for (const n of notes) {
    if (n.s >= half) { out.push(n); continue; }
    const end = n.s + n.d; let s = n.s;
    while (s < Math.min(end, half)) { const e = Math.min(end, half, (Math.floor(s / STEPS) + 1) * STEPS); out.push({ ...n, s, d: e - s, v: clampV(n.v * (0.5 + 0.5 * (s / half))) }); s = e; }
    if (end > half) out.push({ ...n, s: half, d: end - half });
  }
  return sorted(out);
}
// ---------------- fill ----------------
/** Fill-in: every 8 bars (every 4 when the phrase already ends with a fill) the last beat runs back into the top; the pad stabs,
 *  a drone stays a drone. */
function fill(f, st, part, notes, seed) {
  if (part === 'pad' && st.parts.pad.pattern === 'drone') return notes;
  const own = st.ending?.type === 'fill' ? (st.ending.every === 4 ? 2 : 4) : Math.min(f.bars, 8);
  return applyEnding(f, part, notes, { type: 'fill', every: own }, seed);
}
// ---------------- alt A ----------------
/** Alt A: same rhythm, other notes, by pattern. */
function altA(f, st, part, notes, seed) {
  const r = rng(seed ^ 0xA17A); const pattern = st.parts[part].pattern;
  if (part === 'pad') return altPad(notes);
  if (part === 'bass') {
    if (pattern === 'unison' || pattern === 'rolling') return notes; // the riff decides; the psy bass stays on one pitch
    // the last note of a bar (not on the one) becomes a fifth or an octave, an approach into the next bar
    const out = notes.map(n => ({ ...n }));
    for (let b = 0; b < f.bars; b++) { const inBar = out.filter(n => n.s >= b * STEPS && n.s < (b + 1) * STEPS && n.s % STEPS !== 0); const last = inBar[inBar.length - 1]; if (last && r.chance(0.35)) last.p = Math.min(127, last.p + r.pick([7, 12, -5, 7])); }
    return sorted(out);
  }
  if (pattern === 'pedal') {
    // the pedal moves to the chord tone the chords share next best
    const counts = new Map(); for (let b = 0; b < f.bars; b++) for (const t of chordPcs(f, b)) counts.set(t, (counts.get(t) || 0) + 1);
    const cur = mode(notes); const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(x => x[0]).filter(t => t !== pc(cur));
    const target = ranked[0] ?? pc(cur + 7); const p = nearest(notesIn([target], cur - 6, cur + 6), cur);
    return sorted(notes.map(n => ({ ...n, p: n.p - cur + p })));
  }
  if (pattern === 'palm' || pattern === 'riff') {
    // root chugs stay, the accents swap inside the riff's chromatic pool
    const root = mode(notes);
    return sorted(notes.map(n => { if (n.p === root || !r.chance(0.6)) return n; const pool = CHROM.map(i => root + i).filter(p => p !== n.p); return { ...n, p: r.pick(pool) }; }));
  }
  if (pattern === 'tremolo') {
    // move the melody under the sixteenths: a run of the same pitch moves a scale step, downbeat runs stay on chord tones
    const out = notes.map(n => ({ ...n })); let i = 0;
    while (i < out.length) { let j = i; while (j + 1 < out.length && out[j + 1].p === out[i].p && out[j + 1].s === out[j].s + 1) j++;
      if (r.chance(0.5)) { const bar = barOf(f, out[i]); const sc = notesIn(barScale(f, bar), out[i].p - 4, out[i].p + 4).filter(p => p !== out[i].p); let p = nearest(sc, out[i].p + r.pick([-2, 2])); if (out[i].s % STEPS === 0) { const ct = notesIn(chordPcs(f, bar), out[i].p - 5, out[i].p + 5); if (!ct.includes(p)) p = nearest(ct, p); } for (let k = i; k <= j; k++) out[k].p = p; }
      i = j + 1; }
    return sorted(out);
  }
  if (pattern === 'arp') { // the bar's arpeggio runs the other way
    const out = []; for (let b = 0; b < f.bars; b++) { const seg = notes.filter(n => barOf(f, n) === b); const ps = seg.map(n => n.p).reverse(); seg.forEach((n, k) => out.push({ ...n, p: ps[k] })); } return sorted(out);
  }
  if (pattern === 'acid') { // the same four notes, dealt again (the root keeps its place)
    const root = Math.min(...notes.map(n => n.p)); const pool = [...new Set(notes.map(n => n.p))];
    return sorted(notes.map(n => (n.p === root || !r.chance(0.5) ? n : { ...n, p: r.pick(pool.filter(p => p !== n.p)) })));
  }
  // motif, anthem, bells, chop: neighbours in the scale, chord tones kept on the downbeats
  return sorted(notes.map(n => {
    const bar = barOf(f, n), strong = n.s % STEPS === 0;
    const cands = (strong ? notesIn(chordPcs(f, bar), n.p - 5, n.p + 5) : notesIn(barScale(f, bar), n.p - 4, n.p + 4)).filter(p => p !== n.p);
    if (!cands.length || !r.chance(strong ? 0.35 : 0.55)) return n;
    return { ...n, p: nearest(cands, n.p + r.pick([-2, -1, 1, 2])) };
  }));
}
/** Pad re-voiced: in chords of three or more different notes the lowest voice goes up an octave, unless that note is already
 *  there. Two-note chords (drones, power chords without a third) keep their root at the bottom. */
function altPad(notes) {
  const groups = new Map(); for (const n of notes) { const k = `${n.s}:${n.d}`; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(n); }
  const out = [];
  for (const g of groups.values()) {
    const pitches = new Set(g.map(n => n.p)); const lowest = g.reduce((b, n) => (n.p < b.p ? n : b), g[0]);
    const lift = pitches.size >= 3 && lowest.p + 12 <= 108 && !pitches.has(lowest.p + 12);
    for (const n of g) out.push(lift && n === lowest ? { ...n, p: n.p + 12 } : n);
  }
  return sorted(out);
}
// ---------------- thin ----------------
/** Thin: the breakdown. Bass = one note every two bars, an octave up (a unison bass follows the thinned riff); lead keeps the
 *  strong beats (a wall of sixteenths keeps the first half of every bar); the pad stays. */
function thin(f, st, part, notes, seed) {
  const r = rng(seed ^ 0x7111);
  if (part === 'pad') return notes;
  if (part === 'bass') {
    const firsts = firstIn(notes, 2);
    return sorted(notes.filter(n => firsts.has(n)).map(n => ({ ...noGlide(n), p: n.p + 12 <= 72 ? n.p + 12 : n.p, v: clampV(n.v * 0.8) })));
  }
  if (notes.length >= f.bars * 8) return sorted(notes.filter(n => n.s % STEPS < STEPS / 2)); // tremolo, arp: half bars
  const firsts = firstIn(notes);
  return sorted(notes.filter(n => firsts.has(n) || n.s % 8 === 0 || r.chance(0.3)));
}
// ---------------- peak ----------------
/** Peak: the build. Short notes (2–4 steps) become repeats, held notes stay held, a rolling bass fills its last bar, the lead's
 *  last bar gets its octave (a riff is doubled, a melody lifted), everything a touch louder. */
function peak(f, st, part, notes, seed) {
  const r = rng(seed ^ 0x9EA4); const pattern = st.parts[part].pattern;
  if (part === 'pad') return scaleV(notes, 1.1);
  let out = [];
  for (const n of notes) {
    if (n.d >= 2 && n.d <= 4 && r.chance(part === 'bass' ? 0.45 : 0.4)) {
      const reps = n.d === 4 && r.chance(0.4) ? 4 : 2, len = Math.floor(n.d / reps);
      for (let k = 0; k < reps; k++) out.push({ ...noGlide(n), s: n.s + k * len, d: len, v: clampV(n.v * (1 - 0.06 * k)), ...(n.g && k === reps - 1 ? { g: true } : {}) });
    } else out.push(n);
  }
  if (part === 'bass' && notes.length && notes.every(n => n.d === 1)) {
    // sixteenth basses (rolling): the last bar fills up, kick spots included
    const o = f.total - STEPS; const taken = new Set(out.filter(n => n.s >= o).map(n => n.s)); const p = mode(notes.filter(n => n.s >= o)) ?? mode(notes);
    for (let s = o; s < f.total; s++) if (!taken.has(s)) out.push({ p, s, d: 1, v: 104 });
  }
  if (part === 'lead') {
    const o = f.total - STEPS;
    if (pattern === 'riff' || pattern === 'palm') out = out.concat(out.filter(n => n.s >= o && n.p + 12 <= 127).map(n => ({ ...n, p: n.p + 12, v: clampV(n.v - 10) })));
    else out = applyEnding(f, part, out, { type: 'lift', every: f.bars }, seed);
  }
  return sorted(scaleV(out, 1.1));
}

/** Same start and pitch twice (a re-voicing landing on an existing note): keep the louder one. */
function dedupe(notes) {
  const seen = new Map(); for (const n of notes) { const k = `${n.s}:${n.p}`; const m = seen.get(k); if (!m || n.v > m.v) seen.set(k, n); }
  return sorted([...seen.values()]).filter(n => n.p >= 0 && n.p <= 127);
}

/**
 * The six variations of a phrase: [{ id, name, desc, notes: { lead, pad, bass } }]. `st` is the app's settings (frame +
 * parts), `notes` the phrase as it sounds (hand edits included); every variation but alt B works on those notes.
 */
export function makeVariations(st, notes) {
  const f = frame(st); const seed = st.parts.lead.seed ^ (st.parts.bass.seed << 2) ^ (st.parts.pad.seed << 4);
  const each = (fn) => Object.fromEntries(PARTS.map(k => [k, fn(f, st, k, notes[k] || [], seed + PARTS.indexOf(k))]));
  const unison = st.parts.bass.pattern === 'unison';
  // a unison bass follows the varied riff (the riff already carries the phrase ending, so the bass does not add it again)
  const withUnison = (v) => (unison ? { ...v, bass: renderPart(st, 'bass', v.lead, {}, { ending: false }) } : v);
  const altB = renderAll(st, (k) => (st.parts[k].lock ? {} : { seed: siblingSeed(st.parts[k].seed), ...(k === 'lead' ? {} : { movement: Math.min(100, (st.parts[k].movement ?? 0) + 15) }) }));
  for (const k of PARTS) if (st.parts[k].lock) altB[k] = notes[k]; // a locked part is the line you kept, hand edits included
  if (unison && !st.parts.bass.lock) altB.bass = renderPart(st, 'bass', altB.lead, {}, { ending: false });
  const by = { intro: each(intro), fill: withUnison(each(fill)), altA: withUnison(each(altA)), altB, thin: withUnison(each(thin)), peak: withUnison(each(peak)) };
  if (unison) { // the intro bass: roots in the first half, the riff in the second
    const half = f.total / 2; by.intro.bass = sorted(by.intro.bass.filter(n => n.s < half).concat(renderPart(st, 'bass', by.intro.lead, {}, { ending: false }).filter(n => n.s >= half)));
  }
  return VARIATIONS.map(v => ({ ...v, notes: Object.fromEntries(PARTS.map(k => [k, dedupe(by[v.id][k])])) }));
}
