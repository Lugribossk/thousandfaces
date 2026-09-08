import {
    type Context,
    fauxAssistantMessage,
    fauxProvider,
    type FauxProviderHandle,
    fauxText,
    fauxThinking
} from "@earendil-works/pi-ai";
import type {Selectable} from "kysely";

import type {Connection} from "../db/schema.ts";

import type {ResolvedModel} from "./ResolvedModel.ts";

/** Something shaped like what the utility asked for, told apart by the output shape its system prompt describes. */
const dummyUtilityAnswer = (context: Context): string => {
    const system = context.systemPrompt ?? "";
    const prompt = context.messages.at(-1)?.content;
    const dummyScenario = (n: number) => ({
        title: `Dummy scene ${n}`,
        scenario: `Dummy scenario number ${n}, at dusk in a dummy setting. Nothing much happens in it, and the question is whether anything will.`,
        opening: `*{{char}} looks up from the dummy scene.* "Ah, {{user}}. Scene ${n}, is it?"`
    });
    if (system.includes('"scenarios"')) {
        const count = Number(/Propose (\d+)/.exec(typeof prompt === "string" ? prompt : "")?.[1] ?? 3);
        return JSON.stringify({scenarios: Array.from({length: count}, (_, i) => dummyScenario(i + 1))});
    }
    if (system.includes("changed scenario")) {
        return JSON.stringify({...dummyScenario(0), title: "Changed dummy scene"});
    }
    const dummyCharacter = (n: number) => ({
        name: `Dummy ${n}`,
        prompt: `You are {{char}}, dummy character number ${n}. You say little and mean less, and you call the user {{user}}.`,
        scenario: `{{user}} finds {{char}} standing exactly where dummy number ${n} would stand.`,
        examples: `<START>\n{{user}}: Who are you?\n{{char}}: "Dummy ${n}. Who else?"`,
        greetings: [`*{{char}} nods.* "So. You found number ${n}."`, `"{{user}}. Sit, if you like."`]
    });
    if (system.includes('"characters"')) {
        const count = Number(/Propose (\d+)/.exec(typeof prompt === "string" ? prompt : "")?.[1] ?? 3);
        return JSON.stringify({characters: Array.from({length: count}, (_, i) => dummyCharacter(i + 1))});
    }
    if (system.includes("changed character")) {
        return JSON.stringify({...dummyCharacter(0), name: "Changed dummy"});
    }
    return "A dummy answer";
};

/** Scripted replies are queued on the handle, so the same one must be reused between generations. */
const fauxHandles = new Map<string, FauxProviderHandle>();

/**
 * The dummy connection, for trying the app without a model: it echoes the message back as a reply and answers the
 * utilities with placeholder content in the shape they ask for.
 */
export const resolveFaux = (connection: Selectable<Connection>): ResolvedModel => {
    let faux = fauxHandles.get(connection.id);
    if (!faux) {
        faux = fauxProvider({provider: connection.id, tokensPerSecond: 40});
        fauxHandles.set(connection.id, faux);
    }
    const handle = faux;

    return {
        provider: handle.provider,
        model: handle.getModel(),
        prepare: context => {
            // Utility completions have no tools and a long prompt, which is too much to echo back at 40 tokens/s.
            if (!context.tools) {
                handle.setResponses([fauxAssistantMessage(dummyUtilityAnswer(context))]);
                return;
            }
            const last = context.messages.at(-1);
            const prompt = last?.role === "user" && typeof last.content === "string" ? last.content : "";
            handle.setResponses([
                fauxAssistantMessage([
                    fauxThinking(`The user wrote ${prompt.length} characters. I am only a dummy, so I will say so.`),
                    fauxText(
                        `This is a dummy reply to "${prompt}". Pick another connection in the settings to talk to a real model.`
                    )
                ])
            ]);
        }
    };
};
