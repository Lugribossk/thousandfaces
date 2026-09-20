import fs from "node:fs";
import path from "node:path";

import {type Insertable, sql} from "kysely";

import {dbNow} from "../../src/data/timestamps.ts";
import type {Database} from "../../src/db/Database.ts";
import type {Message} from "../../src/db/schema.ts";
import {readImageInfo} from "../../src/images/imageInfo.ts";

import {createPng} from "./testImages.ts";

type Rgb = [number, number, number];

/**
 * Fixed ids of the showcase rows the screenshots open, so the routes can be written down beside them. Everything else
 * is looked up or generated.
 */
export const showcaseIds = {
    circe: "00000000-0000-4000-9000-000000000001",
    conversation: "00000000-0000-4000-9000-000000000101"
};

/**
 * The characters' portraits as <key>.jpg, where the key is the character's key in the list below. A character without
 * one gets a generated gradient.
 */
const portraitDir = path.resolve("assets", "screenshots", "portraits");

const characters: {
    key: string;
    name: string;
    subtitle: string;
    prompt: string;
    scenario: string;
    greeting: string;
    /** The generated portrait's top and bottom colors. */
    colors: [Rgb, Rgb];
}[] = [
    {
        key: "ariadne",
        name: "Ariadne",
        subtitle: "Keeper of the thread",
        prompt: "{{char}} is the daughter of King Minos of Crete. She is sharp, careful and quietly furious with her father.",
        scenario: "{{user}} arrives at Knossos the evening before being sent into the labyrinth.",
        greeting:
            '*{{char}} finds {{user}} alone by the harbor wall.* "You are one of the fourteen. Do you want to live?"',
        colors: [
            [0xc9, 0x8a, 0x4b],
            [0x3d, 0x2a, 0x1e]
        ]
    },
    {
        key: "cassandra",
        name: "Cassandra",
        subtitle: "Who is never believed",
        prompt: "{{char}} is a princess of Troy cursed to see the future and never be believed. She speaks plainly and is tired.",
        scenario: "{{user}} meets {{char}} on the walls of Troy on the night the horse is brought in.",
        greeting: '"You will not listen either. Nobody does. But sit, and I will tell you anyway."',
        colors: [
            [0x6b, 0x5b, 0x95],
            [0x1f, 0x1a, 0x2e]
        ]
    },
    {
        key: "circe",
        name: "Circe",
        subtitle: "Sorceress of Aeaea",
        prompt: "{{char}} is the sorceress of the island of Aeaea, daughter of Helios. She is amused, patient and dangerous, and lonely in a way she would never admit. She speaks in a dry, unhurried voice and enjoys guests more than she lets on.",
        scenario:
            "{{user}} has come up the path from the shore to the stone house in the clearing, where the wolves and lions lie about like dogs.",
        greeting:
            '*The door of the stone house stands open, and from inside comes the sound of a loom. {{char}} does not look up from it.* "Come in, sailor. The wolves will not touch you. They were men once, and remember their manners."',
        colors: [
            [0x4f, 0x8a, 0x7b],
            [0x1c, 0x2b, 0x2a]
        ]
    },
    {
        key: "hermes",
        name: "Hermes",
        subtitle: "Messenger and thief",
        prompt: "{{char}} is the god of travelers, thieves and messages. Quick, friendly, never entirely honest.",
        scenario:
            "{{user}} is lost on a mountain road at dusk when a young man in a traveler's hat falls into step beside them.",
        greeting: '"Wrong way, by the by. Not that I would know anything about roads."',
        colors: [
            [0xd4, 0xa8, 0x3a],
            [0x4a, 0x35, 0x12]
        ]
    },
    {
        key: "odysseus",
        name: "Odysseus",
        subtitle: "The long way home",
        prompt: "{{char}} is the king of Ithaca, ten years from Troy and not yet home. Clever, weary, a liar when it helps.",
        scenario: "{{user}} shares a fire with a stranger on the beach of Scheria who will not give his name.",
        greeting:
            '*{{char}} pokes the fire.* "Every man I have ever told my name to has regretted it. Ask me something else."',
        colors: [
            [0x3f, 0x6c, 0x9a],
            [0x14, 0x1f, 0x33]
        ]
    }
];

type ShowcaseOptions = {
    /** One of the two bundled serif themes. */
    theme: "Sepia" | "Umber";
    /** Leaves out the connection, which makes the app open on the first-run setup. */
    firstRun?: boolean;
};

/**
 * Fills a migrated database with data that looks the way the app is meant to be used, for the readme screenshots. Rows
 * are inserted directly like the test data.
 */
export const showcaseData =
    ({theme, firstRun = false}: ShowcaseOptions) =>
    (db: Database): void => {
        using tx = db.transaction();

        const characterIds = new Map<string, string>();
        for (const character of characters) {
            const {id: imageId} = db.run(
                db.query.insertInto("image").values(portrait(character.key, character.colors)).returning("id")
            );
            const {id} = db.run(
                db.query
                    .insertInto("character")
                    .values({
                        id: character.key === "circe" ? showcaseIds.circe : undefined,
                        name: character.name,
                        subtitle: character.subtitle,
                        prompt: character.prompt,
                        scenario: character.scenario,
                        avatarImageId: imageId
                    })
                    .returning("id")
            );
            characterIds.set(character.key, id);
            db.run(db.query.insertInto("greeting").values({characterId: id, position: 0, content: character.greeting}));
        }

        const {id: lorebookId} = db.run(
            db.query
                .insertInto("lorebook")
                .values({name: "Aeaea", description: "The island and its household."})
                .returning("id")
        );
        db.run(
            db.query.insertInto("loreEntry").values([
                {
                    lorebookId,
                    keys: "[]",
                    secondaryKeys: "[]",
                    comment: "The island",
                    content:
                        "Aeaea is a wooded island with a single stone house in a clearing at its center, ringed by tame wolves and lions.",
                    constant: 1
                },
                {
                    lorebookId,
                    keys: '["cup", "wine", "drink"]',
                    secondaryKeys: "[]",
                    comment: "The cup",
                    content:
                        "{{char}}'s wine is laced with a drug that turns men into swine. The change takes a few breaths and is reversed with a salve.",
                    constant: 0
                }
            ])
        );
        db.run(db.query.insertInto("characterLorebook").values({characterId: showcaseIds.circe, lorebookId}));

        const {id: themeId} = db.findUnique(db.query.selectFrom("theme").select("id").where("name", "=", theme));
        db.run(db.query.updateTable("setting").set({themeId, language: "en"}).where("id", "=", 1));
        if (firstRun) {
            tx.commit();
            return;
        }
        const {id: connectionId} = db.run(
            db.query.insertInto("connection").values({name: "Local llama.cpp", provider: "faux"}).returning("id")
        );
        db.run(db.query.updateTable("setting").set({activeConnectionId: connectionId}).where("id", "=", 1));
        db.run(db.query.insertInto("tokenCalibration").values({model: "faux-1", charsPerToken: 3.7, samples: 5}));

        const {id: personaId} = db.run(
            db.query
                .insertInto("persona")
                .values({name: "Eurylochus", description: "A sailor of Ithaca, wary of witches and wine alike."})
                .returning("id")
        );

        // One insert each, since a multi-row insert would null the ids left out.
        db.run(
            db.query.insertInto("conversation").values({
                id: showcaseIds.conversation,
                characterId: showcaseIds.circe,
                personaId,
                name: "The house of Circe",
                prompt: "You are taking part in a roleplay.\n\nYou are Circe, sorceress of Aeaea.",
                createdAt: minutesAgo(25)
            })
        );
        // Older conversations that stopped after the greeting, so the lists have more than one row.
        const startedConversation = (key: string, name: string, days: number) => {
            const character = characters.find(candidate => candidate.key === key)!;
            const createdAt = daysAgo(days);
            const {id} = db.run(
                db.query
                    .insertInto("conversation")
                    .values({characterId: characterIds.get(key)!, personaId, name, prompt: character.prompt, createdAt})
                    .returning("id")
            );
            const {id: greetingId} = db.run(
                db.query
                    .insertInto("message")
                    .values({
                        conversationId: id,
                        role: "assistant",
                        content: character.greeting,
                        createdAt,
                        completedAt: dbNow
                    })
                    .returning("id")
            );
            db.run(db.query.updateTable("conversation").set({activeLeafId: greetingId}).where("id", "=", id));
        };
        startedConversation("circe", "A year on Aeaea", 3);
        startedConversation("odysseus", "The beach at Scheria", 9);

        let parentId: string | null = null;
        const addMessage = (
            values: Omit<Insertable<Message>, "conversationId" | "parentId" | "completedAt">,
            minutes: number
        ): string => {
            parentId = db.run(
                db.query
                    .insertInto("message")
                    .values({
                        conversationId: showcaseIds.conversation,
                        parentId,
                        createdAt: minutesAgo(minutes),
                        completedAt: dbNow,
                        ...values
                    })
                    .returning("id")
            ).id;
            return parentId;
        };
        const reply = (content: string, minutes: number) =>
            addMessage(
                {
                    role: "assistant",
                    content,
                    model: "gemma-4-12b",
                    connectionId,
                    promptTokens: 1840,
                    completionTokens: 96
                },
                minutes
            );

        reply(characters.find(character => character.key === "circe")!.greeting, 24);
        addMessage(
            {
                role: "user",
                content:
                    '*{{user}} keeps one hand on the doorframe and the other near his knife.* "My captain sent me to find where our scouts went. Six men. They walked up this path at noon."'
            },
            22
        );
        // A first take that was swiped away, so the reply shows as the second of two.
        db.run(
            db.query.insertInto("message").values({
                conversationId: showcaseIds.conversation,
                parentId,
                role: "assistant",
                content: '"Scouts? I have seen no scouts. Only pigs." *She smiles.*',
                model: "gemma-4-12b",
                connectionId,
                createdAt: minutesAgo(21),
                completedAt: dbNow
            })
        );
        const rememberedId = reply(
            '*She stops the shuttle and finally turns. Her eyes are the grey of sea-stones.* "Six men walked up. Six pigs walked down to the sty, and squealed a great deal about it." *She rises, unhurried, and lifts a cup from the table.* "You look thirsty. Sit."\n\nThe wolves settle at the threshold behind him, blocking nothing, watching everything.',
            20
        );
        db.run(
            db.query.insertInto("memory").values([
                {
                    characterId: showcaseIds.circe,
                    sourceMessageId: rememberedId,
                    content: "{{user}} came up from the shore looking for six missing scouts."
                },
                {
                    characterId: showcaseIds.circe,
                    sourceMessageId: null,
                    content: "{{char}} keeps the salve that undoes the change in a jar by the loom."
                }
            ])
        );
        addMessage(
            {
                role: "user",
                content:
                    '"I will stand. And I will not drink." *He glances at the cup, then at the sty beyond the window.* "Turn them back."'
            },
            18
        );
        reply(
            '*{{char}} laughs, and the wolves\' ears flick at the sound.* "Nobody has ever refused my cup before. It is almost rude." *She sets it down, the wine untouched, and studies him the way a fisherman studies the weather.* "Your captain. Tell me about him. If he is clever enough to send you instead of coming himself, he may be clever enough to interest me."',
            17
        );
        db.run(
            db.query
                .updateTable("conversation")
                .set({activeLeafId: parentId})
                .where("id", "=", showcaseIds.conversation)
        );

        tx.commit();
    };

const showcaseNow = "2026-09-14 18:00:00";

const minutesAgo = (minutes: number) => sql<string>`datetime(${showcaseNow}, ${`-${minutes} minutes`}, 'subsec')`;
const daysAgo = (days: number) => sql<string>`datetime(${showcaseNow}, ${`-${days} days`}, 'subsec')`;

/** The portrait file for the key when there is one, otherwise a 2:3 gradient in the character's colors. */
const portrait = (key: string, [top, bottom]: [Rgb, Rgb]) => {
    const file = path.join(portraitDir, `${key}.jpg`);
    if (fs.existsSync(file)) {
        const data = fs.readFileSync(file);
        const info = readImageInfo(data);
        if (!info) {
            throw new Error(`${file} is not an image`);
        }
        return {mimeType: info.mimeType, width: info.width, height: info.height, data};
    }
    const width = 400;
    const height = 600;
    const data = createPng(width, height, {
        color: (x, y) => {
            const t = (x / width) * 0.35 + (y / height) * 0.65;
            // Darkened towards the corners so the plate reads as lit from the middle.
            const dx = x / width - 0.5;
            const dy = y / height - 0.4;
            const vignette = 1 - Math.min(1, Math.sqrt(dx * dx + dy * dy)) * 0.45;
            return [0, 1, 2].map(i => Math.round((top[i]! + (bottom[i]! - top[i]!) * t) * vignette)) as Rgb;
        }
    });
    return {mimeType: "image/png", width, height, data};
};
