# Character creator: getting different characters per click

Model `gemma-4-31b` on llama.cpp at `localhost:9931`, `temperature 1.0` unless noted, 2026-09-18. Three batches of five
per variant, judged on the names and the first sentence of each prompt.

## Problem

The same request every click gets much the same characters. Unseeded:

- Batch 1: Sila the Archivist, Jax 'Gearhead' Vane, Lady Elara Vance (disgraced Victorian occultist), Kaelen the Wild,
  Unit 734 (Seven)
- Batch 2: Sylas Vane (disgraced Victorian occultist), Captain Kaelen Voss, Elara Moonwhisper, Grogmar Bone-Chewer,
  Unit 734 (Echo)
- Batch 3: Sylas Vane (disgraced Victorian occultist), Kaelen Thaw, Unit 7-Beta, Liora Sunstride, Malakor the Subtle

Vane, Kaelen, Elara and Unit 734 appear in every batch, and the occultist is nearly word for word the same. The
unseeded distribution is also wrong for character cards: all fantasy and cyberpunk, never a roommate or a coworker.

## What does not work

- **A long random string in the prompt**, whether the model is asked to be inspired by it (tried earlier) or it is
  just appended after the request to push the token probabilities off track (400 random characters, three batches):
  Silas Thorne or Vane, Kaelen Voss and Elara Moonwhisper in every batch, the same as with no noise at all. The model
  attends to the instructions and treats the noise as noise.
- **Sampler settings.** XTC (`xtc_probability 0.5, xtc_threshold 0.1`) and `temperature 1.5` with `min_p 0.1` both still
  gave Silas Vane or Silas Thorne, Kaelen and a Unit 7 android in every batch. The attractors are not the single top
  token, they own most of the probability mass, so knocking off the top choice or flattening the distribution lands on
  the same concept in other words.
- **Ruling out the earlier names alone** moves the names but not the concepts: the same five slots came back every
  batch (Victorian occultist, cyberpunk fighter, android in a wasteland, forest sprite, loud leader), and Thorne came
  back as a surname despite being ruled out.
- **Many seeds per character** (setting, role, temperament, want, name origin) gave 15 distinct characters, but they
  read as the sum of their parts: a Norwegian-named teacher in a Mughal palace, and with the wish "a vampire in modern
  Copenhagen" the seeded setting was stuffed in as backstory. Name origins from a world list also gave names far off
  what card authors use (Zuwena, Luningning).

## What works

One starting point per character, drawn in code (`drawCharacterSeeds` in `src/prompt/characterCreator.ts`, lists in
`src/prompt/promptTexts.ts`): a genre weighted toward the present day, a relationship to the user, and a required first
letter of the name. Plus the names from the earlier batches of the sitting, ruled out in the request.

Result: 15 different names and concepts, present-day cards among them (a psychiatric ward patient, an office assistant,
the neighbor, a regular customer, a coworker embezzling from the firm), genre and relationship followed, `{{char}}` used
throughout.

- The first letter is what fixes the names. With genre and relationship alone, Elara Vance, Julian Thorne, Kaelen Voss
  and Silas Thorne all came back.
- With a picture only the relationship and the initial are seeded, since a picture fixes where the character is and a
  relationship is the one thing it cannot contradict.
- The request says the wish wins over a clashing starting point.
- In one batch the model wrote two `scenario` values without quotes, so only three of five parsed. Unrelated to the
  seeds, the same model glitch also hit an earlier run.
