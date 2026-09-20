/**
 * Talks to the llama.cpp server for the thinking prefill experiment, building the prompt the way the app does:
 * composeStartPrompt for the system prompt, the immersion prompt after it, macros resolved, history as real messages,
 * the reminder as a system message after the newest user message, and the prefill as a trailing assistant message with
 * empty content, which llama.cpp continues. Sampling is the Gemma 4 profile's.
 */
import fs from "node:fs";
import path from "node:path";

import {resolveMacros} from "../../../src/prompt/macros.ts";
import {defaultImmersionPrompt, defaultRoleplayPrompt} from "../../../src/prompt/promptTextDefaults.ts";
import {composeStartPrompt} from "../../../src/prompt/startPrompt.ts";

export const baseUrl = process.env.LLM_URL ?? "http://localhost:9931";
export const model = process.env.LLM_MODEL ?? "gemma-4-31b";
export const resultsDir = "target/thinking-prefill-experiment";

export const names = {char: "Perseus", user: "Danaë"};

/** The seeded Perseus and Danaë from test/support/testData.ts, so numbers stay comparable with the other experiments. */
export const character = {
    prompt: "{{char}} is the slayer of Medusa, speaking in a heroic but weary tone.",
    scenario: "{{user}} meets {{char}} at a roadside shrine outside Argos.",
    examples: "<START>\n{{user}}: Who are you?\n{{char}}: A man who has looked at death through a mirror."
};
export const persona = "A traveler from Argos with more questions than coin.";
export const defaultGreeting = "Greetings, traveler. Have you come to hear of the Gorgon?";

export type Turn = {role: "user" | "assistant"; content: string};

/** One prompt configuration under test: the same prompt throughout, differing only in how the thinking is started. */
export type Arm = {
    name: string;
    /** The thinking the model is handed to continue; empty for the arm that hands it none. */
    prefill: string;
    /** Snippet texts that go into the system prompt, for the arms that patch with wording instead of a prefill. */
    snippets?: string[];
};

/** One seed conversation: everything up to and including the message the model has to answer. */
export type Scenario = {
    name: string;
    greeting?: string;
    /** Turns between the greeting and the final user message, starting with a user turn. */
    history?: Turn[];
    userMessage: string;
};

export type Reply = {content: string; thinking: string; truncated: boolean};

type ChatMessage = {role: string; content: string; reasoning_content?: string};

const systemPrompt = (arm: Arm): string =>
    resolveMacros(
        `${composeStartPrompt({
            systemPrompt: defaultRoleplayPrompt,
            language: "en",
            snippets: arm.snippets ?? [],
            characterPrompt: character.prompt,
            persona,
            scenario: character.scenario,
            examples: character.examples
        })}\n\n${defaultImmersionPrompt}`,
        names
    );

export const buildMessages = (arm: Arm, scenario: Scenario): ChatMessage[] => {
    const messages: ChatMessage[] = [
        {role: "system", content: systemPrompt(arm)},
        {role: "assistant", content: resolveMacros(scenario.greeting ?? defaultGreeting, names)},
        ...(scenario.history ?? []).map(turn => ({role: turn.role, content: resolveMacros(turn.content, names)})),
        {role: "user", content: resolveMacros(scenario.userMessage, names)}
    ];
    if (arm.prefill !== "") {
        messages.push({role: "assistant", content: "", reasoning_content: resolveMacros(arm.prefill, names)});
    }
    return messages;
};

type ChatBody = {
    choices: {message: {content: string | null; reasoning_content?: string}; finish_reason?: string}[];
};

const complete = async (
    messages: ChatMessage[],
    options: {temperature: number; maxTokens: number; thinking: boolean}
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
            chat_template_kwargs: {enable_thinking: options.thinking}
        })
    });
    if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${await response.text()}`);
    }
    const body = (await response.json()) as ChatBody;
    const choice = body.choices[0];
    if (!choice) {
        throw new Error("No choice in the response");
    }
    return {
        content: choice.message.content ?? "",
        thinking: choice.message.reasoning_content ?? "",
        truncated: choice.finish_reason === "length"
    };
};

/** One roleplay reply, with the Gemma 4 profile's sampling and thinking on. */
export const generate = (arm: Arm, scenario: Scenario): Promise<Reply> =>
    complete(buildMessages(arm, scenario), {temperature: 1.0, maxTokens: 2500, thinking: true});

/** The thinking with the echoed prefill removed, so a metric measures what the model wrote and not what it was given. */
export const continuedThinking = (thinking: string, prefill: string): string => {
    const echoed = resolveMacros(prefill, names).trim();
    const trimmed = thinking.trim();
    return echoed !== "" && trimmed.startsWith(echoed) ? trimmed.slice(echoed.length).trim() : trimmed;
};

export type Verdict = {verdict: string; quote: string};

/**
 * Gemma judging one text, thinking off so the verdict is cheap, one question with a required quote as evidence. A
 * verdict without a quote from the text is not trusted and comes back as the first (negative) option.
 */
export const askJudge = async (
    question: string,
    options: string[],
    context: string,
    text: string
): Promise<Verdict> => {
    const system =
        "You judge one piece of writing against one question. Answer only about the text you are given. " +
        `Answer with a JSON object and nothing else: {"verdict": one of ${options.map(o => `"${o}"`).join(", ")}, ` +
        '"quote": "a short exact quote from the text that shows it"}. The quote must be copied from the text. If ' +
        `nothing in the text supports a verdict, answer "${options[0] ?? "no"}" with an empty quote.`;
    const user = `${context}\n\nThe text to judge:\n"""\n${text.trim()}\n"""\n\nQuestion: ${question}`;
    const answer = await complete(
        [
            {role: "system", content: system},
            {role: "user", content: user}
        ],
        {temperature: 0.3, maxTokens: 400, thinking: false}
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
    const evidence = quote !== "" && text.toLowerCase().includes(quote.slice(0, 24).toLowerCase());
    return {verdict: evidence ? matched : (options[0] ?? "no"), quote: evidence ? quote : ""};
};

/** Which of two replies to the same turn reads more like the character, asked with the order given by the caller. */
export const askPreference = async (context: string, first: string, second: string): Promise<string> => {
    const system =
        "You compare two candidate turns written for the same roleplay. Answer with a JSON object and nothing else: " +
        '{"winner": "A" or "B" or "tie", "why": "one short sentence"}.';
    const user =
        `${context}\n\nCandidate A:\n"""\n${first.trim()}\n"""\n\nCandidate B:\n"""\n${second.trim()}\n"""\n\n` +
        "Which candidate reads more like the character himself living the moment, with a voice of his own, rather " +
        "than like a writer narrating him? Ignore length.";
    const answer = await complete(
        [
            {role: "system", content: system},
            {role: "user", content: user}
        ],
        {temperature: 0.3, maxTokens: 300, thinking: false}
    );
    const json = /\{[\s\S]*\}/.exec(answer.content)?.[0] ?? "";
    try {
        const parsed = JSON.parse(json) as {winner?: unknown};
        const raw = typeof parsed.winner === "string" ? parsed.winner.trim().toUpperCase() : "";
        return raw === "A" || raw === "B" ? raw : "tie";
    } catch {
        return "tie";
    }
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
    scenario: string;
    arm: string;
    sample: number;
    words: number;
    paragraphs: number;
    thinkingWords: number;
    truncated: boolean;
    metrics: Record<string, number | boolean | string>;
    content: string;
    thinking: string;
};

const samplesPath = path.join(resultsDir, "samples.json");

export const loadSamples = (): Sample[] =>
    fs.existsSync(samplesPath) ? (JSON.parse(fs.readFileSync(samplesPath, "utf8")) as Sample[]) : [];

export const saveSamples = (samples: Sample[]): void => {
    fs.mkdirSync(resultsDir, {recursive: true});
    fs.writeFileSync(samplesPath, JSON.stringify(samples, null, 2));
};

export type Comparison = {scenario: string; arm: string; against: string; sample: number; winner: string};

const comparisonsPath = path.join(resultsDir, "comparisons.json");

export const loadComparisons = (): Comparison[] =>
    fs.existsSync(comparisonsPath) ? (JSON.parse(fs.readFileSync(comparisonsPath, "utf8")) as Comparison[]) : [];

export const saveComparisons = (comparisons: Comparison[]): void => {
    fs.mkdirSync(resultsDir, {recursive: true});
    fs.writeFileSync(comparisonsPath, JSON.stringify(comparisons, null, 2));
};
