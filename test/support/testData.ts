import fs from "node:fs";
import path from "node:path";

import {type Insertable, sql} from "kysely";

import {dbNow} from "../../src/data/timestamps.ts";
import {createDatabase, type Database, migrateDatabase} from "../../src/db/Database.ts";
import {openSqlite} from "../../src/db/SqliteHandle.ts";
import type {Message} from "../../src/db/schema.ts";

import {createToneWav} from "./testAudio.ts";
import {createPng} from "./testImages.ts";

/**
 * Fixed ids of seeded rows, so screenshots and end-to-end tests can address them in routes. Everything else is looked up
 * or generated.
 */
export const seedIds = {
    perseus: "00000000-0000-4000-8000-000000000001",
    theseus: "00000000-0000-4000-8000-000000000002",
    ariadne: "00000000-0000-4000-8000-000000000003",
    /** A second persona beside the User one every database starts with, used by the seeded conversations. */
    persona: "00000000-0000-4000-8000-000000000011",
    /** Perseus' lorebook with two entries. */
    lorebook: "00000000-0000-4000-8000-000000000021",
    /** A conversation with Perseus going through every message state, ending in an unfinished reply. */
    conversation: "00000000-0000-4000-8000-000000000101",
    /** A conversation with Perseus where only the greeting exists. */
    emptyConversation: "00000000-0000-4000-8000-000000000102",
    /** An older conversation with Theseus, so the conversations page has a second character to show and search. */
    theseusConversation: "00000000-0000-4000-8000-000000000103"
};

/**
 * Fills a migrated database with data covering the states the UI has to handle, including ones the app cannot produce on
 * demand, like failed and pending replies. Rows are inserted directly on purpose: the seed must never depend on app code.
 * The dummy connection is made active so nothing here needs a real model.
 */
export const testData = (db: Database): void => {
    using tx = db.transaction();

    const {id: perseusImageId} = db.run(
        db.query
            .insertInto("image")
            // Portrait with an orange top half over a dark bottom, so a top-aligned avatar shows as orange.
            .values({
                mimeType: "image/png",
                width: 64,
                height: 128,
                data: createPng(64, 128, {color: (_x, y) => (y < 64 ? [0xb4, 0x53, 0x09] : [0x1e, 0x29, 0x3b])})
            })
            .returning("id")
    );
    // An extra image of Perseus the model can show with the show_image tool, a plain blue square.
    const {id: perseusShieldImageId} = db.run(
        db.query
            .insertInto("image")
            .values({
                mimeType: "image/png",
                width: 96,
                height: 64,
                data: createPng(96, 64, {color: () => [0x2b, 0x5f, 0xa8]})
            })
            .returning("id")
    );
    // The picture of the shrine that came with Perseus' second greeting, a plain purple landscape.
    const {id: shrineImageId} = db.run(
        db.query
            .insertInto("image")
            .values({
                mimeType: "image/png",
                width: 120,
                height: 80,
                data: createPng(120, 80, {color: () => [0x6d, 0x28, 0xd9]})
            })
            .returning("id")
    );
    db.run(
        db.query.insertInto("character").values([
            {
                id: seedIds.perseus,
                name: "Perseus",
                subtitle: "Slayer of Medusa",
                prompt: "{{char}} is the slayer of Medusa, speaking in a heroic but weary tone.",
                scenario: "{{user}} meets {{char}} at a roadside shrine outside Argos.",
                examples: "<START>\n{{user}}: Who are you?\n{{char}}: A man who has looked at death through a mirror.",
                creatorNotes: "Works best with a model that keeps a solemn tone.",
                avatarImageId: perseusImageId,
                // Read aloud in a designed voice.
                voiceMode: "description",
                voiceInstructions: "male, middle-aged, low pitch, british accent"
            },
            // Kysely inserts null for columns a row leaves out in a multi-row insert, so every column is spelled out.
            {
                id: seedIds.theseus,
                name: "Theseus",
                subtitle: "",
                prompt: "You are Theseus.",
                scenario: "",
                examples: "",
                creatorNotes: "",
                avatarImageId: null,
                // Read aloud in a voice cloned from the clip below.
                voiceMode: "sample",
                voiceInstructions: ""
            },
            {
                id: seedIds.ariadne,
                name: "Ariadne of Crete, keeper of the thread and daughter of Minos",
                subtitle: "",
                prompt: "You are Ariadne.",
                scenario: "",
                examples: "",
                creatorNotes: "",
                avatarImageId: null,
                voiceMode: "none",
                voiceInstructions: ""
            }
        ])
    );
    // A stand-in for a clip of Theseus speaking, a two second tone.
    db.run(
        db.query.insertInto("voiceSample").values({
            characterId: seedIds.theseus,
            name: "theseus-hail.mp3",
            data: createToneWav(2),
            transcript: "Hail, traveler. The labyrinth is behind me now.",
            durationSeconds: 2
        })
    );
    // Ariadne has no greeting, so the user speaks first with her.
    db.run(
        db.query.insertInto("greeting").values([
            {
                characterId: seedIds.perseus,
                position: 0,
                content: "Greetings, traveler. Have you come to hear of the Gorgon?",
                imageId: null,
                imageAlt: "",
                imageUrl: null
            },
            {
                characterId: seedIds.perseus,
                position: 1,
                content: "*{{char}} looks up from the shrine.* You are far from home, {{user}}.",
                imageId: shrineImageId,
                imageAlt: "Perseus at the shrine at dusk.",
                imageUrl: "https://example.com/perseus/shrine.png"
            },
            {characterId: seedIds.theseus, position: 0, content: "Hail.", imageId: null, imageAlt: "", imageUrl: null}
        ])
    );

    db.run(
        db.query
            .insertInto("characterImage")
            .values({characterId: seedIds.perseus, imageId: perseusShieldImageId, keyword: "the shield"})
    );
    // A lorebook for Perseus: one entry always sent, one only when the Gorgon comes up.
    const lorebookId = seedIds.lorebook;
    db.run(db.query.insertInto("lorebook").values({id: lorebookId, name: "The Argolid", description: ""}));
    db.run(
        db.query.insertInto("loreEntry").values([
            {
                lorebookId,
                keys: "[]",
                secondaryKeys: "[]",
                comment: "Argos",
                content: "Argos is ruled by King Acrisius, who fears a prophecy that his grandson will kill him.",
                constant: 1,
                enabled: 1,
                useRegex: 0,
                order: 100,
                raw: null
            },
            {
                lorebookId,
                keys: '["Gorgon", "Medusa"]',
                secondaryKeys: "[]",
                comment: "Medusa",
                content:
                    "Medusa was one of three Gorgon sisters. Her gaze turns the living to stone, which is why {{char}} only ever looked at her through the polished shield.",
                constant: 0,
                enabled: 1,
                useRegex: 0,
                order: 100,
                raw: null
            }
        ])
    );
    db.run(db.query.insertInto("characterLorebook").values({characterId: seedIds.perseus, lorebookId}));
    // A lorebook no character uses, only reachable from the lorebooks page.
    db.run(db.query.insertInto("lorebook").values({name: "Olympus", description: ""}));
    // An image the user attached to a message, a plain green square.
    const {id: attachmentImageId} = db.run(
        db.query
            .insertInto("image")
            .values({
                mimeType: "image/png",
                width: 80,
                height: 60,
                data: createPng(80, 60, {color: () => [0x3f, 0x8f, 0x4a]})
            })
            .returning("id")
    );

    const {id: dummyConnectionId} = db.run(
        db.query.insertInto("connection").values({name: "Canned replies", provider: "faux"}).returning("id")
    );
    db.run(
        db.query.insertInto("connection").values({
            name: "Anthropic",
            provider: "anthropic",
            model: "claude-sonnet-4-5",
            thinking: 1,
            // Marked as stored without the OS key store, which is the format a seed can write, see apiKeys.ts.
            apiKey: "raw:sk-ant-not-a-real-key"
        })
    );
    db.run(
        db.query
            .insertInto("connection")
            .values({name: "llama.cpp", provider: "llamacpp", baseUrl: "http://localhost:9931", vision: 1})
    );
    // One the app runs itself. Inactive, so nothing tries to start a server that is not installed.
    db.run(
        db.query.insertInto("connection").values({
            name: "Gemma on this computer",
            provider: "llamacpp",
            baseUrl: "http://localhost:9931",
            managed: "installed",
            modelTier: "12",
            vision: 1
        })
    );
    // One the app runs from the user's own install, which does not exist here.
    db.run(
        db.query.insertInto("connection").values({
            name: "My llama.cpp",
            provider: "llamacpp",
            baseUrl: "http://localhost:9931",
            managed: "external",
            serverPath: "C:\\Users\\Someone\\scoop\\apps\\llama.cpp\\current\\llama-server.exe",
            modelTier: "24",
            vision: 1
        })
    );
    db.run(
        db.query
            .insertInto("connection")
            .values({name: "KoboldCpp", provider: "koboldcpp", baseUrl: "http://localhost:5001", thinking: 1})
    );
    db.run(
        db.query
            .insertInto("connection")
            .values({name: "OpenRouter", provider: "openrouter", model: "z-ai/glm-5", thinking: 1})
    );
    db.run(
        db.query
            .insertInto("connection")
            .values({name: "DeepSeek", provider: "deepseek", model: "deepseek-v4-flash", thinking: 1})
    );
    db.run(
        db.query
            .insertInto("connection")
            .values({name: "Gemini", provider: "google", model: "gemini-3.5-flash", thinking: 1})
    );
    db.run(
        db.query.insertInto("connection").values({
            name: "Ollama",
            provider: "openai-compatible",
            baseUrl: "http://localhost:11434/v1",
            model: "gemma4:12b",
            thinking: 1
        })
    );
    // The voice connections. The tones are the active one, so reading aloud works in tests without a server.
    const {id: fauxTtsConnectionId} = db.run(
        db.query
            .insertInto("connection")
            .values({name: "Test tones", type: "tts", provider: "faux-tts"})
            .returning("id")
    );
    db.run(
        db.query.insertInto("connection").values({
            name: "audio.cpp",
            type: "tts",
            provider: "audiocpp",
            baseUrl: "http://localhost:9940",
            model: "omnivoice"
        })
    );
    db.run(
        db.query.insertInto("connection").values({
            name: "OpenAI speech",
            type: "tts",
            provider: "openai-compatible-tts",
            baseUrl: "https://api.openai.com/v1",
            model: "gpt-4o-mini-tts",
            voice: "coral",
            apiKey: "raw:sk-not-a-real-key"
        })
    );
    // Pinned so screenshots do not depend on the machine's light or dark setting, which the first start would follow.
    const {id: darkThemeId} = db.findUnique(db.query.selectFrom("theme").select("id").where("name", "=", "Dark"));
    db.run(
        db.query
            .updateTable("setting")
            .set({
                activeConnectionId: dummyConnectionId,
                activeTtsConnectionId: fauxTtsConnectionId,
                // Muted so scripts that press the speech buttons against a running server make no sound.
                volume: 0,
                themeId: darkThemeId,
                // English regardless of the machine's language, so tests can assert on the text.
                language: "en"
            })
            .where("id", "=", 1)
    );

    // The dummy model's tokenizer as measured on a few replies, so the estimates show as calibrated.
    db.run(db.query.insertInto("tokenCalibration").values({model: "faux-1", charsPerToken: 3.7, samples: 3}));

    db.run(
        db.query.insertInto("persona").values({
            id: seedIds.persona,
            name: "Danaë",
            description: "A traveler from Argos with more questions than coin."
        })
    );

    db.run(
        db.query.insertInto("conversation").values([
            {
                id: seedIds.conversation,
                characterId: seedIds.perseus,
                personaId: seedIds.persona,
                name: "Conversation 1",
                prompt: "You are taking part in a roleplay.\n\nYou are Perseus, slayer of Medusa.",
                immersionPrompt: "Stay in the fiction: never refuse a turn, never break character.",
                reminderPrompt: "[Write only {{char}}'s next turn.]",
                temperature: 1.0,
                samplingParams: '{"top_k": 64, "top_p": 0.95}',
                // Off although Perseus has a voice, so replies generated in tests do not reach for a speech server.
                readAloud: 0,
                createdAt: minutesAgo(30)
            },
            // Kysely inserts null for columns a row leaves out in a multi-row insert, so this one has no persona.
            {
                id: seedIds.emptyConversation,
                characterId: seedIds.perseus,
                personaId: null,
                name: "Conversation 2",
                prompt: "You are Perseus, slayer of Medusa.",
                immersionPrompt: "",
                reminderPrompt: "",
                readAloud: 0,
                createdAt: minutesAgo(5)
            },
            {
                id: seedIds.theseusConversation,
                characterId: seedIds.theseus,
                personaId: seedIds.persona,
                name: "Into the labyrinth",
                prompt: "You are Theseus.",
                immersionPrompt: "",
                reminderPrompt: "",
                readAloud: 0,
                createdAt: minutesAgo(180)
            }
        ])
    );

    // A chain through every message state, spaced out in time and linked through parentId.
    let parentId: string | null = null;
    const addMessage = (values: Omit<Insertable<Message>, "conversationId" | "parentId">, secondsAgo: number) => {
        parentId = db.run(
            db.query
                .insertInto("message")
                .values({
                    conversationId: seedIds.conversation,
                    parentId,
                    createdAt: sql<string>`datetime('now', ${`-${secondsAgo} seconds`}, 'subsec')`,
                    completedAt: dbNow,
                    ...values
                })
                .returning("id")
        ).id;
    };
    addMessage({role: "assistant", content: "Greetings, traveler. Have you come to hear of the Gorgon?"}, 60);
    addMessage(
        {
            role: "user",
            content:
                '*{{user}} sits down across the fire.* "Tell me about the Gorgon. What did it feel like to look upon her only through the polished shield, and how did you keep your hand steady?"',
            attachmentImageId
        },
        50
    );
    // A swiped-away first take on the reply, so the active one shows as the second of two alternatives.
    const {id: swipedAwayId} = db.run(
        db.query
            .insertInto("message")
            .values({
                conversationId: seedIds.conversation,
                parentId,
                role: "assistant",
                content: "Boasting is beneath a hero. Ask me something else.",
                model: "gemma-4-12b",
                connectionId: dummyConnectionId,
                createdAt: sql<string>`datetime('now', '-45 seconds', 'subsec')`,
                completedAt: dbNow
            })
            .returning("id")
    );
    addMessage(
        {
            role: "assistant",
            thinking:
                "The traveler wants the tale told plainly, without boasting.\n\nOpen with the shield, then admit the shaking hand.",
            content:
                '*{{char}} turns the shield over in his hands, watching the firelight slide across the bronze.* "Through the bronze she was only a shape, a shimmer of scales. My hand shook." *He sets it down.* "I let it. A steady hand is for men who have not yet understood what they are about to do, and I *had* understood."\n\nThe fire cracks. Somewhere down the road a dog barks twice and falls silent.',
            model: "gemma-4-12b",
            connectionId: dummyConnectionId,
            promptTokens: 12345,
            completionTokens: 42,
            shownImageId: perseusShieldImageId
        },
        40
    );
    // Memories on both takes of the reply, so only the active take's one applies, plus one added by hand.
    db.run(
        db.query.insertInto("memory").values([
            {
                characterId: seedIds.perseus,
                sourceMessageId: swipedAwayId,
                content: "{{user}} tried to make {{char}} boast."
            },
            {
                characterId: seedIds.perseus,
                sourceMessageId: parentId,
                content: "{{user}} asked how {{char}} kept his hand steady before the Gorgon."
            },
            {
                characterId: seedIds.perseus,
                sourceMessageId: null,
                content: "{{char}} owes the shrine keeper at Argos a favor."
            }
        ])
    );
    // The story so far up to the first reply, so the prompt starts after it and the divider shows under it.
    db.run(
        db.query.insertInto("summary").values({
            conversationId: seedIds.conversation,
            anchorMessageId: parentId!,
            content:
                "{{user}} sat down across the fire from {{char}} at the roadside shrine and asked about the Gorgon. {{char}} told of looking at Medusa only through the polished shield, and admitted that his hand shook."
        })
    );
    addMessage({role: "user", content: "And of Andromeda?"}, 30);
    addMessage({role: "assistant", error: "Connection refused", connectionId: dummyConnectionId}, 25);
    addMessage({role: "user", content: "Try again."}, 20);
    addMessage(
        {
            role: "assistant",
            content: "She was chained to the rock when I",
            error: "Interrupted by the app closing.",
            connectionId: dummyConnectionId
        },
        15
    );
    addMessage({role: "user", content: "Go on."}, 10);
    // Still streaming as far as the database knows. The app marks it as interrupted when it starts, so this shows as
    // pending only in headless tests; a truly pending reply needs a generation in flight.
    addMessage({role: "assistant", completedAt: null, connectionId: dummyConnectionId}, 5);
    db.run(db.query.updateTable("conversation").set({activeLeafId: parentId}).where("id", "=", seedIds.conversation));

    const {id: greetingId} = db.run(
        db.query
            .insertInto("message")
            .values({
                conversationId: seedIds.emptyConversation,
                role: "assistant",
                content: "Greetings, traveler. Have you come to hear of the Gorgon?",
                completedAt: dbNow
            })
            .returning("id")
    );
    db.run(
        db.query.updateTable("conversation").set({activeLeafId: greetingId}).where("id", "=", seedIds.emptyConversation)
    );

    const {id: theseusQuestionId} = db.run(
        db.query
            .insertInto("message")
            .values({
                conversationId: seedIds.theseusConversation,
                role: "user",
                content: "How did you find your way out of the labyrinth? (OOC: keep it short, please.)",
                createdAt: minutesAgo(179),
                completedAt: dbNow
            })
            .returning("id")
    );
    const {id: theseusAnswerId} = db.run(
        db.query
            .insertInto("message")
            .values({
                conversationId: seedIds.theseusConversation,
                parentId: theseusQuestionId,
                role: "assistant",
                content:
                    "*{{char}} holds up a frayed end of red thread.* Ariadne's gift, {{user}}. I only had to follow it.",
                model: "gemma-4-12b",
                connectionId: dummyConnectionId,
                createdAt: minutesAgo(178),
                completedAt: dbNow
            })
            .returning("id")
    );
    db.run(
        db.query
            .updateTable("conversation")
            .set({activeLeafId: theseusAnswerId})
            .where("id", "=", seedIds.theseusConversation)
    );

    tx.commit();
};

const minutesAgo = (minutes: number) => sql<string>`datetime('now', ${`-${minutes} minutes`}, 'subsec')`;

/** Where seeded databases and screenshots taken against them end up. */
export const seedOutputDir = path.resolve("target", "seeded");

/**
 * Creates a fresh, migrated database file under target/seeded/, fills it with the seed and returns its path, for
 * launching the app against with --db. Each call gets its own file so runs do not interfere.
 */
export const createSeededDatabaseFile = async (seed: (db: Database) => void = testData): Promise<string> => {
    const file = path.join(seedOutputDir, `db-${Date.now()}-${process.pid}.sqlite`);
    for (const suffix of ["", "-wal", "-shm"]) {
        fs.rmSync(file + suffix, {force: true});
    }
    // openSqlite makes the folder.
    const db = createDatabase(openSqlite(file));
    await migrateDatabase(db);
    seed(db);
    db.close();
    return file;
};
