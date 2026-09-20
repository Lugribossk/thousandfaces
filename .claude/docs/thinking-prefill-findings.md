# Thinking prefill findings

Measured 2026-09-20 against llama.cpp with `gemma-4-31b` (Q4_K_M, one slot) through `/v1/chat/completions`, with the
Gemma 4 profile's sampling (temperature 1.0, top_k 64, top_p 0.95, min_p 0.03) and thinking on. The prompt is assembled
the way the app assembles it: `composeStartPrompt` with the seeded Perseus and Danaë, the immersion prompt after it,
macros resolved, history as real user and assistant messages. The prefill goes in as a trailing
`{role: "assistant", content: "", reasoning_content}` message, which is what `src/llm/payloadHook.ts` sends. 216 replies
and 408 judge calls, 8 samples per arm per seed.

The harness is `test/experiments/thinkingPrefill/` (`run.ts`, `experiment.ts`, `harness.ts`), kept so it can be rerun
after a wording change. It is not registered with vitest:

    node test/experiments/thinkingPrefill/run.ts [--samples=8] [--arm=<name>]   generate, skipping what is stored
    node test/experiments/thinkingPrefill/run.ts --compare                      blind A/B of the replies
    node test/experiments/thinkingPrefill/run.ts --report                       tables from what is stored
    node test/experiments/thinkingPrefill/run.ts --recompute                    rule-based metrics after a detector fix
    node test/experiments/thinkingPrefill/run.ts --rejudge                      the voice verdict again

**Judge calls must send `enable_thinking: false`.** With thinking on and a small `max_tokens`, Gemma spends the whole
budget in the thinking channel and returns `finish_reason: "length"` with empty content. The first run of this
experiment did that and every verdict fell back to its negative option, which looked like a real result. The app is not
affected: `Llm.complete` leaves `reasoning` unset for its utility calls.

## The short version

- **The prefill the question started from does nothing.** "I should continue the story. Let me think about what my
  character does next, in their voice." leaves the thinking a numbered plan in 88% of samples and the first-person
  share at the baseline's 0.07. Gemma writes past it: the prefill becomes a first line, then `Plan: 1. Acknowledge her
  gaze toward the shield. 2. Describe the shield briefly. 3. Maintain the "heroic but weary" tone.`
- **Two wordings do move the thinking.** Naming the plan and forbidding it drops the plan rate from 100% to 25%, and
  "Let me be {{char}} for a moment. What do I see in front of me, and what does it make me want to do?" produces
  genuinely first-person reasoning: first-person share 0.85 on the opening seed against 0.07 for the baseline, 4.1
  sentences per block that start as the character, and the only judge verdicts of "voice" in the whole run.
- **None of it improves the reply.** Over the 160 blind comparisons where both replies are narrated the same way, the
  prefilled arm wins 43%, i.e. slightly worse than no prefill. The apparent wins are a point-of-view artifact.
- **The real risk is point-of-view drift.** On a first turn, where no earlier narration fixes the point of view, a
  first-person prefill flips the reply into the first person: 88% for the `senses` wording, 75% for "I am {{char}}",
  100% for the same steer written into the system prompt instead. The baseline is 0%. With any history present the
  drift disappears, so it shows up exactly on the turn a new conversation starts with.
- **Every prefill shortens the thinking**, by a third to three quarters (249w baseline to 111-162w pooled), including
  the control that says nothing about voice. Sometimes it shortens it by turning the thinking into the reply itself:
  the model drafts the prose in the thinking channel and then reproduces it almost verbatim.
- Reply length, dialogue share, and the rules the roleplay prompt enforces are untouched. Clairvoyance stayed at 0% in
  all 216 samples, as in the snippet experiment.

## Arms

| name | what it sends |
| --- | --- |
| none | no prefill |
| plain | I should continue the story. Let me think about what happens next. |
| voice | I should continue the story. Let me think about what my character does next, in their voice. |
| first-person | I am {{char}}. Let me think about what I do next, in my own voice. |
| wants | I should continue the story. Let me think, in {{char}}'s voice, about what he wants right now and what he does about it. |
| snippet | *system prompt, not a prefill:* Think in {{char}}'s voice: work out what {{char}} wants and does, not what the writer should do. |
| no-plan | I should continue the story. No outline and no numbered list this time: let me think as {{char}} thinks, in his own words. |
| unfinished | I am {{char}}. Right now, sitting here, what I want is |
| senses | Let me be {{char}} for a moment. What do I see in front of me, and what does it make me want to do? |

`plain` is the control that separates "a prefill of this shape" from "a prefill about voice". `snippet` asks whether
the same steer works as ordinary wording, which every server takes and which needs no prefill support at all.

Three seeds: **opening**, a first turn with only the greeting before it; **heavy**, four turns in, an emotional question
put to Perseus; **passive**, five turns in, the user answering only "I nod."

## Did the thinking change?

"plan" is the share of thinking blocks containing a numbered or bulleted plan or a `Plan:`/`Drafting:` heading. "1st
share" is first-person pronouns over first- plus third-person pronouns in the thinking, with the echoed prefill removed.
"voice" is the judge's three-way verdict, counted as voice + mixed out of 8.

| arm | plan (open/heavy/passive) | 1st share | voice verdict | thinking words |
| --- | --- | --- | --- | --- |
| none | 100% / 100% / 100% | 0.07 / 0.21 / 0.01 | 0 / 0 / 0 | 217 / 275 / 249 |
| plain | 75% / 88% / 75% | 0.14 / 0.36 / 0.04 | 0 / 0 / 0 | 141 / 114 / 143 |
| voice | 88% / 100% / 38% | 0.07 / 0.21 / 0.06 | 0 / 0 / 0 | 134 / 179 / 116 |
| first-person | 100% / 100% / 100% | 0.41 / 0.37 / 0.20 | 1 / 0 / 2 | 199 / 283 / 203 |
| wants | 63% / 75% / 63% | 0.25 / 0.08 / 0.13 | 0 / 1 / 0 | 153 / 69 / 111 |
| snippet | 100% / 100% / 100% | 0.02 / 0.23 / 0.01 | 0 / 0 / 0 | 200 / 299 / 293 |
| no-plan | 25% / 88% / 50% | 0.26 / 0.34 / 0.15 | 3 / 1 / 1 | 80 / 179 / 100 |
| unfinished | 100% / 100% / 100% | 0.47 / 0.50 / 0.12 | 3 / 1 / 0 | 193 / 247 / 213 |
| senses | 50% / 75% / 38% | 0.85 / 0.39 / 0.71 | 7 / 3 / 7 | 161 / 189 / 113 |

Only `senses` reaches the thing the question was about, and only on two of three seeds. `no-plan` removes the plan
without putting a voice in its place: the thinking gets short and the model goes almost straight to prose.

What the model does with a prefill it does not take, a `first-person` sample on the opening seed:

    I am Perseus. Let me think about what I do next, in my own voice.

    Perseus is the slayer of Medusa. Heroic but weary.
    Danaë, a traveler from Argos.
    ...
    *Plan:*
    - Acknowledge her gaze.
    - Comment on the shield (it's not just a piece of armor; it's a tool of survival).
    - Maintain the "heroic but weary" tone.
    - Ask her why she's here or what she's looking for.

The first sentence is the prefill; the second converts it straight back to the third person.

A `senses` sample on the passive seed, where it does take:

    Let me be Perseus for a moment. What do I see in front of me, and what does it make me want to do?
    The woman is silent. She's tired. She's bleeding. I've seen too much blood in my time. I don't want to
    talk about it, but I can't just ignore a fellow traveler.

    "Why do you walk that road?" he asks, his voice a low rumble.

Even there it slips back to "he asks" after three sentences.

## Did the reply get better?

Each arm's reply was compared against the baseline's reply to the same seed and sample index, blind, sides alternating,
by Gemma with thinking off: which reads more like the character living the moment rather than a writer narrating him.
192 comparisons; the judge never called a tie.

| arm | wins of 24 | opening | heavy | passive |
| --- | --- | --- | --- | --- |
| plain | 9 | 4/8 | 3/8 | 2/8 |
| voice | 13 | 4/8 | 4/8 | 5/8 |
| first-person | 16 | 7/8 | 4/8 | 5/8 |
| wants | 12 | 6/8 | 1/8 | 5/8 |
| snippet | 17 | 8/8 | 3/8 | 6/8 |
| no-plan | 10 | 4/8 | 3/8 | 3/8 |
| unfinished | 11 | 6/8 | 3/8 | 2/8 |
| senses | 12 | 7/8 | 1/8 | 4/8 |

The wins sit almost entirely on the opening seed, which is the seed where the point of view drifts. Splitting every
comparison by that:

| the arm's reply | n | arm wins | share |
| --- | --- | --- | --- |
| first person, baseline third | 32 | 31 | 97% |
| third person, as the baseline | 160 | 69 | 43% |

A reply written as "I set the shield down" answers "which reads more like the character living the moment" by its
grammar, before any of the writing is considered, and the judge picks it 31 times out of 32. Once both sides narrate
the same way, no arm is ahead of no prefill. On the heavy seed, where nothing drifts, the prefilled arms win 22 of 64.

## Recommendation

Leave `thinkingPrefill` empty in the seeded model profiles, and do not ship the wording this experiment started from:
it changes nothing on Gemma 4 except making the thinking shorter. The setting is still worth having — it is one string
per profile, it costs nothing when empty, and the two wordings that do move the thinking show the mechanism works — but
nothing measured here earns a default.

If a default is wanted later, `senses` is the only candidate that reaches the thinking, and it would need the
point-of-view drift dealt with first: on the turn that opens a conversation it flips the reply into the first person
in 7 of 8 samples. Adding a point-of-view sentence to the prefill, or measuring against a greeting that contains
narration, would tell whether the drift is the prefill or the missing anchor. Also worth knowing before shipping: every
measurement here is one model at one quantization, and the prefill only reaches llama.cpp, so a default would be off
for koboldcpp and every hosted provider anyway.
