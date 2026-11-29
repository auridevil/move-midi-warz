# Punchliner "+6 variations" — functional review (6 personas, 2026-11-29)

Status 2026-11-29: blockers 1–7 and the musical should-fix list addressed (see the work log); UX items open.

Reviewed: the uncommitted change adding six variations (intro, fill, alt A, alt B, thin, peak) to every Punchliner
download (`src/punch/variations.js`, `src/punch/app.js`, `punchliner.html`). Each reviewer drove the real page headlessly
(tools/cdp.mjs), parsed the `.mid` / `.ablbundle`, dumped the variation notes and judged them for their own genre.
Reviewers: techno/psy producer, hip hop/lo-fi beatmaker, DnB/neuro producer, metal riff writer, Move-only live
performer, newbie. Artifacts (dumps, screenshots, scripts): `/tmp/punch-review/<persona>/`.

## Blockers (agreed by ≥ 2 reviewers, confirmed in code)

1. **Takes vs variations contradict each other on screen.** With variations on, the Move Set holds the loaded take
   (or what you hear) + its 6, never the other takes (`app.js:332`), while the takes bar still says "Each take becomes a
   scene on the Move" / "scene = take" (`app.js:297`), `keepTake` still refuses a 9th take "the Move has 8 scenes"
   (`app.js:262`) and the Capture LED dims at 8 takes. The newbie kept a take and found it "thrown away"; the performer
   "would walk on stage with one take thinking I had three". *(newbie, move, dnb, hiphop, metal)*
2. **`.mid ×7` ignores what you hear once a take exists.** `app.js:312` prefers `takes` whenever any exist (pre-existing),
   so after keeping a psy take and switching to techno the `.mid` named `…-techno-…-x7.mid` contains the psy take, while
   the Move Set in the same click exports the techno phrase. *(techno)*
3. **Peak kills the sub.** `applyChaos({ ratchet: 40 })` on a held sub/reese: `reps = n.d` (vary.js:65) turns a 2-bar
   note into 32 sixteenths with velocity `v − k·6` → 16 of them at v ≤ 10, v = 1 at the end. The one place the sub must
   be there, it drops out. Same on sludge ringing chords (14 sixteenths at 64 bpm). Peak is also a no-op on rolling bass /
   acid / tremolo (all 1-step notes) → scene 7 = scene 1 a bit louder. *(dnb, metal, techno)*
4. **Thin splits guitar and bass.** `thin` filters lead and bass with independent dice and is the only lead/bass
   variation not wrapped in `withUnison` (variations.js:75, :96): death 8 bars → 18 bass-only / 5 lead-only onsets.
   A unison bass playing where the guitar rests. Test `punch.test.js:228` checks unison only for altA/altB/fill. *(metal)*
5. **Alt A on power chords emits duplicate same-start notes.** Lowest voice +12 with tones `[0,7,12]`: `[A3,E4,A4]` →
   `[E4,A4,A4]`; `smf.js:44` / `ablbundle.js:17` trim only `m.s > n.s`, so the Move clip gets two identical notes
   (the Move rejects same-pitch overlaps per `ablbundle.js:12`). On a drone `[A2,E3]` → `[E3,A3]`: root pedal gone. *(metal)*
6. **Default-on changes every existing user's loop into a 56-bar clip** (112 at 16 bars; 168 with 3 takes). Migration
   sets `variations: true` on old saves (`app.js:44`). The beatmaker: "my loop isn't a loop anymore"; 21 markers to
   scissor out of one 168-bar region. *(hiphop, move)*
7. **Unverified, potentially fatal live:** every empty drum slot on track 1 has `hasStop: true` (`ablbundle.js:36`), so
   launching scene 2 "intro" would stop a drum clip recorded in scene 1 on the Move. Pre-existing, but the variations
   workflow invites exactly that. Needs a hardware check. *(move)*

## Should fix (musical)

- **Alt A ignores the pattern's logic.** Per-note 25 % moves break the psy one-pitch bass rule (`gen.js:213`) and the
  donk root; on a *pedal* lead (jump up) 21/40 notes move, the hook is gone; on a *palm* riff 56 % of root chugs leave
  the root and chromatic accents (b2/b5) become diatonic; on *tremolo* every sixteenth is re-rolled → scribble.
  Proposal: alt A per pattern — pedal/rolling/donk: transpose the whole line to another shared chord tone; palm/riff:
  swap accents within the chromatic pool; tremolo: move the underlying melody step, not the sixteenths. *(techno, dnb, metal)*
- **Thin is not a breakdown for held basses or for tremolo.** Sub/reese: nothing removed (all notes are first-in-bar);
  donk/rolling: random 35 % subset (`s % 4 === 0` never true off the kick); tremolo: 128 → 49 random sixteenths; pad
  gets *quieter* (×0.85, inaudible on Drift). Proposal: thin = bass out (or octave up, one note per 2 bars), pad up or
  unchanged, lead keeps bar-starts + strong beats; tremolo keeps whole half-bars. *(techno, dnb, metal, hiphop)*
- **Intro bass = bar on / bar off** on 2-bar held notes (only first-in-bar onsets survive, `variations.js:46`); holds
  passing tones (death: the b5 accent held 14 steps); ringing sludge notes cut → 25 % of steps silent. Proposal: retrigger
  the *root* of the covering chord per bar. Intro pad on drone/long = one velocity for the whole scene (v39): the ramp
  collapses on a single note; split the held note per bar or ramp with CC/velocity per bar. *(dnb, metal, techno)*
- **Fill:** only one per 16 bars (`every: f.bars`); DnB/techno want bar 8 too. Fill cuts a drone at beat 4 and
  stabs A2/E3 at v104 (wrong register); the bass run lands on step 12 (the kick) for rolling bass; the run is diatonic
  under a chromatic riff (pre-existing `vary.js:40`). Skip the fill variation when the ending is already `fill`
  (near-duplicate phrase). *(techno, dnb, hiphop, metal)*
- **Peak loses jump-up glides** (`vary.js:66` sets `g: undefined` on every rep); keep `g` on the last rep. Ratchet
  decay makes the build quieter (min vel 68 vs 86). Sludge lift replaces the last note with E4 instead of adding the octave.
- **Alt B is lead-only** for techno/psy/dnb (donk m10, rolling m0, sub ignore the seed): bass/pad identical 30/30 seeds.
  Re-roll density/movement too, or name it "alt lead". Locked bass + unlocked lead → old bass under a new lead.
- **withUnison re-applies the app's ending to the bass** (`variations.js:92` → `renderPart`): with ending=drop the fill
  lead runs into the top while the bass is cut.
- **Muted parts are exported ×7** (pre-existing: `exportMidi` ignores mute), while the descriptions promise "the pad
  from the start" for genres that mute the pad (sludge, death, footwork, jump up).

## Should fix (UX)

- **Stale hint**: unticking the box leaves "scenes 2–7 = its variations" on screen (`#move-hint` never hidden on toggle).
  *(techno, newbie)*
- **No hint after `.mid ×7`**: one file, nothing on screen; the newbie expected 7 files and would never find "peak" at
  bar 49. Also: Live does **not** reliably turn SMF marker meta events into locators (beatmaker could not confirm it;
  `smf.js:25` claims it). Verify in Live; otherwise offer one track per variation or a zip of 7 files. *(newbie, hiphop)*
- **Wording**: "+6 variations" reads as something you can listen to → "export +6 variations"; "×7" → "(7 scenes)" /
  "(7 phrases)"; `-x7` in the file name reads as a version → `-7var`; tooltips use "re-voiced", "sibling seed", "locked
  parts", "ratchets", "hotter velocities", "marker", "scene 8 is free"; alt B should read "same style, different notes,
  like pressing Regenerate once". Hint is 74–83 words in one paragraph with the useful part (scene map) at the end;
  `Scene 1 = take "take 2"` stutters; "scene 8 is free" means nothing (track 1 is empty in every column). *(newbie, move)*
- **Mobile**: descriptions are `title` only → nothing on tap at 760/390; "peak" wraps alone on a third line at 390.
- **Move controller**: Record exports the `.mid` (now ×7, with takes 168 bars); no way to get the Move Set from the Move
  (Shift+Record is unbound); no LED for variations on/off; help table row "Record → export .mid" now wrong by ×7.
- **Scene order**: on the Move scenes are columns left→right; `main, intro, …` plays backwards. Performer and DnB
  producer both want `intro · main · fill · alt A · alt B · thin · peak` (keep `isPlaying` on main). For the `.mid`,
  56 consecutive bars read as an arrangement: `intro → main → fill → alt A → thin → peak → alt B`.
- **Takes**: "one Set per take" (N bundles, each 7 scenes) is the mode the performer wants; takes × variations in one
  `.mid` should be opt-in. The "Load a take and download again" sentence reads as if the current Set has no variations.
- Clip names `Lead · take 2 · alt A` truncate on the Move's display; the track already says Lead.

## Nice to have
Kick guide as a clip on track 1 (note 36); audition a variation in the page before downloading; hanging glides in thin
point at removed notes; track 1 "for drums" still ships the Drift chain; a line break before "Scene 1 =" in the hint.

## What works (all six)
Deterministic, in range, no empties, markers at exact 8/16-bar boundaries, `endStep` pads every track, swing baked
consistently (0 off-grid notes), chaos applied once, Move Set scenes/clips/lengths/`isPlaying`/tempo/scale correct,
7 scenes + 1 free, unison bass correct in fill/alt A/alt B/peak (64/64 runs), intro on sub/jump-up is a real intro,
peak lift on acid is legit, toggle off restores takes-as-scenes, struck-through list + buttons losing ×7 is instantly
clear, choice survives reload, row discoverable next to the download buttons, no console errors at any width.
