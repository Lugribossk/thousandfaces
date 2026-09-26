# Conversation recap findings

Measured 2026-09-26 against llama.cpp with `gemma-4-31b` (one slot) through `/v1/chat/completions`. Script:
`target/recap-experiment/recap.ts`, not kept. The idea: a button the user presses when a conversation is over, which asks
the model for a short account of it and saves that as a memory on the active leaf, so later conversations know what
happened. Periodic extraction (every N messages, as CKit does) was tried earlier and dropped: it forced the model to
come up with something each time, gave duplicates and snapshots of the moment, and it was unclear why something had
not been saved yet.

## Setup

Two transcripts of Perseus and Danaë, scripted user turns and Gemma playing Perseus with the default roleplay prompt,
thinking off:
- **Eventful**, 12 user turns: she reveals she is a weaver from Seriphos whose brother Polydectes' men killed, bandits
  attack and cut her arm, he stitches it, she learns who he is, she promises to weave him a cloak, they part at the gate
  of Argos. Noise planted to be left out: rain, a lantern, figs, a fire, who sat where.
- **Uneventful**, 6 user turns: small talk about the weather, the road and figs, then they part.

Recap request like the summarizer's (system prompt plus the immersion prompt, one user message with the transcript as
`Name: text` lines), temperature 0.3, thinking off, 4 samples each. Then a new conversation in the agora of Argos with
the recap as the only memory and a neutral opening ("Perseus! It's you."), 4 samples per transcript at temperature 1.

## Results

- **Eventful recaps kept the events and dropped the noise.** All four had the ambush, the stitched arm, the cloak
  promise and the parting at Argos; three of four said he revealed he slew the Gorgon; two named the brother, the
  other two folded it into "their shared connection to the cruelty of King Polydectes". None mentioned the lantern,
  figs or fire; all opened with "met during a storm", which is setting rather than noise.
- **About 100 words and 2 seconds** each, so the button needs no progress UI beyond a spinner.
- **The uneventful recap did not invent anything.** About 80 words of what was actually said (directions, his
  weariness, his warning about Argos). It did not follow "when little happened, say so in a sentence"; it stays short
  but not one sentence.
- **Temperature 0.3 makes the recap near deterministic**: two of four eventful samples were word for word the same. An
  "again" button needs a higher temperature to give a different take.
- **Follow-ups used the recap naturally.** Every eventful follow-up greeted her by name and referred to the stitched
  arm, the silver he gave her or the rain, without being asked. The uneventful ones remembered her face and his warning
  and invented no shared history.

## Recap prompt used

> You write down what a character will remember of a roleplay conversation that is over, for later conversations
> between the same two characters. Those start somewhere new, so leave out what only mattered in the moment, such as
> the weather, who sat where, what they ate or held, and what was said line by line. Keep what still matters afterwards:
> what happened, how it ended, what changed between them, what each learned about the other, and promises or
> unfinished business. When little happened, say so in a sentence and do not add anything. Write plain prose in the
> third person and past tense, naming both characters, without headings, lists or commentary. Keep the story's own tone
> and content; do not soften or judge it. At most about 100 words. Reply with only the account.

Not measured: thinking on, conversations longer than one request (the summarizer's chunking would apply), and other
languages.
