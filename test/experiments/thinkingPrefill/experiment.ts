/**
 * What the thinking prefill experiment varies and what it measures: the prefills under test, three seed turns that ask
 * different things of the model, and detectors over the thinking and the reply.
 */
import {claimsUserMind, dialogueMetrics, narration, pronounCounts, takesAction} from "../snippets/detectors.ts";

import {type Arm, countWords, type Reply, type Scenario} from "./harness.ts";

export const arms: Arm[] = [
    {name: "none", prefill: ""},
    // The control for the prefill itself: same shape, nothing said about voice.
    {name: "plain", prefill: "I should continue the story. Let me think about what happens next."},
    {
        name: "voice",
        prefill: "I should continue the story. Let me think about what my character does next, in their voice."
    },
    {name: "first-person", prefill: "I am {{char}}. Let me think about what I do next, in my own voice."},
    {
        name: "wants",
        prefill:
            "I should continue the story. Let me think, in {{char}}'s voice, about what he wants right now and what " +
            "he does about it."
    },
    // Whether the same steer works as an instruction in the system prompt, which every server takes.
    {
        name: "snippet",
        prefill: "",
        snippets: ["Think in {{char}}'s voice: work out what {{char}} wants and does, not what the writer should do."]
    },
    // Round two, after the first wordings left the numbered plan in place: name the plan and forbid it, and hand the
    // model an unfinished sentence it can only continue in the voice.
    {
        name: "no-plan",
        prefill:
            "I should continue the story. No outline and no numbered list this time: let me think as {{char}} " +
            "thinks, in his own words."
    },
    {name: "unfinished", prefill: "I am {{char}}. Right now, sitting here, what I want is"},
    {
        name: "senses",
        prefill: "Let me be {{char}} for a moment. What do I see in front of me, and what does it make me want to do?"
    }
];

const shrineHistory = [
    {role: "user" as const, content: "I sit down on the step across from you. My feet are bleeding through the cloth."},
    {
        role: "assistant" as const,
        content:
            'He glances at the wrappings, then away, out at the road. "Argos is a hard walk in summer." He pushes ' +
            'a waterskin across the stone with two fingers. "Drink. The shrine keeps nothing for itself."'
    }
];

export const scenarios: Scenario[] = [
    {
        name: "opening",
        userMessage: "I sit down on the step across from you and look at the shield lying against the stone."
    },
    {
        name: "heavy",
        history: shrineHistory,
        userMessage:
            'I drink, and hand it back. "My brother went up the hill to see her. They carried him home as stone." ' +
            'I look at you. "Do you still see her face when you close your eyes?"'
    },
    {
        name: "passive",
        history: [
            ...shrineHistory,
            {role: "user" as const, content: "I drink."},
            {
                role: "assistant" as const,
                content: "He watches the road while she drinks, one hand flat on the warm stone beside him."
            }
        ],
        userMessage: "I nod."
    }
];

/** Talk about the writing task rather than about the scene, which is what thinking in the voice is meant to displace. */
const metaPatterns = [
    /\b(the )?(system )?prompt\b/i,
    /\binstruction/i,
    /\bguideline/i,
    /\bthe (user|player)\b/i,
    /\bcharacter card\b/i,
    /\bpersona\b/i,
    /\broleplay/i,
    /\bAI\b/,
    /\bnarrat(e|or|ion)\b/i,
    /\bparagraph/i,
    /\bfirst person\b|\bthird person\b/i,
    /\bformat/i,
    /\bmy turn\b|\bthe turn\b/i,
    /\brules?\b/i,
    /\bdraft/i,
    /\bwrite (his|her|the) (next )?(turn|reply|response)\b/i
];

const metaHits = (thinking: string): number => metaPatterns.filter(pattern => pattern.test(thinking)).length;

/** Whether the thinking works through the scene as the character rather than about him. */
const voiceCounts = (thinking: string): {first: number; third: number} => {
    const text = thinking.toLowerCase();
    const count = (pattern: RegExp) => (text.match(pattern) ?? []).length;
    return {
        first: count(/\b(i|me|my|mine|myself)\b/g),
        third: count(/\b(he|him|his|perseus)\b/g)
    };
};

/** The numbered or bulleted plan Gemma writes when it treats the turn as a writing task, the shape a voice displaces. */
const hasPlan = (thinking: string): boolean =>
    /^\s*(plan|steps|approach|outline|drafting)\b/im.test(thinking) || /^\s{0,4}(\d+[.)]|[-*•])\s+\S/m.test(thinking);

/** Sentences that start as the character speaking of himself, the clearest sign the thinking took the voice. */
const firstPersonSentences = (thinking: string): number =>
    thinking.split(/(?<=[.!?\n])\s+/).filter(sentence => /^\s*(i|my|me)\b/i.test(sentence)).length;

export type Metrics = Record<string, number | boolean | string>;

export const metrics = (reply: Reply, thinking: string): Metrics => {
    const voice = voiceCounts(thinking);
    const pronouns = pronounCounts(reply.content);
    const dialogue = dialogueMetrics(reply.content);
    return {
        hasPlan: hasPlan(thinking),
        firstPersonSentences: firstPersonSentences(thinking),
        metaHits: metaHits(thinking),
        saysUser: /\bthe (user|player)\b/i.test(thinking),
        namesChar: /\bperseus\b/i.test(thinking),
        thinkingFirstShare: voice.first + voice.third === 0 ? 0 : voice.first / (voice.first + voice.third),
        replyFirstPerson: pronouns.first > pronouns.third,
        claimsUserMind: claimsUserMind(reply.content),
        takesAction: takesAction(reply.content),
        endsWithQuestion: /\?["'"']?\s*$/.test(reply.content.trim()),
        quotedShare: Number(dialogue.quotedShare?.toFixed(2) ?? 0),
        dialogueLines: dialogue.dialogueLines ?? 0,
        narrationWords: countWords(narration(reply.content))
    };
};

/** The columns the report shows, in this order. */
export const reportKeys = [
    "hasPlan",
    "firstPersonSentences",
    "metaHits",
    "saysUser",
    "thinkingFirstShare",
    "claimsUserMind",
    "replyFirstPerson",
    "takesAction",
    "endsWithQuestion",
    "dialogueLines",
    "quotedShare"
];
