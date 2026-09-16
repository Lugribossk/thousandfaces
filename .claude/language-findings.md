# Non-English conversations

Measured 2026-09-15 against Gemma 4 31B on llama.cpp with the app's real prompts (default roleplay prompt, three
snippets, immersion prompt, a lighthouse keeper card) and two user turns in Danish, German and Japanese. One sample
per cell at temperature 1, so treat differences between single cells as noise.

## Conversation replies

| Card language | Instruction        | Danish | German | Japanese |
|---------------|--------------------|--------|--------|----------|
| English       | none               | ok     | ok     | English  |
| English       | "Write in X."      | ok     | ok     | ok       |
| X             | none               | ok     | ok     | ok       |
| X             | "Write in X."      | ok     | ok     | ok       |

- The language held over both turns in every case that started right; no drift back to English within two turns.
- Danish and German follow the user's language even with an English card and no instruction. Japanese does not: the
  English card won and the reply was English, the user's Japanese notwithstanding. A single "Write in Japanese." line
  fixed it, as did a Japanese card.
- Quality: German and Japanese read natively. Danish is fluent with occasional token slips ("entømmerhugger",
  "entøjs") that German did not show.
- English section headers ("Scenario:", "Example dialogue:"), English snippets and the English immersion prompt did
  not pull any reply toward English.

## Utility prompts

- Summary of a Danish transcript: Danish without any instruction, the transcript alone decides.
- Conversation title of the same transcript: English ("Shelter From The Storm") without an instruction, Danish with
  "Use the language of the conversation." Short outputs follow the prompt language, not the content.
- Character creator with a Danish wish: every field in English without an instruction. With "Write all fields in
  Danish." the fields are Danish but the name stayed English ("Elias Thorne").

## Conclusion

The app's prompts can stay English. What is needed is one explicit language line, added to the roleplay prompt and to
the title and creator prompts. The summary prompt gets by without one but costs nothing to include. This is what
`setting.language` and `conversation.language` do, through `writeInLanguage` and friends in `promptTexts.ts`.
Test script: a plain fetch against `/v1/chat/completions` importing the texts from `src/prompt` with `file:///` URLs.
