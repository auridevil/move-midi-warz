import test from 'node:test';
import assert from 'node:assert/strict';
import { GENRES, PARTS, GEN, PATTERNS, STEPS, frame, parseChord, chordPcs, voiceLead, genBass, genLead } from '../src/punch/gen.js';
import { writeMidi, readMidi, PPQ } from '../src/punch/smf.js';

const f8 = (o = {}) => frame({ key: 9, scale: 'minor', prog: 'i VI III VII', per: 1, bars: 8, ...o });

test('chords: degrees in A minor, borrowed chords, sevenths from the scale', () => {
  assert.deepEqual(chordPcs(f8(), 0), [9, 0, 4]);            // Am
  assert.deepEqual(chordPcs(f8(), 1), [5, 9, 0]);            // F
  assert.deepEqual(parseChord('V').tones, [0, 4, 7]);         // E major (harmonic minor)
  assert.equal(parseChord('bII').root, 1);                    // Bb in A minor
  assert.deepEqual(parseChord('i7').tones, [0, 3, 7, 10]);
  assert.deepEqual(parseChord('VI', { ext: 7 }).tones, [0, 4, 7, 11]); // Fmaj7, diatonic
});

test('every genre × part × pattern makes notes inside the loop, deterministic per seed', () => {
  for (const [id, g] of Object.entries(GENRES)) for (const bars of [8, 16]) {
    const f = frame({ key: 4, scale: g.scale, prog: g.prog, per: g.per, bars, ext: g.ext });
    for (const part of PARTS) for (const pattern of Object.keys(PATTERNS[part])) {
      const opts = { pattern, density: g.density, movement: g.movement, seed: 42 };
      const a = GEN[part](f, opts), b = GEN[part](f, opts);
      assert.ok(a.length > 0, `${id} ${part} ${pattern} is empty`);
      assert.deepEqual(a, b, `${id} ${part} ${pattern} not deterministic`);
      for (const n of a) { assert.ok(n.s >= 0 && n.d >= 1 && n.s + n.d <= bars * STEPS, `${id} ${part} ${pattern} out of loop`); assert.ok(n.p >= 0 && n.p <= 127 && n.v >= 1 && n.v <= 127); }
    }
  }
});

test('house donk sits on the offbeat eighths, never with the kick', () => {
  const b = genBass(f8(), { pattern: 'donk', density: 40, movement: 0, seed: 1 });
  for (const n of b) assert.ok([2, 6, 10, 14].includes(n.s % 16));
});

test('psytrance rolling bass: three notes per beat, one pitch per four bars, never on the kick', () => {
  const f = frame({ key: 4, scale: 'phrygian', prog: 'i', per: 4, bars: 8 });
  const b = genBass(f, { pattern: 'rolling', density: 100, movement: 0, seed: 3 });
  assert.equal(b.length, 12 * 8);
  for (const n of b) { assert.notEqual(n.s % 4, 0); assert.equal(n.d, 1); }
  assert.equal(new Set(b.map(n => n.p)).size, 1);
});

test('lead motif: chord tones on downbeats, within a narrow range, last half bar of each phrase empty', () => {
  for (let seed = 1; seed < 40; seed++) {
    const f = f8(); const l = genLead(f, { pattern: 'motif', density: 50, movement: 40, seed });
    for (const n of l) if (n.s % 16 === 0) assert.ok(chordPcs(f, n.s / 16).includes(n.p % 12), `seed ${seed}: downbeat ${n.p} not a chord tone`);
    const span = Math.max(...l.map(n => n.p)) - Math.min(...l.map(n => n.p)); assert.ok(span <= 12, `seed ${seed}: span ${span}`);
    for (const n of l) assert.ok(n.s % 64 < 56 || n.s % 64 >= 62, `seed ${seed}: note in the empty half bar (pickups of the next phrase allowed) at ${n.s}`);
    assert.ok(l.filter(n => n.s < 32).length >= 4 && l.filter(n => n.s < 32).length <= 7);
  }
});

test('pad voice leading keeps the top voice close', () => {
  const am = [9, 0, 4], f = [5, 9, 0];
  const a = voiceLead(am, null), b = voiceLead(f, a);
  assert.ok(Math.abs(b[b.length - 1] - a[a.length - 1]) <= 2);
});

test('.mid round trip: tempo, tracks, notes, ticks', () => {
  const parts = [{ name: 'Bass', ch: 1, notes: [{ p: 45, s: 2, d: 2, v: 100 }, { p: 45, s: 6, d: 2, v: 90 }] }, { name: 'Lead', ch: 3, notes: [{ p: 72, s: 0, d: 4, v: 110 }] }];
  const m = readMidi(writeMidi({ bpm: 124, parts }));
  assert.equal(m.format, 1); assert.equal(m.ppq, PPQ); assert.equal(m.tracks.length, 3);
  assert.equal(Math.round(m.tracks[0].tempo), 124);
  assert.equal(m.tracks[1].name, 'Bass'); assert.deepEqual(m.tracks[1].notes.map(n => [n.p, n.on, n.ch]), [[45, 48, 1], [45, 144, 1]]);
  assert.equal(m.tracks[2].notes[0].ch, 3); assert.equal(m.tracks[2].notes[0].off, 4 * 24 - 1);
});

test('.mid never overlaps the same pitch', () => {
  const m = readMidi(writeMidi({ bpm: 120, parts: [{ name: 'x', ch: 1, notes: [{ p: 40, s: 0, d: 4, v: 100, g: true }, { p: 40, s: 2, d: 2, v: 100 }] }] }));
  assert.equal(m.tracks[1].notes.length, 2); assert.ok(m.tracks[1].notes[0].off <= m.tracks[1].notes[1].on);
});

test('metal: power chords have no third, the unison bass doubles the riff, tremolo is continuous sixteenths', () => {
  assert.deepEqual(parseChord('i', { ext: 5 }).tones, [0, 7, 12]);
  const f = frame({ key: 4, scale: 'phrygian', prog: 'i bII', per: 2, bars: 8, ext: 5 });
  const riff = genLead(f, { pattern: 'palm', density: 55, movement: 45, octave: 2, seed: 9 });
  const bass = genBass(f, { pattern: 'unison', octave: 1, seed: 9, lead: riff });
  assert.deepEqual(new Set(bass.map(n => n.s)), new Set(riff.map(n => n.s)));
  for (const n of bass) assert.equal(n.p % 12, riff.find(m => m.s === n.s).p % 12);
  const trem = genLead(f, { pattern: 'tremolo', density: 50, movement: 25, seed: 9 });
  assert.equal(trem.length, 8 * 16); assert.ok(trem.every(n => n.d === 1));
  const span = Math.max(...trem.map(n => n.p)) - Math.min(...trem.map(n => n.p)); assert.ok(span <= 9, `tremolo span ${span}`);
});

import { applyEnding, applyChaos, ENDINGS } from '../src/punch/vary.js';
import { genPad } from '../src/punch/gen.js';
import { SOUNDS, defaultSound } from '../src/punch/sounds.js';

test('phrase endings: drop empties the last half bar, fill runs into the next phrase, turnaround moves the harmony', () => {
  const f = f8(); const lead = genLead(f, { pattern: 'motif', density: 60, seed: 5 });
  const drop = applyEnding(f, 'lead', lead, { type: 'drop', every: 4 }, 5);
  for (const n of drop) for (const o of [3 * 16, 7 * 16]) assert.ok(!(n.s >= o + 8 && n.s < o + 16) && !(n.s < o + 8 && n.s + n.d > o + 8));
  const fill = applyEnding(f, 'lead', lead, { type: 'fill', every: 4 }, 5);
  assert.equal(fill.filter(n => n.s >= 3 * 16 + 12 && n.s < 4 * 16).length, 4);
  const t = frame({ key: 9, scale: 'minor', prog: 'i VI', per: 2, bars: 8, ending: { type: 'turnaround', every: 4 } });
  assert.deepEqual(chordPcs(t, 3), [7, 11, 2]); assert.deepEqual(chordPcs(t, 7), [7, 11, 2]); // G in A minor
  const pad = genPad(t, { pattern: 'long', seed: 1 }); assert.ok(pad.some(n => n.s === 3 * 16));
  for (const type of Object.keys(ENDINGS)) for (const part of PARTS) applyEnding(f, part, GEN[part](f, { seed: 2 }), { type, every: 8 }, 2);
});

test('chaos: deterministic per seed, stays in the loop and in MIDI range, zero = untouched', () => {
  const f = f8({ bars: 16 }); const lead = genLead(f, { pattern: 'motif', seed: 8 });
  assert.equal(applyChaos(f, 'lead', lead, {}, 1), lead);
  const c = { mutate: 100, ratchet: 100, scatter: 100, glitch: 100 };
  const a = applyChaos(f, 'lead', lead, c, 3), b = applyChaos(f, 'lead', lead, c, 3);
  assert.deepEqual(a, b); assert.notDeepEqual(a, lead);
  for (const n of a) assert.ok(n.s >= 0 && n.s + n.d <= 256 && n.p >= 0 && n.p <= 127 && n.v >= 1 && n.v <= 127);
});

test('sound library: 10 pads, a default for every pattern', () => {
  assert.equal(SOUNDS.pad.length, 10);
  for (const part of PARTS) for (const p of Object.keys(PATTERNS[part])) assert.ok(defaultSound(part, p) >= 0);
});

import { buildSong, makeBundle, crc32, setFileName, zipStored as makeZip } from '../src/punch/ablbundle.js';
import { readFileSync } from 'node:fs';

test('Move Set: stored zip with Song.abl, 4 tracks × 8 slots, beats, no same-pitch overlaps', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xCBF43926);
  const devices = JSON.parse(readFileSync(new URL('../src/punch/move-drift.json', import.meta.url)));
  const song = buildSong({ bpm: 128, key: 9, scale: 'phrygian', bars: 8, parts: [null, { name: 'Lead', color: 14, notes: [{ p: 69, s: 0, d: 4, v: 100 }, { p: 69, s: 2, d: 2, v: 90 }] }, { name: 'Pad', color: 6, notes: [] }, { name: 'Bass', color: 1, notes: [{ p: 33, s: 6, d: 2, v: 100 }] }] }, devices);
  assert.equal(song.tracks.length, 4); assert.ok(song.tracks.every(t => t.clipSlots.length === 8 && t.devices.length));
  assert.equal(song.scenes.length, 8); assert.equal(song.scale, 'Phrygian'); assert.equal(song.rootNote, 9);
  assert.equal(song.tracks[0].name, 'Drums'); assert.ok(song.tracks[0].clipSlots.every(c => c.clip === null && c.hasStop === false)); // no stop buttons: scenes never stop your drums
  assert.ok(song.tracks[1].clipSlots.every(c => c.hasStop === true));
  const lead = song.tracks[1].clipSlots[0].clip; assert.equal(lead.region.end, 32);
  assert.deepEqual(lead.notes.map(n => [n.startTime, n.duration]), [[0, 0.5], [0.5, 0.5]]);
  assert.equal(song.tracks[3].clipSlots[0].clip.notes[0].startTime, 1.5);
  const zip = makeBundle(song);
  assert.deepEqual([...zip.slice(0, 4)], [0x50, 0x4b, 0x03, 0x04]);
  assert.equal(new TextDecoder().decode(zip.slice(30, 38)), 'Song.abl');
  assert.equal(setFileName('My / Set: 1'), 'My Set 1.ablbundle');
});

test('genre presets: every pattern, kick, progression and preferred sound exists', async () => {
  const { KICKS, PROGRESSIONS } = await import('../src/punch/gen.js');
  for (const [id, g] of Object.entries(GENRES)) {
    assert.ok(PATTERNS.bass[g.bass] && PATTERNS.pad[g.pad] && PATTERNS.lead[g.lead], id); assert.ok(KICKS[g.kick], `${id} kick`);
    assert.ok(PROGRESSIONS.some(p => p.id === g.prog), `${id} prog`);
    for (const [part, name] of Object.entries(g.sounds || {})) assert.ok(SOUNDS[part].some(s => s.name === name), `${id} ${part} sound ${name}`);
  }
});
test('cumbia bass: root on one, fifth on three; skank on two and four', () => {
  const f = frame({ key: 9, scale: 'harmonic', prog: 'i V', per: 2, bars: 8 });
  const b = genBass(f, { pattern: 'cumbia', density: 0, movement: 0, seed: 4 });
  assert.ok(b.some(n => n.s === 0 && n.p % 12 === 9) && b.some(n => n.s === 8 && n.p % 12 === 4));
  const sk = genPad(f, { pattern: 'skank', density: 0, seed: 4 }); assert.ok(sk.every(n => n.s % 16 === 4 || n.s % 16 === 12));
});

test('takes: Move Set puts take i in slot i on every track, named scenes; .mid markers round-trip', () => {
  const devices = JSON.parse(readFileSync(new URL('../src/punch/move-drift.json', import.meta.url)));
  const clip = (s) => ({ bars: 8, notes: [{ p: 60, s, d: 2, v: 100 }] });
  const parts = [null, { name: 'Lead', color: 14, clips: [{ name: 'a', ...clip(0) }, { name: 'b', ...clip(4) }, { name: 'c', bars: 16, notes: [] }] }];
  const song = buildSong({ bpm: 120, parts, scenes: ['verse', 'drop', 'weird'] }, devices);
  assert.deepEqual(song.scenes.slice(0, 4).map(x => x.name), ['verse', 'drop', 'weird', '']);
  const slots = song.tracks[1].clipSlots; assert.equal(slots[1].clip.notes[0].startTime, 1); assert.equal(slots[2].clip.region.end, 64); assert.equal(slots[3].clip, null);
  assert.ok(slots[0].clip.isPlaying && !slots[1].clip.isPlaying);
  const m = readMidi(writeMidi({ bpm: 120, parts: [{ name: 'L', ch: 1, notes: [{ p: 60, s: 128, d: 2, v: 90 }] }], markers: [{ s: 0, text: 'verse' }, { s: 128, text: 'drop' }] }));
  assert.deepEqual(m.tracks[0].markers.map(x => [x.t, x.text]), [[0, 'verse'], [128 * 24, 'drop']]);
});

test('italo octave bass, bossa anticipation, arp follows the chords', () => {
  const f = frame({ key: 9, scale: 'minor', prog: 'i VI III VII', per: 1, bars: 8 });
  const oct = genBass(f, { pattern: 'octave', density: 100, movement: 0, seed: 2 });
  assert.equal(oct.filter(n => n.s < 16).length, 8); assert.equal(oct[1].p - oct[0].p, 12);
  const fb = frame({ key: 0, scale: 'major', prog: 'I vi ii V', per: 1, bars: 8 });
  const bossa = genBass(fb, { pattern: 'bossa', density: 0, movement: 0, seed: 2 });
  assert.equal(bossa.find(n => n.s === 14).p % 12, 9); // A, the vi, arrives an eighth early
  const arp = genLead(f, { pattern: 'arp', density: 100, seed: 2 });
  for (const n of arp) assert.ok(chordPcs(f, Math.floor(n.s / 16)).includes(n.p % 12));
  assert.equal(arp.length, 8 * 16);
});

import { makeVariations, renderPart, renderAll, VARIATIONS, siblingSeed } from '../src/punch/variations.js';

const settings = (o = {}) => ({ key: 9, scale: 'minor', prog: 'i VI III VII', per: 1, bars: 8, ext: 3, ending: { type: 'off', every: 4, parts: { lead: true, pad: true, bass: true } }, chaos: { mutate: 0, ratchet: 0, scatter: 0, glitch: 0, seed: 5, parts: { lead: true, pad: true, bass: true } },
  parts: { bass: { pattern: 'donk', density: 40, movement: 25, octave: 1, seed: 11 }, pad: { pattern: 'push', density: 40, movement: 25, octave: 3, seed: 12 }, lead: { pattern: 'motif', density: 50, movement: 40, octave: 4, seed: 13 } }, ...o });

test('renderPart = generator → ending → chaos, same as the app did; renderAll feeds the lead to a unison bass', () => {
  const st = settings({ ending: { type: 'drop', every: 4, parts: { lead: true, pad: false, bass: true } } });
  const f = frame(st);
  const expect = applyEnding(f, 'lead', genLead(f, { pattern: 'motif', density: 50, movement: 40, octave: 4, seed: 13 }), st.ending, 13);
  assert.deepEqual(renderPart(st, 'lead'), expect);
  assert.deepEqual(renderPart(st, 'pad'), genPad(f, { pattern: 'push', density: 40, movement: 25, octave: 3, seed: 12 })); // pad not in the ending's parts
  assert.deepEqual(renderPart(st, 'lead', [], { seed: 99 }), applyEnding(f, 'lead', genLead(f, { pattern: 'motif', density: 50, movement: 40, octave: 4, seed: 99 }), st.ending, 99));
  const metal = settings({ scale: 'phrygian', prog: 'i bII', per: 2, ext: 5, parts: { bass: { pattern: 'unison', octave: 1, seed: 9 }, pad: { pattern: 'long', octave: 3, seed: 9 }, lead: { pattern: 'palm', density: 55, movement: 45, octave: 2, seed: 9 } } });
  const all = renderAll(metal); assert.deepEqual(new Set(all.bass.map(n => n.s)), new Set(all.lead.map(n => n.s)));
});

test('variations: six of them, deterministic, inside the loop and MIDI range, every part present', () => {
  const st = settings(); const notes = renderAll(st);
  const a = makeVariations(st, notes), b = makeVariations(st, notes);
  assert.deepEqual(a.map(v => v.id), VARIATIONS.map(v => v.id)); assert.equal(a.length, 6);
  assert.deepEqual(a, b);
  for (const v of a) for (const k of PARTS) { assert.ok(v.notes[k].length > 0, `${v.id} ${k} empty`); for (const n of v.notes[k]) assert.ok(n.s >= 0 && n.d >= 1 && n.s + n.d <= 128 && n.p >= 0 && n.p <= 127 && n.v >= 1 && n.v <= 127, `${v.id} ${k} out of range`); }
  for (const g of ['techno', 'trap', 'death', 'bossanova', 'italodisco']) { // a few genres end to end, 8 and 16 bars
    const G = GENRES[g]; for (const bars of [8, 16]) {
      const s = settings({ scale: G.scale, prog: G.prog, per: G.per, ext: G.ext, bars, parts: { bass: { pattern: G.bass, density: G.density, movement: G.movement, octave: G.bassOct ?? 1, seed: 3 }, pad: { pattern: G.pad, density: G.density, movement: G.movement, octave: 3, seed: 4 }, lead: { pattern: G.lead, density: G.density, movement: G.movement, octave: G.leadOct ?? 4, seed: 5 } } });
      for (const v of makeVariations(s, renderAll(s))) for (const k of PARTS) for (const n of v.notes[k]) assert.ok(n.s + n.d <= bars * STEPS && n.p >= 0 && n.p <= 127, `${g} ${bars} ${v.id} ${k}`);
    }
  }
});

test('variations: intro, fill, alt A, alt B, thin and peak each do what they say', () => {
  const st = settings(); const notes = renderAll(st); const by = Object.fromEntries(makeVariations(st, notes).map(v => [v.id, v.notes]));
  const half = 64, rhythm = (ns) => ns.map(n => `${n.s}:${n.d}`).join(' '); const f = frame(st);
  // intro: no lead before the half, bass = the root of every bar held (a gap before the downbeat), the pad split per bar and swelling
  assert.ok(by.intro.lead.every(n => n.s >= half)); assert.deepEqual(by.intro.lead.map(n => [n.s, n.p]), notes.lead.filter(n => n.s >= half).map(n => [n.s, n.p]));
  const earlyBass = by.intro.bass.filter(n => n.s < half); assert.equal(earlyBass.length, 4);
  earlyBass.forEach((n, b) => { assert.equal(n.s, b * 16); assert.equal(n.d, 15); assert.equal(n.p % 12, (9 + f.perBar[b].root) % 12); });
  assert.deepEqual(by.intro.bass.filter(n => n.s >= half).map(n => [n.s, n.p]), notes.bass.filter(n => n.s >= half).map(n => [n.s, n.p]));
  const earlyPad = by.intro.pad.filter(n => n.s < half); assert.ok(earlyPad.every(n => n.s % 16 + n.d <= 16)); // one piece per bar
  const padBars = [...new Set(earlyPad.map(n => Math.floor(n.s / 16)))].sort(); assert.ok(padBars.length >= 3);
  const vOf = (b) => Math.max(...earlyPad.filter(n => Math.floor(n.s / 16) === b).map(n => n.v)); assert.ok(vOf(padBars[0]) < vOf(padBars[padBars.length - 1]));
  // fill: a run in the last beat of the phrase (every 8 bars), the phrase untouched before
  assert.equal(by.fill.lead.filter(n => n.s >= 7 * 16 + 12).length, 4); assert.deepEqual(by.fill.lead.filter(n => n.s < 7 * 16), notes.lead.filter(n => n.s < 7 * 16));
  const st16 = settings({ bars: 16 }); const n16 = renderAll(st16); const fill16 = makeVariations(st16, n16).find(v => v.id === 'fill').notes;
  assert.equal(fill16.lead.filter(n => n.s >= 7 * 16 + 12 && n.s < 8 * 16).length, 4, 'a fill at bar 8 too'); assert.equal(fill16.lead.filter(n => n.s >= 15 * 16 + 12).length, 4);
  // alt A: same rhythm, some other notes, downbeats on chord tones; pad = same rhythm, re-voiced, no duplicate notes
  assert.equal(rhythm(by.altA.lead), rhythm(notes.lead)); assert.notDeepEqual(by.altA.lead.map(n => n.p), notes.lead.map(n => n.p));
  for (const n of by.altA.lead) if (n.s % 16 === 0) assert.ok(chordPcs(f, n.s / 16).includes(n.p % 12));
  assert.equal(rhythm(by.altA.pad), rhythm(notes.pad)); assert.notDeepEqual(by.altA.pad.map(n => n.p), notes.pad.map(n => n.p));
  assert.equal(new Set(by.altA.pad.map(n => `${n.s}:${n.p}`)).size, by.altA.pad.length);
  // alt B: sibling seeds, bass and pad move a bit more; a locked part keeps its line
  assert.deepEqual(by.altB, renderAll(st, (k) => ({ seed: siblingSeed(st.parts[k].seed), ...(k === 'lead' ? {} : { movement: st.parts[k].movement + 15 }) })));
  assert.notEqual(siblingSeed(13), 13); assert.ok(siblingSeed(999999) >= 1 && siblingSeed(999999) <= 999999);
  const locked = settings(); locked.parts.pad.lock = true; const edited = { ...notes, pad: [{ p: 60, s: 0, d: 128, v: 50 }] };
  const lockedB = makeVariations(locked, edited).find(v => v.id === 'altB').notes; assert.deepEqual(lockedB.pad, edited.pad); assert.deepEqual(lockedB.lead, by.altB.lead);
  // thin: bass = one note every two bars an octave up, lead keeps its strong beats, pad untouched
  assert.equal(by.thin.bass.length, 4); by.thin.bass.forEach((n, i) => { assert.ok(n.s >= i * 32 && n.s < (i + 1) * 32); const orig = notes.bass.find(m => m.s === n.s); assert.equal(n.p, orig.p + 12); });
  assert.ok(by.thin.lead.length < notes.lead.length); for (const n of notes.lead) if (n.s % 8 === 0) assert.ok(by.thin.lead.some(m => m.s === n.s && m.p === n.p));
  assert.deepEqual(by.thin.pad, notes.pad);
  // peak: short notes become repeats, never fading below 80%; last bar of the lead an octave up; the pad louder
  assert.ok(by.peak.bass.length >= notes.bass.length); for (const n of by.peak.bass) assert.ok(n.v >= 80);
  const lastBar = notes.lead.filter(n => n.s >= 7 * 16); if (lastBar.length) assert.ok(by.peak.lead.filter(n => n.s >= 7 * 16).every(n => lastBar.some(m => m.p + 12 === n.p)));
  assert.ok(by.peak.pad.every((n, i) => n.v > notes.pad[i].v));
});

test('variations respect the pattern: held subs stay held, the psy bass stays on one pitch, a riff keeps its chromatic accents, a unison bass follows every variation', () => {
  const G = GENRES; const from = (g, bars = 8, seed = 3) => settings({ scale: G[g].scale, prog: G[g].prog, per: G[g].per, ext: G[g].ext, bars, parts: { bass: { pattern: G[g].bass, density: G[g].density, movement: G[g].movement, octave: G[g].bassOct ?? 1, seed }, pad: { pattern: G[g].pad, density: G[g].density, movement: G[g].movement, octave: 3, seed: seed + 1 }, lead: { pattern: G[g].lead, density: G[g].density, movement: G[g].movement, octave: G[g].leadOct ?? 4, seed: seed + 2 } } });
  const vars = (st) => Object.fromEntries(makeVariations(st, renderAll(st)).map(v => [v.id, v.notes]));
  // dnb: a held sub is never chopped by peak (no run of fading sixteenths), thin lifts it an octave, intro = a root per bar
  for (const seed of [3, 7, 11]) { const st = from('dnb', 8, seed), main = renderAll(st), v = vars(st);
    for (const n of main.bass) if (n.d >= 8) assert.ok(v.peak.bass.some(m => m.s === n.s && m.d === n.d), `held sub kept at ${n.s}`);
    assert.ok(v.peak.bass.every(n => n.v >= 80)); assert.equal(v.intro.bass.filter(n => n.s < 64).length, 4); assert.ok(v.thin.bass.length <= 4 && v.thin.bass.every(n => n.p >= main.bass[0].p)); }
  // psytrance: rolling bass stays on one pitch in alt A; peak fills the last bar
  { const st = from('psytrance'), v = vars(st); assert.equal(new Set(v.altA.bass.map(n => n.p)).size, 1); assert.equal(v.peak.bass.filter(n => n.s >= 7 * 16).length, 16); }
  // jump up: the pedal lead moves as a whole (one pitch, another chord tone); peak keeps the riff's glides
  { const st = from('jumpup'), main = renderAll(st), v = vars(st); assert.equal(new Set(main.lead.map(n => n.p)).size, 1); assert.equal(new Set(v.altA.lead.map(n => n.p)).size, 1); assert.notEqual(v.altA.lead[0].p, main.lead[0].p);
    assert.ok(v.peak.bass.filter(n => n.g).length >= main.bass.filter(n => n.g).length * 0.8); }
  // death: palm accents stay inside the chromatic pool, root chugs stay; tremolo alt A keeps the sixteenths; unison bass follows every variation
  for (const g of ['death', 'sludge', 'black']) for (const bars of [8, 16]) for (const seed of [3, 101]) { const st = from(g, bars, seed), main = renderAll(st), v = vars(st);
    if (g === 'death') { const root = main.lead.map(n => n.p).sort((a, b) => main.lead.filter(x => x.p === a).length - main.lead.filter(x => x.p === b).length).pop(); const pool = new Set([root, ...[1, 6, 3, 7, 5, -1].map(i => root + i)]); for (const n of v.altA.lead) assert.ok(pool.has(n.p), `${g} alt A ${n.p} outside the riff pool`); }
    if (g === 'black') { assert.equal(v.altA.lead.length, main.lead.length); assert.ok(v.altA.lead.every(n => n.d === 1)); assert.equal(v.thin.lead.length, main.lead.length / 2); }
    if (st.parts.bass.pattern === 'unison') for (const id of ['intro', 'fill', 'altA', 'altB', 'thin', 'peak']) { const n = v[id]; const onsets = (ns) => new Set(ns.map(x => x.s));
      const leadOn = onsets(n.lead), bassOn = onsets(n.bass); const half = bars * 8;
      for (const s of bassOn) if (!(id === 'intro' && s < half)) assert.ok(leadOn.has(s), `${g} ${bars} ${seed} ${id}: bass alone at ${s}`);
      for (const s of leadOn) assert.ok(bassOn.has(s), `${g} ${bars} ${seed} ${id}: lead alone at ${s}`); }
    if (g === 'black') for (const grp of [v.altA.pad]) assert.equal(new Set(grp.map(n => `${n.s}:${n.p}`)).size, grp.length); // drone re-voicing never duplicates
  }
});

test('zip of several files: every entry listed in the central directory with its name and size', () => {
  const { zipStored } = { zipStored: makeZip };
  const files = [{ name: 'set/01-main.mid', data: Uint8Array.from([1, 2, 3]) }, { name: 'set/02-intro.mid', data: Uint8Array.from([4, 5]) }];
  const z = zipStored(files); const dv = new DataView(z.buffer);
  const eocd = z.length - 22; assert.equal(dv.getUint32(eocd, true), 0x06054b50); assert.equal(dv.getUint16(eocd + 10, true), 2);
  let p = dv.getUint32(eocd + 16, true); const names = [];
  for (let i = 0; i < 2; i++) { assert.equal(dv.getUint32(p, true), 0x02014b50); const size = dv.getUint32(p + 24, true), nl = dv.getUint16(p + 28, true); names.push([new TextDecoder().decode(z.slice(p + 46, p + 46 + nl)), size]); p += 46 + nl; }
  assert.deepEqual(names, [['set/01-main.mid', 3], ['set/02-intro.mid', 2]]);
});

test('ambient: seven versions, no kick guide, one chord every four bars; drift = few long chord-tone notes', async () => {
  const { KICKS } = await import('../src/punch/gen.js');
  const ids = ['ambient', 'ambientpiano', 'darkambient', 'drone', 'spaceambient', 'ambientdub', 'dubtechno'];
  for (const id of ids) { const g = GENRES[id]; assert.ok(g, id); assert.equal(g.per, 4, `${id} per`); assert.ok(g.bpm <= 120, `${id} bpm`); }
  assert.deepEqual(KICKS.none, { kick: [], snare: [] });
  assert.ok(ids.filter(id => GENRES[id].kick === 'none').length >= 5);
  for (const seed of [1, 2, 3, 7, 11]) for (const bars of [8, 16]) {
    const f = frame({ key: 2, scale: 'dorian', prog: 'i7 iv7', per: 4, bars, ext: 9 });
    const l = genLead(f, { pattern: 'drift', density: 20, movement: 30, octave: 5, seed });
    const perPhrase = l.filter(n => n.s < 64).length; assert.ok(perPhrase >= 2 && perPhrase <= 4, `seed ${seed}: ${perPhrase} notes in four bars`);
    for (const n of l) { assert.ok(n.d >= 4, `seed ${seed}: short note`); assert.ok(n.s % 8 === 0); if (n.s % 16 === 0) assert.ok(chordPcs(f, n.s / 16).includes(n.p % 12), `seed ${seed}: downbeat ${n.p} not a chord tone`); }
    for (let i = 1; i < l.length; i++) assert.ok(l[i - 1].s + l[i - 1].d <= l[i].s, 'drift notes never overlap');
  }
  const dense = genLead(frame({ key: 2, scale: 'minor', prog: 'i', per: 4, bars: 8, ext: 5 }), { pattern: 'drift', density: 100, seed: 4 });
  assert.equal(dense.filter(n => n.s < 64).length, 4);
});

test('metal additions: dungeon synth, keller and medieval have no blast; raw black is unison power chords on a blast; the tabor marches', async () => {
  const { KICKS } = await import('../src/punch/gen.js');
  for (const id of ['dungeonsynth', 'keller', 'medieval', 'rawblack']) assert.ok(GENRES[id], id);
  assert.equal(GENRES.dungeonsynth.kick, 'none'); assert.equal(GENRES.keller.kick, 'none'); assert.equal(GENRES.medieval.kick, 'tabor');
  assert.deepEqual(KICKS.tabor.kick, [0, 6, 8]);
  const g = GENRES.rawblack; assert.equal(g.kick, 'blast'); assert.equal(g.ext, 5); assert.equal(g.bass, 'unison'); assert.ok(g.bpm >= 190);
  const f = frame({ key: 4, scale: g.scale, prog: g.prog, per: g.per, bars: 8, ext: g.ext });
  const riff = genLead(f, { pattern: g.lead, density: g.density, movement: g.movement, octave: g.leadOct, seed: 5 });
  const bass = genBass(f, { pattern: 'unison', octave: g.bassOct, seed: 5, lead: riff });
  assert.equal(riff.length, 128); assert.deepEqual(new Set(bass.map(n => n.s)), new Set(riff.map(n => n.s)));
  const m = GENRES.medieval; const fm = frame({ key: 2, scale: m.scale, prog: m.prog, per: m.per, bars: 8, ext: m.ext });
  const melody = genLead(fm, { pattern: m.lead, density: m.density, movement: m.movement, octave: m.leadOct, seed: 2 });
  assert.ok(fm.scale.includes(9), 'dorian has the raised sixth'); for (const n of melody) assert.ok(n.p >= 60, 'medieval melody sits high');
});
