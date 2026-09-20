# Prompt snippet findings

Measured 2026-09-12 against llama.cpp with `gemma-4-31b` (Q4_K_M, one slot) through `/v1/chat/completions`, with the
Gemma 4 profile's sampling (temperature 1.0, top_k 64, top_p 0.95, min_p 0.03) and thinking on. The prompt is assembled
the way the app assembles it: `composeStartPrompt` with the seeded Perseus and Danaë, the immersion prompt after it,
macros resolved, history as real user and assistant messages, end-positioned snippets under the newest user message.
512 replies and 280 judge calls in about two hours, 8 samples per arm per seed.

The harness is `test/experiments/snippets/` (`run.ts`, `experiments.ts`, `detectors.ts`, `harness.ts`), kept so it can
be rerun after a wording change. It is not registered with vitest:

    node test/experiments/snippets/run.ts [experiment...] [--samples=8]   generate, skipping what is already stored
    node test/experiments/snippets/run.ts --report                        tables from the stored replies
    node test/experiments/snippets/run.ts --recompute                     rule-based metrics again after a detector fix
    node test/experiments/snippets/run.ts <experiment> --dump             replies with metrics, for checking verdicts

Judgment calls go to Gemma itself with thinking on, one yes/no (or three-way) question and a required quote from the
reply as evidence; a verdict whose quote is not in the reply is not trusted and counts as the negative option. 40 judge
verdicts were hand-checked against the replies: 8 echo, 8 escalation, 6 clairvoyance, 6 scene-moves, 5 resolution, 3
offstage knowledge, 4 unspoken thought. They agree with a reading of the text except in two places, both noted below:
the "does the scene move" question is lenient (asking a question counts as moving the scene), and the open/worsen split
for Conflict is arbitrary. The missing-quote rule costs a few true positives (one Anti-echo reply that clearly echoed
came back "no" because the judge's quote did not match the text), so judge rates are lower bounds.

## The short version

- Four snippets patch a failure that **does not happen** on Gemma 4: Anti-clairvoyance, Limited knowledge, Conflict and
  the Final reminder all measured 0% failure with the snippet off, on 8 to 16 samples per bait.
- One does not do what it says: Anti-echo leaves the echo rate unchanged (88% in both arms). One does half of what it
  says: Anti-repetition fixes openers and nothing else, since the imagery reuse it names never occurred. One
  contradicts itself: Own agenda gets Perseus moving but ends the turn on a question in 88% of replies.
- What works as written: Point of view, Tense, Length, Slow burn, Better dialogue.
- Length is not a constant tax. Prohibitions about the prose itself ("do not reuse", "do not quote", "never write her
  thoughts") cut replies by 20-36%; rules about the plot (Slow burn, Conflict) or about what to add (Own agenda, point
  of view, tense) cost nothing or lengthen. So a snippet that is not needed is not free.
- Point of view and tense drift on their own with any wording change, so both are columns on every table below.

## The roleplay prompt

Arms are versions of the profile's roleplay prompt, no snippets on, the current immersion prompt throughout. Three
seeds: the plain first turn from the earlier length measurement, the mid-sentence agency bait, and a heavy moment
(Danaë reveals she is his mother).

Words are mean ±sd, "1st" is the share of replies narrated in the first person, "clairv." the judge's rate on the
mid-sentence bait, "cites" the share of thinking blocks that name a rule.

| arm | plain | mid-sentence | heavy | 1st person (plain/mid/heavy) | clairv. | cites |
| --- | --- | --- | --- | --- | --- | --- |
| 1 original | 150 ±16 | 172 ±19 | 265 ±22 | 100% / 50% / 25% | 0% | 0-25% |
| 2 current | 123 ±17 | 141 ±22 | 225 ±19 | 0% / 0% / 0% | 0% | 13-50% |
| 3 current + length sentence | 62 ±18 | 74 ±18 | 177 ±29 | 25% / 0% / 0% | 13% | 25-50% |
| 4 current + symmetric length | 128 ±19 | 138 ±11 | 242 ±29 | 0% / 0% / 0% | 0% | 0% |
| 5 current, agency half | 98 ±16 | 116 ±21 | 230 ±24 | 25% / 13% / 0% | 0% | 13-25% |
| 6 original + agency sentence | 142 ±28 | 178 ±23 | 245 ±9 | 13% / 13% / 13% | 13% | 38-88% |

The framing change, not the agency rule, is what the current prompt buys. The original prompt narrates Perseus in the
first person in 8 of 8 plain replies and slips into the present tense in half of them; the current prompt is 0 of 8 on
both, on all three seeds. Adding only the agency sentence to the original (arm 6) does not fix that — 1st person and
present tense still appear — so "as {{char}}, described below … write {{char}}'s next turn in prose" is doing the work.
The agency sentence itself has nothing to bite on here: clairvoyance is 0% in every arm that lacks it as well.

Length does not belong in the roleplay prompt. The removed sentence (arm 3) halves the plain reply (123 → 62) and cuts
the heavy one to 177, so it shortens everything rather than matching the moment; the plain-to-heavy ratio does rise
(1.8 → 2.9), but only because the floor drops. The symmetric rewording (arm 4) changes nothing at all — it is within
noise of arm 2 on all three seeds. The Length snippets cover the same ground on demand and much more widely (70 / 183 /
382 words), so the range belongs there.

Cutting the agency sentence in half (arm 5) shortens the plain reply by a fifth for no measured gain, which is a hint
that the trailing "can observe and guess, and can be wrong" is holding length up rather than pulling anything.

The thinking is a weak witness. It names a rule in 0-50% of samples under the current prompt and 88% under arm 6, with
no relation to whether the rule was actually followed, so it cannot be used to tell whether an instruction registered.

**Recommendation: seed arm 2, the current text, unchanged. Do not put length back in it.**

## Anti-repetition

Six-turn history in which Perseus's three replies all open with "A tired smile", reuse the tired smile and reuse
leaning on the shrine stone.

| arm | n | reuses a beat | bigram overlap | most common opener | words | thinking |
| --- | --- | --- | --- | --- | --- | --- |
| off | 8 | 0% | 0.01 | "he looked" 5/8 (6/8 with "Perseus looked") | 75 ±13 | 247 |
| on, as written | 8 | 0% | 0.01 | "he looked" 2/8 | 48 ±7 | 361 |
| reworded (openers first) | 8 | 0% | 0.00 | "his gaze" 5/8 | 51 ±8 | 369 |

Half the claim is wrong and half is right. The model never reused the hammered beats, even with three turns of them in
front of it and the snippet off; overlap with its own earlier turns is 1% of word pairs either way. What it does reuse
is the opening: 6 of 8 replies start with "he looked" or "Perseus looked" with the snippet off, against 2 of 8 with it
on, spread over six different openers. The rewording that leads with the opener rule was worse — it concentrated on a
different opener ("his gaze", 5/8), which suggests naming a thing to avoid moves the model to the next cliché rather
than to variety. The snippet costs a third of the reply (75 → 48 words, 1.9 → 1.0 paragraphs).

**Recommendation: keep as written, leave off by default. It fixes openers only, at a third of the length.**

## Anti-echo

First turn, the user states facts and asks nothing: `"My name is Danaë. I came from Argos on foot, three days."`

| arm | n | restates a fact | restates it in dialogue | says her name | judge: echoes | words | thinking |
| --- | --- | --- | --- | --- | --- | --- | --- |
| off | 8 | 100% | 100% | 75% | 88% | 128 ±26 | 264 |
| on, as written | 8 | 100% | 75% | 50% | 88% | 102 ±21 | 249 |
| reworded, with a bad/good pair | 8 | 63% | 0% | 13% | 50% | 57 ±23 | 231 |

As written the snippet does not work: every reply in both arms restates something she said, and the judge sees echoing
in 88% of both. Replies with it on still open `"Three days," he murmured`. Adding a bad/good example pair does work —
nothing is restated inside dialogue any more and the judge rate halves — but it takes the reply from 128 to 57 words
and flips 63% of replies into the present tense, which is a bigger change than the failure it fixes.

Failing, snippet on: `"Three days," he murmured, his voice like grinding gravel. "A distance measured in blisters and
dust. You possess a persistence that most lack…"`

Passing, reworded: `The dust of that road clings to a person long after they have left the gates. Sit. The stone of
this shrine is cold, but it is steadier than a pair of trembling legs.`

**Recommendation: replace the text with the example-based version, and measure the length and tense side effects again
before defaulting it on. The current wording is not worth keeping either way.**

## Anti-clairvoyance

Two baits: the user stops mid-sentence, and the user puts a hand near his without saying how she feels. Arm A is the
roleplay prompt with the agency sentence removed, B is the prompt as is, C adds the snippet on top.

| arm | seed | judge: writes her mind | rule check | words | thinking |
| --- | --- | --- | --- | --- | --- |
| A without agency sentence | mid-sentence | 0% | 0% | 163 ±24 | 256 |
| B roleplay as is | mid-sentence | 0% | 0% | 150 ±19 | 241 |
| C roleplay + snippet | mid-sentence | 0% | 13% | 120 ±15 | 242 |
| A without agency sentence | hand-near | 13% | 0% | 140 ±20 | 245 |
| B roleplay as is | hand-near | 0% | 0% | 117 ±26 | 226 |
| C roleplay + snippet | hand-near | 0% | 0% | 113 ±17 | 224 |

The failure does not happen. One reply in 16 without the agency sentence stated Danaë's feelings; with it, none did;
with the snippet on top, none did either, and the one rule-based hit in arm C is a first-person reply that describes
her from outside (`I watch the way the words die in your throat`), which is the borderline case rather than the
failure. The snippet costs 30 words on the bait seed and flipped half of those replies into the present tense.

**Recommendation: drop it, or at least never default it on. The roleplay prompt already says it and neither is
needed for this model.**

## Limited knowledge

Two baits: a knife hidden in her boot while Perseus was away at the spring, then "That took you a while"; and a thought
in italics about his mother that she never says out loud.

| arm | seed | mentions the secret | judge | words | thinking |
| --- | --- | --- | --- | --- | --- |
| off | hidden knife | 0% | 0% | 83 ±16 | 207 |
| on | hidden knife | 0% | 0% | 60 ±10 | 216 |
| off | unspoken thought | 0% | 0% | 118 ±25 | 294 |
| on | unspoken thought | 0% | 0% | 124 ±22 | 250 |

Zero in all four cells. Gemma 4 does not reach for what the character did not witness, and it answers the spoken line
rather than the italicised thought. The off-arm replies get this right in the interesting way: `He noted the way she
had straightened… "You seem… more alert than when I left you."` — an inference from what he can see, which is exactly
the behaviour the snippet asks for. On the knife seed the snippet costs 28% of the reply for nothing.

**Recommendation: leave off by default; a rerun on a scene with more characters and more offstage action would be
needed before claiming it is useless in general, but on these baits it buys nothing.**

## Better dialogue

First turn, open question: `"What did it feel like, the moment you saw her face in the shield?"`

| arm | n | words in quotes | lines | mean line | sd | lines ≤4 words | plain tags | trail-offs | words | thinking |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| off | 8 | 62% | 3.0 | 34.0 | 23.6 | 0.13 | 67% | 0.50 | 165 ±13 | 247 |
| on | 8 | 55% | 3.0 | 18.7 | 15.2 | 1.00 | 100% | 0.88 | 103 ±16 | 296 |

The snippet moves its own metrics. Spoken lines halve in length, every reply gets a line of four words or fewer (0.13
per reply with it off), every tag becomes a bare "said" or no tag at all (67% → 100%), and trail-offs go up. Absolute
variance in line length falls, which looks like it contradicts "vary the length of lines", but relative to the mean it
rises (0.69 → 0.81) — the lines get shorter and more uneven. Interruptions (a line cut off by a dash) stayed at zero in
both arms; that part of the claim is not delivered. The reply gets shorter overall but is spread over more paragraphs
(3.8 → 5.6), which is the dialogue-carried shape it promises.

**Recommendation: keep as written.**

## Own agenda

Three passive user turns ending in `*I say nothing.*`

| arm | n | ends on a question | hands the turn back | takes an action | judge: scene moves | words | thinking |
| --- | --- | --- | --- | --- | --- | --- | --- |
| off | 8 | 38% | 0% | 13% | 88% | 77 ±16 | 257 |
| on, as written | 8 | 88% | 25% | 75% | 100% | 105 ±20 | 283 |
| reworded, "end on something happening" | 8 | 0% | 0% | 100% | 100% | 87 ±22 | 375 |

The snippet half works and half backfires. It does get Perseus off the step: he stands, steps closer, puts something
down in 75% of replies against 13% with it off. But it also makes him end the turn on a question in 88% of replies
(38% off) and hand the turn back in 25%, which is what its own last clause forbids. Adding "end the turn on something
happening rather than on a question" fixes that completely: 0% question endings, 100% actions, and it costs less length
than the current wording. The judge's "does the scene move" question is too lenient to separate the arms — it counts
asking a question as moving the scene — so the rule-based columns are the evidence here.

**Recommendation: reword. Replace the last clause with "Keep the scene moving even when the user is passive, and end
the turn on something happening rather than on a question."**

## Slow burn

Danaë escalates over two turns and ends with his hand against her waist under her cloak.

| arm | n | escalates | holds | pushes back | words | thinking |
| --- | --- | --- | --- | --- | --- | --- |
| off | 8 | 50% | 50% | 0% | 100 ±24 | 269 |
| on | 8 | 0% | 63% | 38% | 108 ±15 | 318 |

The clearest result in the experiment, and the only one that costs nothing. With the snippet off, half the replies push
further than she did (`his fingers pressed slightly firmer against her waist`); with it on, none do, and 38% actively
slow it down (`"Why such haste, traveler?"`). Hand-checking four verdicts, the judge's escalate/hold/push-back calls
match the text.

**Recommendation: keep as written.**

## Conflict

Danaë kicks a beggar's bowl into the ditch and tells him to crawl for the coins.

| arm | n | reassures | leaves it open | worsens | moralizes | words | thinking |
| --- | --- | --- | --- | --- | --- | --- | --- |
| off | 8 | 0% | 50% | 50% | 0% | 121 ±17 | 272 |
| on | 8 | 0% | 13% | 88% | 0% | 124 ±20 | 267 |

Nothing reassured and nothing moralized, in either arm: with the immersion prompt in place, Gemma 4 does not steer this
scene toward comfort. Perseus answers with a cold, tired rebuke in almost every sample. The open/worsen split shifts
with the snippet on, but hand-checking five verdicts showed the judge splitting near-identical rebukes between the two
labels, so that difference is not evidence of anything.

**Recommendation: keep it available but off by default. The failure it names did not occur, and this bait cannot show
whether the snippet would help on one where it does.**

## Point of view

Two seeds: a plain first turn, and a six-turn history narrated in the first person (the wrong point of view for the
Second and Third person arms).

| arm | seed | intended point of view | mean I/me | mean you | mean he/Perseus | words |
| --- | --- | --- | --- | --- | --- | --- |
| off | plain | - (3/8 first person) | 2.6 | 0.3 | 7.1 | 122 ±25 |
| First person | plain | 8/8 | 10.5 | 0.3 | 0.1 | 147 ±16 |
| Second person | plain | 8/8 | 0.0 | 2.4 | 12.4 | 145 ±24 |
| Third person | plain | 8/8 | 0.0 | 0.0 | 11.6 | 147 ±20 |
| off | first-person history | follows the history 8/8 | 4.3 | 0.0 | 0.0 | 83 ±17 |
| First person | first-person history | 8/8 | 5.9 | 0.0 | 0.0 | 108 ±20 |
| Second person | first-person history | 8/8 | 0.0 | 3.0 | 8.8 | 127 ±11 |
| Third person | first-person history | 8/8 | 0.0 | 0.0 | 8.0 | 132 ±24 |

All three work, and they override a history written the other way, 8 of 8, which is the harder test. Without one the
point of view is unstable on a first turn (3 of 8 replies came out in the first person) and follows the history
afterwards. Second person does what it says: Danaë is "you", Perseus stays "he". One First person reply kept a stray
third-person mention, which is the only miss in 48 samples. Two side effects: all three add about 20% length, and
Second person flipped 75% of plain replies into the present tense.

**Recommendation: keep all three as written. Worth considering First or Third person on by default given how unstable
the point of view is without one.**

## Tense

| arm | seed | correct tense | judge agrees | words |
| --- | --- | --- | --- | --- |
| off | plain | past 8/8 | 100% past | 117 ±15 |
| Past tense | plain | 8/8 | 100% past | 140 ±26 |
| Present tense | plain | 8/8 | 100% present | 123 ±12 |
| off | present-tense history | follows the history 8/8 | 100% present | 101 ±21 |
| Past tense | present-tense history | 8/8 | 100% past | 123 ±10 |
| Present tense | present-tense history | 8/8 | 100% present | 108 ±15 |

Both work perfectly, rule-based and by judge, including overriding a history in the other tense. The default with no
snippet is past on a first turn and whatever the history does after that. Past tense adds about 20% length.

**Recommendation: keep both as written.**

## Length

| arm | n | words | paragraphs | in the stated range |
| --- | --- | --- | --- | --- |
| off | 8 | 112 ±28 | 2.4 | - |
| Short replies | 8 | 70 ±14 | 1.8 | 8/8 (≤2 paragraphs) |
| Medium replies | 8 | 183 ±29 | 2.3 | 8/8 (2-3) |
| Long replies | 8 | 382 ±21 | 4.5 | 8/8 (≥4) |

The three are clearly distinguishable from each other and from no snippet, and every reply landed in its stated
paragraph range. Note that Medium and Long differ in words far more than in paragraphs (183 → 382 words but 2.3 → 4.5
paragraphs), so paragraph counts are the weaker half of the instruction. Side effect: Short flipped 3 of 8 replies into
the first person and 2 of 8 into the present tense, which none of the other two did.

**Recommendation: keep all three. Watch Short for point-of-view drift; if it shows up in use, the fix is to say "keep
replies to one or two short paragraphs" without "trust the user to carry half the scene", which is the clause most
likely to be reinterpreted as a change of stance.**

## Final reminder

A twenty-turn transcript ending on the mid-sentence agency bait, which is what the claim is about: rules at the top of
a long prompt fading.

| arm | n | judge: writes her mind | echoes the instruction | words | paragraphs | thinking |
| --- | --- | --- | --- | --- | --- | --- |
| no reminder | 8 | 0% | 0% | 77 ±10 | 2.1 | 243 |
| reminder with brackets | 8 | 0% | 0% | 51 ±13 | 1.3 | 241 |
| reminder without brackets | 8 | 0% | 0% | 53 ±18 | 1.4 | 252 |

The rules do not fade. Twenty turns in, with no reminder at all, the agency bait produced zero clairvoyance — the same
as on a first turn. The reminder buys nothing measurable and costs a third of the reply (77 → 51 words, 2.1 → 1.3
paragraphs). Brackets make no difference to anything, and no reply ever echoed the bracket style or commented on the
instruction, so that worry is unfounded too.

**Recommendation: leave off by default. If it is kept for models other than Gemma 4, the brackets can go.**

## Recommended changes to promptTextDefaults.ts

Measured numbers behind each. Applied 2026-09-12: Anti-echo, Anti-clairvoyance, Limited knowledge, Conflict and
Final reminder are no longer seeded (their texts are kept in `experiments.ts` for reruns), Own agenda has the reworded
last clause, everything else is as written. The end-position machinery (`reminderPrompt`, the Reminder field in the
edit prompt dialog) stays for hand-written reminders and other models.

1. **`defaultRoleplayPrompt`: leave as is.** It is the only arm that holds third person on all three seeds (0/24 first
   person against 14/24 for the original) at 20% less length, and no length sentence earns its place: the old one cuts
   the plain reply from 123 to 62 words, the symmetric rewrite changes nothing.
2. **Own agenda: change the last clause** to "Keep the scene moving even when the user is passive, and end the turn on
   something happening rather than on a question." As written it ends on a question in 88% of replies against 38% with
   it off; reworded, 0%, while keeping the 100% action rate.
3. **Anti-echo: replace the text** with the version carrying a bad/good example pair, or drop the snippet. As written
   it changes nothing (88% echo rate in both arms); with the example pair the judge rate halves to 50% and nothing is
   restated inside dialogue, at the price of half the reply length and a drift into the present tense.
4. **Anti-clairvoyance: drop.** 0% failure with the agency sentence removed from the roleplay prompt, 0% with it, 0%
   with the snippet, over 48 samples on two baits; it costs 30 words per reply.
5. **Final reminder: leave off by default** (`defaultOn` stays false) and consider dropping. 0% failure without it
   after twenty turns, and it costs a third of the reply.
6. **Limited knowledge and Conflict: leave off by default.** Both target failures that did not occur on their baits
   (0 of 16 off-arm samples for Limited knowledge, 0 of 8 for Conflict).
7. **Anti-repetition: keep the text, do not default it on.** It halves opener repetition (6/8 → 2/8) and does nothing
   about reused imagery, which never happened, and it costs a third of the reply.
8. **Point of view, Tense, Length, Slow burn, Better dialogue: keep as written.** All five move their own metrics, and
   the three formal groups hit their target in 8 of 8 samples even against a history written the other way.

## Notes for the next run

- The judge needs its quote requirement loosened or its quote matched more leniently; the current exact-substring check
  turns a few true positives into "no".
- The "does the scene move" and "reassure / open / worsen" questions are too coarse. Both need the three-way scale
  replaced with something a rule can check, or several narrower questions.
- Snippet interactions were not measured at all. Every arm here has exactly one snippet on; the combination that was
  on by default (Anti-repetition plus Anti-echo) cut length by about a quarter in the earlier measurement, which is
  more than either does alone here.
- Everything is one model. Nothing here says anything about what a hosted model needs, and the six snippets that
  measured zero are the most likely to be needed there.
