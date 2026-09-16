# Thousand Faces

A desktop app for roleplaying and storytelling with characters played by an AI language model. Works with a local model through llama.cpp, KoboldCpp or hosted models. Easy to get started with, including instructions for setting up a local model with llama.cpp on first run.

![Characters in the Sepia theme](docs/screenshots/characters.jpg)

![A conversation in the Umber theme](docs/screenshots/conversation.jpg)

<details>
<summary>More screenshots</summary>

![All conversations in the Sepia theme](docs/screenshots/conversations.jpg)

![Setting up llama.cpp on first run, in the Umber theme](docs/screenshots/llamacpp-setup.jpg)

</details>


## Features

- Simple to install. [Download](https://github.com/Lugribossk/thousandfaces/releases), unzip and run. No Python, Git or Node.js needed.
- Portable. All data is saved in `data` inside the application's folder.
- Straightforward interface. Works out of the box rather than infinite customizability.
- Branching conversations. Swipe, edit, regenerate or rewrite with directions.
- Tavern character cards. Import, create by hand or suggested by the AI.
- Local models. Llama.cpp, KoboldCpp or any other OpenAI-compatible server.
- Hosted models. Anthropic, OpenAI, DeepSeek, Google Gemini, xAI, Mistral, OpenRouter or OpenCode Go.
- Lorebooks, personas and memories.
- Additional character or scene images the model can show in its replies.
- Context usage indicator.
- Customizable color themes.


## FAQ

#### Why not SillyTavern?
SillyTavern is great for customizability and tweaking, but the interface is confusing and not beginner-friendly. 

#### Is this vibe-coded slop?
The proof of the pudding is in the eating, not in whether the chef was Claude.

#### Will there be plugins or extensions?
No. Clone the project and ask a coding agent to modify it to do what you want.


## Development

1. Clone the repo
2. Install Node.js v24.
3. `npm install`
4. `playwright-cli install --skills`
5. `npm run dev`

See [CLAUDE.md](.claude/CLAUDE.md) for more details.
