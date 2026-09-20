# Tool call findings

Measured 2026-09-05 against llama.cpp in router mode with `unsloth/gemma-4-12b-it-GGUF:Q5_K_XL` and
`unsloth/gemma-4-31B-it-GGUF:Q4_K_XL`, using pi-ai `streamSimple` with `Context.tools` and a roleplay system prompt.
Eight scripted turns per configuration, four of them containing a fact worth remembering. About 130 requests in total,
no pi-ai or llama.cpp errors. The harness lived in `target/toolcall-experiment/` and is not kept.

## Native tool calls with Gemma 4

- **Thinking on is what makes it work.** With `reasoning: "medium"` both models called `remember` on 4/4 memorable
  turns with zero false positives, repeatable across runs. With thinking off recall was 1/4 and a repeat of the same
  configuration on the 31b went from 4/4 to 1/4, so single runs without thinking say nothing.
- **Zero false positives in every native configuration**, including with a second unused `roll_dice` tool present.
- Temperature 0.2 versus 1.0 (with the Gemma top_k 64 / top_p 0.95 profile) changed nothing. Sampling is not the lever.
- Stronger, enumerated tool instructions did not beat the plain wording once thinking was on, and pushed the 12b from
  third-person narration into first person. Keep tool descriptions plain.
- The tool call is always after the complete prose or alone, never in the middle of the text. So a tool cannot place
  something inline in the reply; images will have to go at the end of the message.
- Most tool-calling replies come back with the tool call and **empty text** (`stopReason: "toolUse"`). Sending a
  `toolResult` and requesting again always produced the prose. The 12b often answers the tool result with one more
  `remember` call first; a cap of four rounds always finished within two.
- When the first response already has text, a continuation regenerates nearly the same prose. Only continue when the
  text is empty. Continuation prose is also flatter than first-pass prose (loses the narration, keeps the dialogue).
- The 31b splits one utterance into several calls in one response, the 12b emits one per round. Handle N calls per turn.
- Arguments were always valid for the schema, no leaked tool tokens in the prose.

## Fenced block fallback

Asking for a ```remember block in the text instead of a native call, with thinking off, gave 3 hits but also 2 to 3
false positives per run: the block arrives one turn late and then gets repeated because the model copies its own
earlier output. With thinking on it matched the native results. Not worth using while native calls work.


## show_image tool (2026-09-06, gemma-4-31b)

Script: `target/forge-experiment/showImage.ts` (`--no-thinking` to turn thinking off). Perseus with two images, "the polished
shield" and "a wry smile", four user messages, the first asking outright to see the shield.

- With only the tool offered and no mention in the system prompt, the model never called it: 0 of 4 with thinking off, 0 of 4
  with thinking on (and the first thinking reply took 130 s).
- With one sentence in the system prompt listing the keywords and saying when to show one (`imagesPrompt` in
  `src/prompt/characterImages.ts`), thinking off: shield shown for "Show me the shield" and for the road-to-Argos reply that
  leans the shield against a rock, none for the two unrelated questions. Sensible behaviour, no over-use.

So for this model a tool has to be mentioned in the system prompt to be used at all; the tool list by itself does not register.
The remember tool works without a mention because the memories section is already in the prompt, which is a similar cue.
