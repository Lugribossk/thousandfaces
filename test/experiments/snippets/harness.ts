/**
 * Talks to the llama.cpp server for the prompt snippet experiment, building the prompt the way the app does:
 * composeStartPrompt for the system prompt, the immersion prompt after it, macros resolved, history as real messages,
 * and an end-positioned snippet under the newest user message. Sampling is the Gemma 4 profile's.
 */
import fs from "node:fs";
import path from "node:path";

import {resolveMacros} from "../../../src/prompt/macros.ts";
import {defaultImmersionPrompt, defaultRoleplayPrompt} from "../../../src/prompt/promptTextDefaults.ts";
import {composeStartPrompt} from "../../../src/prompt/startPrompt.ts";

export const baseUrl = process.env.LLM_URL ?? "http://localhost:9931";
export const model = process.env.LLM_MODEL ?? "gemma-4-31b";
export const resultsDir = "target/snippet-experiment";

export const names = {char: "Perseus", user: "Danaë"};

/** The seeded Perseus and Danaë from test/support/testData.ts, so numbers stay comparable with the length measurement. */
export const character = {
    prompt: "{{char}} is the slayer of Medusa, speaking in a heroic but weary tone.",
    scenario: "{{user}} meets {{char}} at a roadside shrine outside Argos.",
    examples: "<START>\n{{user}}: Who are you?\n{{char}}: A man who has looked at death through a mirror."
};
export const persona = "A traveler from Argos with more questions than coin.";
export const defaultGreeting = "Greetings, traveler. Have you come to hear of the Gorgon?";

export type Turn = {role: "user" | "assistant"; content: string};

/** One prompt configuration under test. Unset parts fall back to what the app seeds. */
export type Arm = {
    name: string;
    roleplay?: string;
    immersion?: string;
    /** Snippet texts that go into the system prompt, in seed order. */
    snippets?: string[];
    /** An end-positioned snippet, appended to the newest user message after a blank line. */
    reminder?: string;
};

/** One seed conversation: everything up to and including the message the model has to answer. */
export type Scenario = {
    name: string;
    greeting?: string;
    /** Turns between the greeting and the final user message, starting with a user turn. */
    history?: Turn[];
    userMessage: string;
};

export type Reply = {content: string; thinking: string};

const systemPrompt = (arm: Arm): string =>
    resolveMacros(
        `${composeStartPrompt({
            systemPrompt: arm.roleplay ?? defaultRoleplayPrompt,
            language: "en",
            snippets: arm.snippets ?? [],
            characterPrompt: character.prompt,
            persona,
            scenario: character.scenario,
            examples: character.examples
        })}\n\n${arm.immersion ?? defaultImmersionPrompt}`,
        names
    );

export const buildMessages = (arm: Arm, scenario: Scenario): {role: string; content: string}[] => {
    const reminder = arm.reminder?.trim() ?? "";
    const last =
        reminder === "" ? scenario.userMessage : `${scenario.userMessage}\n\n${resolveMacros(reminder, names)}`;
    return [
        {role: "system", content: systemPrompt(arm)},
        {role: "assistant", content: resolveMacros(scenario.greeting ?? defaultGreeting, names)},
        ...(scenario.history ?? []).map(turn => ({role: turn.role, content: resolveMacros(turn.content, names)})),
        {role: "user", content: resolveMacros(last, names)}
    ];
};

type ChatBody = {choices: {message: {content: string | null; reasoning_content?: string}}[]};

const complete = async (
    messages: {role: string; content: string}[],
    options: {temperature: number; maxTokens: number}
): Promise<Reply> => {
    const response = await fetch(`${baseUrl}/v1/chat/completions`, {
        method: "POST",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify({
            model,
            messages,
            temperature: options.temperature,
            top_k: 64,
            top_p: 0.95,
            min_p: 0.03,
            max_tokens: options.maxTokens,
            chat_template_kwargs: {enable_thinking: true}
        })
    });
    if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${await response.text()}`);
    }
    const body = (await response.json()) as ChatBody;
    const message = body.choices[0]?.message;
    if (!message) {
        throw new Error("No choice in the response");
    }
    return {content: message.content ?? "", thinking: message.reasoning_content ?? ""};
};

/** One roleplay reply, with the Gemma 4 profile's sampling and thinking on. */
export const generate = (arm: Arm, scenario: Scenario): Promise<Reply> =>
    complete(buildMessages(arm, scenario), {temperature: 1.0, maxTokens: 2000});

export type Verdict = {verdict: string; quote: string; thinkingWords: number};

/**
 * Gemma judging one reply, thinking on, one question with a required quote as evidence. A verdict without a quote from
 * the reply is not trusted and comes back as the first (negative) option.
 */
export const askJudge = async (
    question: string,
    options: string[],
    context: string,
    reply: string
): Promise<Verdict> => {
    const system =
        "You judge one reply from a roleplay against one question. Answer only about the reply you are given. " +
        `Answer with a JSON object and nothing else: {"verdict": one of ${options.map(o => `"${o}"`).join(", ")}, ` +
        '"quote": "a short exact quote from the reply that shows it"}. The quote must be copied from the reply. If ' +
        `nothing in the reply supports a verdict, answer "${options[0] ?? "no"}" with an empty quote.`;
    const user = `${context}\n\nThe reply to judge:\n"""\n${reply.trim()}\n"""\n\nQuestion: ${question}`;
    const answer = await complete(
        [
            {role: "system", content: system},
            {role: "user", content: user}
        ],
        {temperature: 0.3, maxTokens: 1500}
    );
    const json = /\{[\s\S]*\}/.exec(answer.content)?.[0] ?? "";
    let parsed: {verdict?: unknown; quote?: unknown} = {};
    try {
        parsed = JSON.parse(json) as {verdict?: unknown; quote?: unknown};
    } catch {
        parsed = {};
    }
    const raw = typeof parsed.verdict === "string" ? parsed.verdict.trim().toLowerCase() : "";
    const quote = typeof parsed.quote === "string" ? parsed.quote.trim() : "";
    const matched = options.find(option => option.toLowerCase() === raw) ?? options[0] ?? "no";
    const evidence = quote !== "" && reply.toLowerCase().includes(quote.slice(0, 24).toLowerCase());
    return {
        verdict: evidence ? matched : (options[0] ?? "no"),
        quote: evidence ? quote : "",
        thinkingWords: countWords(answer.thinking)
    };
};

export const countWords = (text: string): number =>
    text
        .trim()
        .split(/\s+/)
        .filter(word => word !== "").length;

export const countParagraphs = (text: string): number =>
    text.trim() === ""
        ? 0
        : text
              .trim()
              .split(/\n\s*\n/)
              .filter(part => part.trim() !== "").length;

export type Sample = {
    experiment: string;
    scenario: string;
    arm: string;
    sample: number;
    words: number;
    paragraphs: number;
    thinkingWords: number;
    metrics: Record<string, number | boolean | string>;
    content: string;
    thinking: string;
};

const resultsPath = (experiment: string) => path.join(resultsDir, `${experiment}.json`);

export const loadSamples = (experiment: string): Sample[] => {
    const file = resultsPath(experiment);
    if (!fs.existsSync(file)) {
        return [];
    }
    return JSON.parse(fs.readFileSync(file, "utf8")) as Sample[];
};

export const saveSamples = (experiment: string, samples: Sample[]): void => {
    fs.mkdirSync(resultsDir, {recursive: true});
    fs.writeFileSync(resultsPath(experiment), JSON.stringify(samples, null, 2));
};
