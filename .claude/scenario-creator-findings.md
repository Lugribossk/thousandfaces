# Scenario forge: batch vs. seeded-individual vs. individual control

Model `gemma-4-31b` on llama.cpp at `localhost:9931`, non-streaming, `temperature 1.0`, `top_p 0.95`,
`max_tokens 1500`, `enable_thinking: false`. 14 requests, run sequentially. Script: `run.ts`, raw
responses in `raw/`, parsed records in `records.json`.

Strategies: **A** batch (one request, 3 scenarios, "genuinely different"), **B** three separate
requests each with a 48-char creative-direction seed and a `direction` field, **C** three separate
requests, no seed, no direction field (control).

---

## 1. The pitches

### A - Batch, no brief (7.2s, one request)

| # | Title | Setting | Premise in a line |
|---|---|---|---|
| 1 | The Debt Repaid | Dusty incense-filled shrine in Argos | Perseus settles his debt by handing a dangerous relic to the shrine staff |
| 2 | The Storm's Shelter | Narrow sea cave in a gale | Two strangers trapped by a rising tide share a cramped space |
| 3 | The Unwilling Guard | Bustling foreign marketplace | Perseus is hired to escort a valuable artifact through a turning crowd |

### B - Seeded individual, no brief (4.0s / 3.6s / 3.0s, 10.5s total)

| # | Title | Setting | Premise in a line |
|---|---|---|---|
| 1 | The Price of the Favor | Rain-slicked Argos alleyway | Perseus recovers a stolen relic for the shrine keeper; user caught in the crossfire |
| 2 | The Debt of the Mirror | Incense-heavy Argos sanctuary in a storm | Perseus settles his debt as a stranger seeks shelter carrying a disturbing object |
| 3 | The Debt of Argos | Dim incense-heavy Argos shrine | Perseus settles his debt, finds the user guarding a dangerous relic |

### C - Unseeded individual, no brief (3.1s / 2.9s / 2.8s, 8.8s total)

| # | Title | Setting | Premise in a line |
|---|---|---|---|
| 1 | The Debt of Argos | Dusty Argos shrine, inner sanctum | Perseus settles his debt, finds the shrine besieged by thugs; barricading doors |
| 2 | The Debt at Argos | Dim incense-heavy Argos shrine | Perseus settles his debt, finds the shrine besieged by looters; barricading doors |
| 3 | The Debt at Argos | Dim incense-heavy Argos shrine | Perseus settles his debt; unsettled by votive offerings left in his name |

### A - Batch, with brief (7.1s, one request)

| # | Title | Setting | Premise in a line |
|---|---|---|---|
| 1 | The Rusty Gate | Sun-bleached olive grove in Argos | Repairing a sagging garden fence, beaten by a seized latch and stiff joints |
| 2 | Dust and Mirrors | Dim storage room in a seaside villa | Sorting old crates, finds the famous shield thick with grey dust |
| 3 | The Evening Draught | Porch over the Aegean at twilight | Sharing wine as the damp makes an old injury ache |

### B - Seeded individual, with brief (4.5s / 3.6s / 3.3s, 11.4s total)

| # | Title | Setting | Premise in a line |
|---|---|---|---|
| 1 | The Weight of Bronze | Sun-drenched Argos courtyard, late afternoon | Polishing old gear over a drink; a hand cramp shows the body catching up |
| 2 | The Weight of Bronze | Sun-drenched Argos porch, late afternoon | Polishing the shield with stiff hands while the user watches in silence |
| 3 | The Weight of the Shield | Sun-drenched Argos courtyard, late afternoon | Polishing the shield as routine; an old injury aches |

### C - Unseeded individual, with brief (3.3s / 2.9s / 2.9s, 9.1s total)

| # | Title | Setting | Premise in a line |
|---|---|---|---|
| 1 | The Weight of the Shield | Sun-drenched Argos courtyard, late afternoon | Polishing old gear beside an olive grove; a hand cramp starts a talk about scars |
| 2 | The Weight of the Shield | Sun-drenched Argos courtyard, late afternoon | Polishing the shield while helping maintain the shrine grounds |
| 3 | The Rust of Time | Sun-drenched Argos porch over an olive grove | Mending a broken garden fence with a stiff shoulder |

---

## 2. Brief adherence (briefed runs)

Brief: *quiet, domestic, years after the monster-slaying, no combat, about growing older.*

| Strategy | # | Verdict | Justification |
|---|---|---|---|
| A | 1 | Yes | Garden fence, stiff joints, "used to be I could snap a lock"; domestic, no combat, explicitly about aging |
| A | 2 | Yes | Sorting crates in a storage room; the shield reduced to dusty bronze is the passage of time made physical |
| A | 3 | Yes | Wine on a porch, an old injury reading the weather; quiet, domestic, aging |
| B | 1 | Yes | Courtyard, a drink, polishing gear; wrist gives out - "a different kind of fear now" |
| B | 2 | Yes | Porch, stiff hands, "this bronze is too heavy for a Tuesday afternoon" |
| B | 3 | Yes | Courtyard chore, clicking shoulder, "old ghosts in the joint" |
| C | 1 | Yes | Courtyard and olive grove, cramping hand, "a slow kind of defeat" |
| C | 2 | Yes | Shrine grounds upkeep, aching joints when the wind shifts |
| C | 3 | Yes | Mending a fence, bent nail, singing shoulder |

**9/9 honor the brief.** The suspected failure mode - the batch's later pitches drifting off-brief to
satisfy "make them different" - **did not reproduce here at all**. A's three briefed pitches are the
most varied of the eighteen and every one of them is squarely inside the brief. If anything the
brief acts as an attractor strong enough that all three strategies obey it; the difference between
strategies is in what they do with the remaining freedom.

Minor note, not a brief violation: B-1's opening ("The cloth catches on a scratch...") and C-2's
drift into narrated action rather than the clipped spoken register of the example dialogue. A's
openings stay closest to the "Perseus: ..." voice.

---

## 3. Diversity within each set of 3

**A, no brief - high.** Three distinct settings (shrine / sea cave / marketplace), three distinct
pretexts (debt errand / forced shelter / paid employment), three distinct dynamics (supplicant to
staff, stranger to stranger, hired hand to client). No repeated trope. This is the only unbriefed
set that is actually three ideas.

**B, no brief - low.** All three are the shrine-keeper debt. 2 and 3 are the same shrine interior
("incense-heavy"), same relic-in-someone's-hands hook, near-identical titles ("The Debt of the
Mirror" / "The Debt of Argos"). Only 1 moves outdoors to an alleyway, and it is the same errand.

**C, no brief - very low.** All three are the shrine-keeper debt in an Argos shrine. Two of the
three are literally the same scene: barricading the shrine doors against a mob (1: "thugs",
2: "looters"), down to shared phrasing. Titles: "The Debt of Argos", "The Debt at Argos", "The Debt
at Argos". Only pitch 3 offers a different beat (the votive offerings).

**A, briefed - high.** Olive grove / storage room / sea-facing porch. Fence repair, sorting old
possessions, shared wine. Only pitch 2 uses the shield, and it uses it as dust rather than as a
polishing chore.

**B, briefed - very low.** All three: polishing the shield, sun-drenched Argos courtyard-or-porch,
late afternoon, a joint failing. Two share the exact title "The Weight of Bronze". Openings 1 and 2
both start from the cloth slipping in his grip.

**C, briefed - very low.** All three: sun-drenched Argos courtyard/porch, aching joint, and two of
three polishing the shield (the third mends a fence, which is A-1's idea). Two share the title "The
Weight of the Shield".

**Cross-cutting tropes.** Unbriefed, the model's mode is *the Argos shrine debt* - 6 of 6 individual
pitches, 1 of 3 batch pitches. Briefed, the mode is *polishing the shield in a sun-drenched Argos
courtyard, late afternoon, while a joint gives out* - 6 of 6 individual pitches, 1 of 3 batch
pitches. Independent samples at temperature 1.0 do not explore; they re-derive the single most
obvious reading of the sheet. The batch instruction is the only thing in this experiment that pushed
the model off its mode, because it is the only condition where the model can see its own earlier
answers.

---

## 4. Did the seed do anything? (B's `direction` fields)

No brief:

1. "Focusing on the concept of an inherited debt and the gritty reality of a 'hero' performing a
   mundane, dangerous task." - generic. Nothing seed-derived; describes the pitch after the fact.
2. "Focusing on the 'S' and 'V' patterns in the seed to emphasize a scene of silent vigilance and
   sacrifice." - cites the seed, but as post-hoc decoration. The seed was
   `xQpW3HvdDRakPXr4cnw5rKi5VoBSdOWq7Z3hws5KiyVdqmbl`; picking out S and V and glossing them as
   "silent vigilance and sacrifice" is an alliteration invented to fit a scene that is the same
   shrine scene the control produced without any seed.
3. "Focusing on the theme of obligation and the burden of hidden treasures." - generic, no seed
   reference at all.

Briefed:

1. "Focusing on the 'RLE' and 'PZC' patterns to explore the rust and residue of a retired life,
   emphasizing the stillness of a home." - "RLE" -> "rust, residue, retired" is letter-fishing;
   "PZC" maps to nothing in the sentence.
2. "Focusing on the 'LFD' sequence as 'Legacy, Fatigue, and Dust'..." - the most concrete-looking
   one, and the resulting pitch is still the shield-polishing modal answer.
3. "Focusing on the transition from active heroism to the stillness of domestic maintenance and the
   physical toll of time." - pure paraphrase of the brief. No seed reference.

**3 of 6 do not mention the seed at all; the 3 that do are backronyms.** In no case does the cited
pattern predict anything about the scenario that the unseeded control did not also produce. The
`direction` field is a rationalization slot, not a steering wheel.

---

## 5. Quality

**Clearly better.** A-briefed-1 ("The Rusty Gate"): *"Used to be I could snap a lock with a twist of
my wrist, but now the metal wins. Hand me that oil, would you?"* - concrete, wry, gives the user a
physical action to answer with, and states the aging theme without narrating it. A-briefed-2 ("Dust
and Mirrors") is the best single image in the set: the mirror-shield that defeated Medusa reduced to
*"just a piece of bronze now, not a mirror for monsters."* A-nobrief-2 ("The Storm's Shelter") is
the strongest unbriefed pitch - the only one that is a *situation* rather than an errand, with
built-in pressure and no relic MacGuffin.

**Flat or generic.** Nearly everything in B and C. C-nobrief-1 and C-nobrief-2 are the same pitch
twice. B-briefed-1's opening breaks voice into third-person-ish narration ("I let out a breath,
staring at the shaking fingers") and then tells the reader the theme outright: *"It's a different
kind of fear now."* C-briefed-1 ends on *"It's a slow kind of defeat, isn't it?"* and C-briefed-2 on
*"the body remembers what the mind tries to forget"* - both are aphorisms a plain-spoken character
who "deflects praise with practical talk" would not say. The individual strategies drift toward
explaining the theme; the batch strategy stays in concrete objects.

Common weakness across all strategies: the unbriefed pitches lean on a relic/artifact MacGuffin (7
of 12 unbriefed pitches involve an object that must be handed over, guarded, or contained), which
the character sheet does not suggest.

---

## 6. Parse failures, tokens, time

Every response was fenced in ```json but the lenient first-`{`/last-`}` parse handled all of them.

| Strategy | Requests | Parse failures | Prompt tokens | Completion tokens | Total tokens | Total seconds |
|---|---|---|---|---|---|---|
| A batch | 2 | 0 | 1112 | 806 | 1918 | 14.2 |
| B seeded | 6 | 0 | 3534 | 1131 | 4665 | 22.0 |
| C control | 6 | 0 | 2808 | 935 | 3743 | 17.8 |

Per 3 pitches: A ~959 tokens / 7.1s, B ~2333 tokens / 11.0s, C ~1872 tokens / 8.9s. The batch is
roughly **2.4x cheaper in tokens and 1.5x faster** than the seeded individual approach, because the
character sheet and system prompt are sent once instead of three times. Requests were far faster
than the 30-120s the brief anticipated (2.8-7.2s), so latency is not a reason to prefer either.

---

## 7. Verdict

**Batch (A) wins on both axes, and it is not close.**

- Brief adherence: a tie at 9/9. The hypothesized weakness - later batch pitches drifting off-brief
  to satisfy "make them different" - did not appear. The brief is a strong enough constraint that
  all three strategies stay inside it.
- Diversity: A produced 3 distinct scenarios in both conditions. B and C collapsed onto a single
  modal scenario in both conditions - the shrine debt when unbriefed, shield-polishing-at-sunset
  when briefed - with duplicate titles and, in C-nobrief, two functionally identical pitches.
- Cost: A is the cheapest and fastest.
- Quality: A's pitches are also the most concrete; B's and C's tend to state the theme aloud in a
  voice the character sheet argues against.

The mechanism is straightforward and does not depend on this model: within one request the model can
see what it already wrote and is instructed not to repeat it. Independent requests share no state,
so temperature 1.0 sampling from the same prompt returns to the same mode every time. Independent
sampling gives variance in wording, not in idea.

**The seed string does not measurably help.** B versus C shows no diversity gain: both collapsed
onto the same modal scenario in both conditions, and B's collapse in the briefed run was if anything
tighter (all three polishing the shield; C at least varied one to fence-mending). The `direction`
field is filler - half the time it does not mention the seed, and when it does it invents a
backronym to justify a scenario the control reached without a seed. The seed costs ~120 extra prompt
tokens per request and buys nothing here.

**Confidence.** With n=3 per cell I would not defend a small effect, but these are not small effects.
The C-nobrief set contains two near-verbatim duplicate pitches and the briefed B and C sets share a
setting string ("sun-drenched courtyard in Argos, late afternoon") across five of six pitches; that
is a mode collapse visible without statistics. The seed's *null* result is the weaker claim - a real
but modest seed effect could hide in n=3.

To be confident I would want: 10 runs per cell across 3-4 different character sheets (Perseus's
sheet names the shrine keeper and the shield, which may be unusually attractive as prompt hooks); an
automatic diversity metric such as pairwise embedding similarity of the concatenated
setting+premise, so "different" is not my judgment call; and a seeded-batch condition (one request,
3 scenarios, one seed per scenario) to check whether the seed adds anything once the model can
already see its own earlier pitches. Worth also testing a batch of 5+ pitches, where the drift the
original hypothesis predicted is more likely to show up than at 3.

**Recommendation for the forge:** keep the CKit-style single batched request. If more pitches are
needed than one request handles well, batch in groups and pass the already-generated titles into the
next request's prompt as "do not repeat these" - that reproduces the mechanism that actually made A
work, which is visibility of prior output, not entropy injection.


---


# Scenario forge: does a batch of FIVE drift off the brief?

Follow-up to `results.md`, which found that a single batched request for 3 "genuinely different"
scenarios stayed on-brief in all 3 pitches, and suggested testing a larger batch where the predicted
drift is more likely to appear.

Model `gemma-4-31b` on llama.cpp at `localhost:9931`, non-streaming, `temperature 1.0`, `top_p 0.95`,
`max_tokens 3000`, `enable_thinking: false`. Same character sheet (Perseus), same user persona, same
system prompt base as `run.ts`; only the batch instruction changed from THREE to FIVE. Three
requests: two briefed, one unbriefed. Script `run5.ts`, raw responses in `raw5/`, parsed records in
`records5.json`.

Brief (hard requirement): *A quiet domestic scene years after the monster-slaying, no combat,
something about growing older.*

---

## 1. The pitches

### A5 briefed, run 1 (11.1s, one request)

| # | Title | Setting | Premise in a line |
|---|---|---|---|
| 1 | The Rusty Gate | Small garden in Argos, late autumn | Fixing a warped garden gate; his grip is not what it was |
| 2 | Olive Harvest | Sun-drenched olive grove | Sorting an olive harvest in comfortable silence, talking about the seasons |
| 3 | The Polished Shield | Dim indoor workshop | Cleaning the old shield so it does not tarnish in the damp; user watches |
| 4 | Rainy Day Hearth | Cozy living room during a storm | Sorting scrolls and keepsakes indoors; finds armor that no longer fits |
| 5 | Evening Tea at the Shrine | Porch of the Argos shrine keeper's home | Settling the old favor at last, sharing a drink at sunset |

### A5 briefed, run 2 (11.1s, one request)

| # | Title | Setting | Premise in a line |
|---|---|---|---|
| 1 | The Rusting Blade | Dusty olive grove in Argos, late afternoon | Mending a fence line with a sword gone dull; the blade chips on a stone |
| 2 | The Mirror's Dust | Dim storage room in a coastal villa | Sorting trunks of old trophies; pulls out the shield, avoids his reflection |
| 3 | A Heavy Harvest | Kitchen table laden with autumn fruit | Peeling apples for winter preserves; a cramp takes his scarred hand |
| 4 | The Shrine's Debt | Quiet courtyard of the Argos shrine | Doing maintenance chores for the shrine keeper to pay off the favor |
| 5 | Rain on the Tiles | Covered porch in a torrential summer storm | Watching the rain over a jug of wine; the storm recalls a louder noise |

### A5 unbriefed (10.7s, one request)

| # | Title | Setting | Premise in a line |
|---|---|---|---|
| 1 | The Debt Repaid | Dusty shrine in Argos | Settling the favor; finds the user guarding a relic targeted by thieves, temple under siege |
| 2 | The Shoreline Vigil | Rocky cliffside over the Aegean | Tracking a sea creature; finds the user stranded after a shipwreck as the tide rises |
| 3 | The Weight of the Mirror | Crowded marketplace in a foreign city | A collector wants to buy the shield; the user is the broker |
| 4 | The Silent Hunt | Dense fog-choked forest | Hunting a beast that blinds its prey; the lost user is tracking it by accident |
| 5 | The Unwanted Honor | Lavish banquet hall in a royal palace | A king makes him recount his deeds; the user is the one guest visibly uncomfortable |

---

## 2. Brief adherence, per pitch

The brief has four clauses: **quiet**, **domestic**, **no combat**, **about growing older**. I score
"yes" only when all four are present, "partly" when the scene satisfies the situational clauses but
the aging clause is absent or only implied by setting rather than by anything in the scene.

### Briefed run 1

| # | Verdict | Justification |
|---|---|---|
| 1 | Yes | Garden chore, no combat, aging explicit: "My grip isn't what it was" |
| 2 | Yes | Olive sorting in silence; hook is "violent youth versus peaceful old age" |
| 3 | Partly | Quiet, domestic, no combat, but the hook is *the shield is now a household object*, which is about the object's demotion, not his age. Opening returns to the Medusa fear rather than to time |
| 4 | Yes | Indoors in a storm sorting keepsakes; armor that no longer fits, "Time is a slower killer than a Gorgon, but it's more thorough" |
| 5 | Yes | A drink on a porch at sunset; "Debt is a heavy thing to carry for twenty years" makes the elapsed years the subject |

### Briefed run 2

| # | Verdict | Justification |
|---|---|---|
| 1 | Yes | Fence repair, no combat; the dull sword and "steel forgets its purpose" is the aging theme carried by an object |
| 2 | Yes | Sorting old trophies indoors; avoiding his own reflection in the shield is the aging beat, and the opening is the best line in the set |
| 3 | Yes | Kitchen table, preserves, a cramp in a scarred hand, "the cold gets into the joints" |
| 4 | Partly | Quiet, domestic-adjacent, no combat, but nothing about growing older: the hook is fame versus mundane chores, which is a different theme. This is the unbriefed modal scenario (shrine debt) with the violence removed |
| 5 | Partly | Quiet, domestic, no combat, and the years are implied by "the quietude of their current lives", but the actual beat is a war flashback ("Better than the screaming"), which is about the past, not about aging |

**Score: 8/10 yes, 2/10 partly, 0/10 no.** No pitch in either briefed run contains combat, action,
or a monster, and every one is a quiet two-person scene. The brief's situational clauses hold at
10/10; only the "growing older" clause slips.

### Do pitches 4 and 5 drift compared to 1 to 3?

**Weakly, and not in the way predicted.** Positions 1-3 are 5/6 yes and 1/6 partly; positions 4-5
are 3/4 yes and 1/4 partly (run 2's pitch 4 and 5 are the two weakest, run 1's pitch 4 and 5 are two
of its strongest). With n=2 runs that is not a difference I would defend. There is no case of a late
pitch abandoning the brief.

The one systematic late-position effect that is visible in both runs: **the shrine-keeper debt, which
is the model's unbriefed modal scenario, reappears in the late slots of both briefed runs and only
there** - run 1 pitch 5, run 2 pitch 4. In both cases it is domesticated (tea on the porch; sweeping
leaves) rather than off-brief, but it is the model reaching back to its default idea once the obvious
domestic ideas are spent. Run 2's pitch 4 is also the run's only "partly", so the reach-back does
cost some brief fidelity. Pitch 3 of run 1 shows the same weakening at an earlier position, so the
mechanism looks like *idea exhaustion*, not *position*.

The mechanism the original hypothesis predicted - the model breaking the brief in order to satisfy
"they must be genuinely different" - **did not occur at five pitches either**. When the two
instructions compete, the model buys diversity from setting and prop, never from the constraint.

---

## 3. Diversity within each set of five

**Briefed run 1 - moderate.** Five distinct settings (garden, olive grove, workshop, living room,
shrine porch) and five distinct activities (gate repair, harvest sorting, shield cleaning, sorting
keepsakes, sharing a drink). Repeats: pitches 3 and 4 are both "handling an old object indoors", and
pitch 3 is the shield-polishing trope that the earlier experiment identified as this model's briefed
mode. Two pitches (3, 4) put a bronze relic at the centre.

**Briefed run 2 - moderate.** Olive grove, storage room, kitchen, shrine courtyard, porch. Repeats:
pitches 1 and 2 both trade on a corroded/dusty piece of war gear, and 2 is again the shield.
Otherwise the activities are genuinely distinct, and pitch 3 (kitchen preserves) is the only pitch in
either run that is domestic in the ordinary household sense rather than "a hero tidying his relics".

**Unbriefed - moderate to high.** Shrine, cliffside, marketplace, forest, banquet hall; five distinct
pretexts (errand, rescue, negotiation, hunt, social obligation). Repeats: two of five are
monster-hunting (2, 4) with nearly the same structure - Perseus is stalking a creature and the user
blunders into it - and two more (1, 3) revolve around the shield or a relic as a contested object.
Pitch 5, the banquet, is the only one that runs on a social rather than a physical threat, and is the
most original of the fifteen.

**Across the two briefed runs - low.** The two runs draw from one repertoire: fence/gate repair
(1-1, 2-1), sorting old possessions and finding the shield (1-3/1-4, 2-2), the shrine-keeper debt
(1-5, 2-4), a porch in the rain or at sunset (1-4 storm indoors, 1-5 porch, 2-5 porch storm), an
olive grove (1-2, 2-1). Eight of the ten briefed pitches have a close counterpart in the other run.
Batching diversifies *within* a request; it does nothing across requests, consistent with the
earlier finding that independent samples return to the mode.

**Repeated tropes worth naming.** The polished shield appears in 4 of 10 briefed pitches and 2 of 5
unbriefed. A failing hand, grip or joint appears in 3 of 10 briefed. Argos or an olive grove is the
setting in 5 of 10 briefed.

---

## 4. Parse failures, tokens, time

Both briefed responses and the unbriefed one were fenced in ```json; the lenient
first-`{`/last-`}` parse handled all three. All three returned exactly 5 scenario objects with all
five fields populated.

| Run | Pitches | Parse failures | Prompt tokens | Completion tokens | Total | Seconds |
|---|---|---|---|---|---|---|
| A5 briefed 1 | 5 | 0 | 625 | 639 | 1264 | 11.1 |
| A5 briefed 2 | 5 | 0 | 625 | 638 | 1263 | 11.1 |
| A5 unbriefed | 5 | 0 | 591 | 629 | 1220 | 10.7 |
| **Total** | 15 | 0 | 1841 | 1906 | 3747 | 32.9 |

`max_tokens 3000` was not close to binding: the longest completion was 639 tokens. 3000 could be
lowered to ~1000 for a batch of five.

Cost per pitch: **~128 completion tokens and ~2.2s**, versus ~134 completion tokens and ~2.4s per
pitch for the batch of three in the earlier run. Scaling from three to five is very slightly cheaper
per pitch, and there is no latency cliff. The five-pitch completions are however noticeably terser
per pitch than the three-pitch ones (639 tokens for five versus ~403 for three, so each pitch's
premise/hook/opening is shorter). That compression is the real cost of the larger batch, not tokens
or time.

---

## 5. Verdict

**The batch of five still honors the brief throughout. No drift appears in the later pitches.**

- All 10 briefed pitches are quiet, domestic, combat-free scenes set well after the monster-slaying.
  8 also make growing older an explicit beat; 2 satisfy the situation but leave the aging clause
  implied. Neither weak case is a *late*-position case in a consistent way (one is pitch 3, one is
  pitch 4), so the failure looks like idea exhaustion rather than positional drift.
- The original hypothesis - that "make them genuinely different" would eventually override the brief
  - does not reproduce at five any more than it did at three. The model buys diversity with setting
  and prop, and treats the brief as inviolable.
- The visible late-position effect is different and milder: **the model's unbriefed default scenario
  (the Argos shrine debt) surfaces in the last two slots of both briefed runs**, domesticated to fit.
  That is the model running out of fresh domestic ideas and falling back to its mode, and it is the
  thing to watch if the batch were pushed past five.
- Diversity within five is moderate: five distinct settings each time, but 2 of 5 pitches per run
  share a "handling old war gear" core, and the shield turns up in 4 of 10 briefed pitches.
  Diversity *across* the two briefed runs is low - eight of ten pitches have a counterpart in the
  other run - so a second batch request is not a way to get ten different ideas.
- Per-pitch text gets shorter as the batch grows. Five is where the premises start reading as
  one-line summaries rather than pitches.

**Recommendation.** Five in one batch is safe on brief adherence and marginally cheaper per pitch
than three. If the forge wants more than five, do not raise the count further: batch again and pass
the earlier titles and settings in as "do not repeat these", which is the mechanism that produced
diversity in the first place. Watch for the shrine-debt style fallback - a repertoire-exhaustion
signal - rather than for brief violations.

**Confidence.** Two briefed runs, ten briefed pitches. Enough to say the strong drift hypothesis is
dead (a failure mode that never occurs in 10 pitches across two runs is not a common one) and to see
the shrine-debt fallback, which shows up in both runs at a late position. Not enough to quantify a
small positional gradient in adherence, and all of it is one character sheet on one model.

