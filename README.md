# Thousand Faces

A desktop app for roleplaying and storytelling with characters played by an AI language model. Works with a local model through llama.cpp, KoboldCpp or hosted models. Easy to get started with and use, including instructions for setting up a local model with llama.cpp on first run.

<table>
  <tr>
    <td><a href="assets/screenshots/characters.jpg"><img src="assets/screenshots/characters.jpg" alt="Characters in the Sepia theme"></a></td>
    <td><a href="assets/screenshots/conversation.jpg"><img src="assets/screenshots/conversation.jpg" alt="A conversation in the Umber theme"></a></td>
  </tr>
  <tr>
    <td><a href="assets/screenshots/conversations.jpg"><img src="assets/screenshots/conversations.jpg" alt="All conversations in the Sepia theme"></a></td>
    <td><a href="assets/screenshots/llamacpp-setup.jpg"><img src="assets/screenshots/llamacpp-setup.jpg" alt="Setting up llama.cpp on first run, in the Umber theme"></a></td>
  </tr>
</table>


## Features

- Simple to install. [Download](https://github.com/Lugribossk/thousandfaces/releases), unzip and run. No Python, Git or Node.js needed.
- Portable. All data is saved in `data` inside the application's folder.
- Straightforward interface. Works out of the box rather than being infinitely customizable.
- Branching conversations. Swipe, edit, regenerate or rewrite with directions.
- Tavern character cards. Import, create by hand or suggested by the AI.
- Local models. Llama.cpp, KoboldCpp or any other OpenAI-compatible server.
- Hosted models. Anthropic, OpenAI, DeepSeek, Google Gemini, xAI, Moonshot AI, Mistral, OpenRouter or OpenCode Go.
- Lorebooks, personas and memories.
- Additional character or scene images the model can show in its replies.
- Read messages out loud. Text-to-speech with audio cloning via audio.cpp and OmniVoice.
- Context size tracking. Usage indicator and option to summarize conversations.
- Multiple languages. Switch language for the UI and conversations.
- Multiple color themes. Additional themes can be created and imported.


## Installation

[Download](https://github.com/Lugribossk/thousandfaces/releases) the zip, unzip it and run `thousandfaces.exe`.

The app is not code signed, so Windows SmartScreen may warn about an unrecognized app on the first start. Choose "More info" and then "Run anyway".

On macOS and Linux the app can be run from the source code, see [Development](#development).


## Updating

1. Close the app.
2. Unzip the new version into a new folder.
3. Move the `data` folder from the old version's folder into the new one.

Move the whole `data` folder, not just the database file in it. It also holds the key that unlocks your saved API keys.


## FAQ

#### Why not SillyTavern?
SillyTavern is great for customizability and tweaking, but the interface is confusing and not beginner-friendly. 

#### Is this vibe-coded slop?
The proof of the pudding is in the eating, not in whether the chef was Claude.

#### Will there be scripting, plugins or extensions?
No. Clone the project and ask a coding agent to modify it to do what you want.


## Contributing

Issues with feedback are very welcome. Especially regarding prompts and settings for different models.
Please open an issue before creating a large pull request.


## Development

1. Clone the repo.
2. Install Node.js v24.
3. `npm install`
4. `npx playwright-cli install --skills`
5. `npm run dev`

See [CLAUDE.md](.claude/CLAUDE.md) for details.
