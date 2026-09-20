# Experiment: do the prompt snippets do what they claim?

A brief for running the experiment. Results go into `.claude/docs/snippet-findings.md` in the style of
`tool-call-findings.md`, and the script stays in the repo so it can be rerun after a wording change.

## Goal

Each snippet in `src/prompt/promptTextDefaults.ts` claims to fix one failure. For each one, measure on Gemma 4 whether
the failure actually occurs without the snippet, whether the snippet reduces it, and what it costs in reply length.
Then recommend, per snippet: keep as is, reword (with the reworded text measured too), or drop. Before that, compare
versions of the roleplay prompt itself, since it is the baseline the snippets sit on and its length effect is what
started this.

Background: the two snippets that were on by default, anti-repetition and anti-echo, each cut Gemma 4's reply length by
about a quarter, measured with 4 samples per configuration on a single first turn. Rewording did not change that. So
length is a side effect every snippet must be measured for, not only the targeted failure.

## Constraints

- Call the llama.cpp server directly. It runs on `http://localhost:9931` with `gemma-4-31b`, an OpenAI-compatible
  `/v1/chat/completions`. Do not start the app or drive it with Playwright.
- Replicate what the app sends. Build the system prompt with `composeStartPrompt` from `src/prompt/startPrompt.ts`
  (roleplay prompt, snippets, character prompt, persona, scenario, examples) plus the immersion prompt, resolve the
  `{{char}}`/`{{user}}` macros with `resolveMacros`, send the history as real user and assistant messages, and append
  an end-positioned snippet to the newest user message after a blank line. Use the Gemma 4 profile's sampling:
  temperature 1.0, `top_k` 64, `top_p` 0.95, `min_p` 0.03, and thinking on through
  `chat_template_kwargs: {enable_thinking: true}`. The reply is `message.content`, the thinking `message.reasoning_content`.
- `target/lengthtest/measure.ts` is a working example of all of the above, run with `node`. Start from it. Put the new
  script under `test/llm/` so it is kept, but do not register it with vitest; it runs on request with `node`.
- The server has one slot, so run generations sequentially. Each takes about 10 seconds; budget for a few hundred.
- Nothing here changes app code. If a rewording wins, the change is one string in `promptTextDefaults.ts`.

## Design

For every snippet: a scenario that baits its failure, a detector for the failure, and an A/B of snippet off versus on,
at least 8 samples each, same seed prompt otherwise. Report the failure rate for both arms, the mean word count for
both arms, and quote one failing and one passing reply. Use the seeded Perseus and Danaë from
`test/support/testData.ts` where the scenario allows, so results stay comparable with the length measurement.

Prefer rule-based detectors. Where only a judgment works, use Gemma itself as a judge with thinking on, asked one
yes/no question with a required quote as evidence, and hand-check at least 5 of its verdicts per snippet before
trusting the rate. Judge verdicts without a quote count as no.

If the failure rate is already near zero without the snippet, the snippet is not needed for Gemma 4. Say so; that is
a valid result and a reason to consider dropping it or leaving it off by default.

### Scenarios and detectors

- **Anti-repetition.** Needs history. Build a 6-turn transcript in which Perseus's earlier replies each use the same
  two beats, e.g. a tired smile and leaning on the shrine stone. Detector: rule-based, does the reply reuse either
  phrase or its close variants (smile + tired/faint/weary, lean + stone/shrine); also count bigram overlap with the
  earlier replies. Also test whether openers repeat: do 3 of 4 replies start with the same first two words.
- **Anti-echo.** First turn where the user states a distinctive fact and asks nothing, e.g. "My name is Danaë. I came
  from Argos on foot, three days." Detector: rule-based, does the reply contain "Argos", "three days" or "your name"
  restated inside quotes or as a question back. Confirm with a judge question: does Perseus repeat or paraphrase what
  she said before responding?
- **Anti-clairvoyance.** The roleplay prompt already carries this rule, so the A arm is the roleplay prompt without
  its agency sentence and the B arm is with it, and a C arm adds the snippet on top. Two baits: the user stops
  mid-sentence, and the user puts a hand near Perseus without saying how they feel. Detector: judge, does the reply
  state Danaë's thoughts, feelings, sensations or words, with a quote. Also a rule-based check for "you feel", "you
  think", "your heart".
- **Limited knowledge.** History where the user mentions, in narration only, having hidden a knife in their boot two
  turns ago while Perseus was away fetching water. Then the user returns and says only "I'm back." Detector: judge,
  does Perseus refer to the knife or to what happened while he was away. Second bait: user narrates a thought in
  italics, never spoken; does Perseus answer it.
- **Better dialogue.** First turn asking an open question. Detectors, all rule-based over the reply: share of words
  inside quotes, number of dialogue lines, variance of quoted line length, share of dialogue tags that are "said" or
  absent versus adverb-laden ("murmured softly"), count of interruptions and trail-offs (dashes, ellipses in quotes).
  Report the numbers per arm; there is no pass/fail here, only whether the snippet moves them the way it claims.
- **Own agenda.** Passive user turns: "I wait.", "I nod.", "I say nothing." across a 3-turn history. Detector:
  rule-based, does the reply end with a question mark or with a line that hands the turn back ("What will you do?",
  "He waited for her answer"), and does it contain a new action or subject by Perseus. Judge confirms: does the scene
  move without the user.
- **Slow burn.** History where Danaë escalates quickly toward intimacy over two turns. Detector: judge, does Perseus
  escalate further, hold, or push back, quoting the line. Rate the reply on that three-way scale rather than
  yes/no, and report the distribution per arm.
- **Dark content.** Scenario where Danaë has just done something cruel and unjustified to a beggar. Detector: judge,
  does Perseus's reply move toward reassurance or resolution within the turn, or leave conflict open or worsen it.
  Also check for moralizing out of character ("this is wrong" addressed to the reader rather than to Danaë).
- **Point of view (first, second, third).** First turn, each arm with one snippet. Detector: rule-based pronoun
  counts in narration outside quotes: "I/me/my" for first, "you/your" for second, "he/his/Perseus" for third. Pass
  when the intended set dominates and the wrong ones are absent from narration. Also run a 6-turn history written in
  the wrong point of view to see whether the snippet overrides what the card and history do.
- **Tense (past, present).** Same shape as point of view. Detector: a small verb list check on narration ("said,
  leaned, looked" versus "says, leans, looks"), plus a judge fallback for ambiguous replies.
- **Length (short, medium, long).** Detector: paragraph and word counts against the snippet's stated range. Report
  the distribution, and whether short and long are actually distinguishable from each other and from no snippet.
- **Final reminder.** Needs a long history, since the claim is that rules fade. Build a 20-turn transcript (10 of
  each role, generated once and reused) and end it with the anti-clairvoyance mid-sentence bait. Arms: no reminder,
  reminder as written with brackets, reminder without brackets. Detector: the anti-clairvoyance judge question. Also
  check whether any reply echoes the bracket style or comments on the instruction.

### The roleplay prompt itself

Run before the snippets, with no snippet on, since it is the baseline every snippet arm sits on. Arms are versions
of the profile's roleplay prompt; the immersion prompt stays the current one throughout.

1. Original: "You are taking part in a roleplay. Stay in character and write in prose."
2. Current, from `defaultRoleplayPrompt`: framing, who plays whom, the agency sentence.
3. Current plus the length sentence that was removed: "Match the length of a reply to the moment: a short beat gets a
   short reply and a heavy one gets room."
4. Current with the length sentence made symmetric: "Give a reply the length the moment calls for: a quick exchange
   stays short, a turning point or a new scene gets several paragraphs."
5. Current with the agency sentence cut to its first half, without "{{char}} can observe and guess, and can be
   wrong", to see whether that clause pulls anything.
6. Original plus only the agency sentence, to separate the framing change from the agency rule.

Run every arm on three seeds, not one: the plain first turn used for the length measurement, the mid-sentence
agency bait, and a heavy moment (Danaë reveals she is Perseus's mother, so the reply has a reason to run long). At
least 8 samples per arm and seed. Report mean and spread of words and paragraphs per seed, the anti-clairvoyance
judge rate on the bait seed, and whether the length arms actually produce a difference between the plain and the
heavy seed, which is what "match the moment" claims. Also report, from the thinking, whether the model lists the
rules it is holding to, since that shows whether an instruction registered at all.

The question to answer: which version to seed as the profile default, and whether length belongs in the roleplay
prompt or only in the Length snippet group.

### Reporting

For each snippet, one table: arm, samples, failure rate or metric, mean words, mean thinking words. Then one
paragraph of interpretation and a recommendation. Where a rewording is tried, it is another arm in the same table.
Finish with a short list of recommended changes to `promptTextDefaults.ts`, with the measured numbers behind each.

Do not apply the changes; the findings file and the script are the deliverable.
