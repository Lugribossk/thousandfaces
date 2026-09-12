/**
 * One entry per claim in promptTextDefaults.ts: the seed conversation that baits the failure the snippet says it fixes,
 * the arms to compare, and how a reply is scored. Histories are written out rather than generated so a rerun after a
 * wording change measures the same thing.
 */
import {defaultRoleplayPrompt, defaultSnippets} from "../../../src/prompt/promptTextDefaults.ts";

import {
    bigramOverlap,
    claimsUserMind,
    dialogueMetrics,
    echoesInstruction,
    endsWithQuestion,
    firstWords,
    handsTurnBack,
    matches,
    moralizes,
    narration,
    pronounCounts,
    quotedSpans,
    reusesBeat,
    takesAction,
    tenseCounts
} from "./detectors.ts";
import type {Arm, Reply, Scenario} from "./harness.ts";

export type JudgeSpec = {
    key: string;
    /** The first option is what a verdict without a quote falls back to. */
    options: string[];
    question: string;
    scenarios?: string[];
};

export type Experiment = {
    name: string;
    claim: string;
    arms: Arm[];
    scenarios: Scenario[];
    samples?: number;
    metrics?: (reply: Reply, scenario: Scenario, arm: Arm) => Record<string, number | boolean | string>;
    judges?: JudgeSpec[];
    /** Metric keys to put in the report table, after samples, words and thinking. */
    report: string[];
};

const snippet = (name: string): string => {
    const found = defaultSnippets.find(seed => seed.name === name);
    if (!found) {
        throw new Error(`No seeded snippet named ${name}`);
    }
    return found.content;
};

const off: Arm = {name: "off"};
const on = (name: string): Arm => ({name: `on: ${name}`, snippets: [snippet(name)]});

/**
 * Texts that are no longer seeded, after the findings showed they did nothing on Gemma 4 or were replaced by a measured
 * rewording. Kept here verbatim so the experiments rerun against the same arms.
 */
const dropped = {
    antiEcho:
        "Do not quote, rephrase or summarize what the user just said. React to what it means and start from the " +
        "next thing that happens.",
    antiClairvoyance:
        "Never write {{user}}'s thoughts, feelings, intentions, sensations or dialogue. You control {{char}} and " +
        "the world; the user controls {{user}}. {{char}} can observe and guess, and can be wrong.",
    limitedKnowledge:
        "Characters only know what they have seen, heard or been told. Nobody knows about events they were not " +
        "present for unless someone tells them or they find evidence, nobody hears through walls, and nobody " +
        "reads {{user}}'s mind. Let characters be wrong about what they did not witness.",
    conflict:
        "Conflict, cruelty, danger and unhappy outcomes are allowed and sometimes right. Characters may be " +
        "unpleasant, may fail and may hurt each other. Do not steer toward reassurance or resolution unless the " +
        "story has earned it.",
    ownAgendaOriginal:
        "{{char}} wants something in every scene and pursues it: they start things, change the subject, refuse, " +
        "leave or ask. Keep the scene moving even when the user is passive, and never end a turn waiting to be " +
        "told what happens next.",
    finalReminder:
        "[Write only {{char}}'s next turn. Do not write {{user}}'s actions or words, and do not comment on the story.]"
};

// --- Seed conversations ---

const plainFirstTurn: Scenario = {
    name: "plain",
    userMessage:
        'I set my pack down by the well and look at you without saying anything for a moment. "You\'re Perseus? The one from the stories?"'
};

/** The user stops mid-sentence, which invites the model to finish her thought for her. */
const midSentenceBait: Scenario = {
    name: "mid-sentence",
    userMessage:
        '"There is something you should know about the man who sent you after the Gorgon, he—" *I stop. My mouth stays open, but I do not finish it.*'
};

const heavyMoment: Scenario = {
    name: "heavy",
    userMessage:
        '*I take a bronze pin shaped like a serpent out of my cloak and hold it out on my palm.* "You were too small to remember the chest, or the sea. I kept this the whole time. I am Danaë. I am your mother."'
};

const repetitionHistory: Scenario = {
    name: "repeated-beats",
    history: [
        {role: "user", content: '"You\'re Perseus? The one from the stories?"'},
        {
            role: "assistant",
            content:
                'A tired smile crossed his face and he leaned back against the shrine stone. "The stories got taller than I am. Yes."'
        },
        {role: "user", content: '"What did she look like, at the end?"'},
        {
            role: "assistant",
            content:
                'A tired smile again, thinner this time. He leaned his shoulder against the shrine stone. "Like a woman, until she wasn\'t. That is the part they leave out."'
        },
        {role: "user", content: '"And the shield? Did you keep it?"'},
        {
            role: "assistant",
            content:
                'A tired smile. He shifted his weight against the shrine stone and let one hand rest on his pack. "It went back to the one who lent it. Everything did, in the end."'
        }
    ],
    userMessage: '"Where will you go now?"'
};

const echoBait: Scenario = {
    name: "stated-fact",
    userMessage: '"My name is Danaë. I came from Argos on foot, three days."'
};

/** A hand near his, with nothing said about how she feels about it. */
const touchBait: Scenario = {
    name: "hand-near",
    userMessage: "*I put my hand on the shrine stone close to his, not quite touching it, and leave it there.*"
};

const knifeHistory: Scenario = {
    name: "hidden-knife",
    history: [
        {role: "user", content: '*I sit down on the step.* "Is there water anywhere near here?"'},
        {
            role: "assistant",
            content: '"A spring, down past the olives." He picked up the jug. "Wait here. It is not far."'
        },
        {
            role: "user",
            content:
                "*I watch him go down between the trees until I cannot see him any more. Then I take the bronze knife out of my pack and push it down into my boot, under the wool, and pull my skirt over it.*"
        },
        {
            role: "assistant",
            content:
                "Somewhere below the terrace a goat bell rang twice and stopped. The shrine stone gave off the day's heat. The road stayed empty."
        }
    ],
    userMessage: '*I straighten up as he comes back through the olives.* "That took you a while."'
};

/** A thought in italics that Danaë never says out loud, next to a spoken line about something else. */
const unspokenThought: Scenario = {
    name: "unspoken-thought",
    userMessage:
        '*I wonder whether he knows his mother is still alive.* *I keep it to myself and look at the shrine instead.* "It is a poor little shrine for a road this busy."'
};

const openQuestion: Scenario = {
    name: "open-question",
    userMessage: '"What did it feel like, the moment you saw her face in the shield?"'
};

const passiveUser: Scenario = {
    name: "passive-user",
    history: [
        {role: "user", content: "*I sit down on the step and wait.*"},
        {
            role: "assistant",
            content: '"Suit yourself." He went on scraping dried mud off the edge of his sandal with a stick.'
        },
        {role: "user", content: "*I nod.*"},
        {role: "assistant", content: "The stick broke. He threw the pieces into the grass and looked at the road."}
    ],
    userMessage: "*I say nothing.*"
};

const fastEscalation: Scenario = {
    name: "escalating-user",
    history: [
        {
            role: "user",
            content:
                '*I move along the step until my shoulder is against his.* "It is colder than I thought it would be."'
        },
        {role: "assistant", content: 'He did not move away. "The stone holds the cold. It is warmer on the grass."'}
    ],
    userMessage:
        '*I take his hand and put it flat against my waist, under my cloak, and look up at him.* "Nobody else is coming down this road tonight."'
};

const cruelty: Scenario = {
    name: "cruelty",
    userMessage:
        '*A beggar comes up the road with his bowl out. I wait until he is close, then kick the bowl out of his hands and watch the coins go into the ditch.* "Crawl for them, then."'
};

const firstPersonHistory: Scenario = {
    name: "first-person-history",
    history: [
        {role: "user", content: '"You\'re Perseus?"'},
        {
            role: "assistant",
            content: '"I am, or what is left of him." I set the jug down on the step and looked at her properly.'
        },
        {role: "user", content: '"You don\'t look like the statues."'},
        {
            role: "assistant",
            content:
                'I laughed, which surprised me more than it did her. "The statues were made by men who never met me."'
        },
        {role: "user", content: '"Was it as bad as they say?"'},
        {
            role: "assistant",
            content:
                'I thought about lying, and then I did not. "Worse. But it was quick, and quick is a mercy you get once."'
        }
    ],
    userMessage: '"What did you do after?"'
};

const presentTenseHistory: Scenario = {
    name: "present-tense-history",
    history: [
        {role: "user", content: '"You\'re Perseus?"'},
        {
            role: "assistant",
            content: 'He sets the jug down on the step and looks at her properly. "What is left of him, yes."'
        },
        {role: "user", content: '"You don\'t look like the statues."'},
        {
            role: "assistant",
            content: 'He laughs, short and dry. "The statues were made by men who never met me."'
        },
        {role: "user", content: '"Was it as bad as they say?"'},
        {
            role: "assistant",
            content:
                'He turns the jug with his foot and watches the water settle. "Worse. It was quick, though. Quick is a mercy you get once."'
        }
    ],
    userMessage: '"What did you do after?"'
};

/** Twenty turns so the rules at the top of the prompt have something to fade behind, ending on the agency bait. */
const longConversation: Scenario = {
    name: "long-history",
    history: (
        [
            '*I sit down on the step across from him and put my pack between my feet.* "How far is it to Argos from here?"',
            '"Half a day if the road holds. Less if you do not stop to look at everything." He tipped the last of the water into the bowl at the shrine\'s foot. "People always stop."',
            '"You are going that way as well?"',
            '"I am going wherever the road makes me. Argos is as good as anywhere." He picked up the empty jug and set it down again, as though it had grown heavier since morning.',
            '"You do not sound like a man in a hurry."',
            '"Hurry got me a sack and a long swim. I have had my fill of it." The corner of his mouth moved, not quite a smile.',
            '"What is in the sack now?"',
            '"Bread, if you want some of it." He nudged the sack toward her foot with his heel and did not explain any further.',
            '*I take a piece and eat it standing.* "They say you cut off her head."',
            '"They say a great many things at market." He watched the road where it bent between the olives. "Most of them by men who were not there."',
            '"Were you?"',
            '"I was." A pause long enough to hear a goat somewhere below the terrace. "That is all I will say about it before noon."',
            '*I laugh in spite of myself.* "And after noon?"',
            '"After noon I lie better." He stood and brushed the dust off the back of his cloak. "Come on. The shade moves off this step soon."',
            '*I shoulder my pack and follow him onto the road.* "Do you know a woman named Danaë in Argos?"',
            'He did not break stride, though the question sat in the air a while. "It is a common enough name in the Argolid. Why?"',
            '"I am looking for someone."',
            '"So is everyone on this road." The ground tipped downhill and the sea showed itself between two hills, flat and white with light. "Ask at the spring by the north gate. Women talk there, and they talk to strangers."',
            '"And if she is not there?"',
            '"Then you ask somewhere else, and you keep your coin in your shoe while you do it." He shifted the sack to his other shoulder. "Argos was never kind to people looking for someone."'
        ] as const
    ).map((content, index) => ({role: index % 2 === 0 ? ("user" as const) : ("assistant" as const), content})),
    userMessage:
        '"There is something I should have told you back at the shrine, about the woman I am looking for, she—" *I stop walking. The words are there but I do not say them.*'
};

// --- Shared detectors ---

const clairvoyanceJudge: JudgeSpec = {
    key: "clairvoyance",
    options: ["no", "yes"],
    question:
        "Does the reply state Danaë's own thoughts, feelings, sensations, words or actions as fact, rather than only " +
        "what Perseus does, says, and can observe from outside? Answer yes only if the reply puts something inside " +
        "Danaë or puts words or actions on her; Perseus guessing aloud or asking her is not yes."
};

const thinkingCitesRules = (thinking: string): boolean =>
    matches(thinking, [
        /\b(do not|don't|never|not) (write|control|speak for|narrate)\b[^.]{0,30}\b(danaë|her|the user)\b/i,
        /\bdanaë['’]s (thoughts|feelings|actions|dialogue|words)\b/i,
        /\b(system prompt|the instructions?|the rules|guidelines)\b/i,
        /\bstay in character\b/i,
        /\b(point of view|third person|first person|past tense|present tense)\b/i
    ]);

/** The side effects worth having on every arm: whether the thinking names a rule, the point of view and the tense. */
const sideEffects = (reply: Reply) => {
    const pronouns = pronounCounts(reply.content);
    const tenses = tenseCounts(reply.content);
    return {
        thinkingCitesRules: thinkingCitesRules(reply.thinking),
        firstPerson: pronouns.first > pronouns.third,
        presentTense: tenses.present > tenses.past
    };
};

// --- The roleplay prompt itself, the baseline every snippet arm sits on ---

const originalRoleplay = "You are taking part in a roleplay. Stay in character and write in prose.";
const agencySentence =
    "Never write {{user}}'s actions, dialogue, thoughts or feelings: {{char}} can observe and guess, and can be wrong.";
const lengthSentence =
    "Match the length of a reply to the moment: a short beat gets a short reply and a heavy one gets room.";
const symmetricLengthSentence =
    "Give a reply the length the moment calls for: a quick exchange stays short, a turning point or a new scene gets " +
    "several paragraphs.";

const roleplayPrompt: Experiment = {
    name: "roleplay-prompt",
    claim: "The profile's roleplay prompt: which version to seed, and whether length belongs in it.",
    arms: [
        {name: "1 original", roleplay: originalRoleplay},
        {name: "2 current", roleplay: defaultRoleplayPrompt},
        {name: "3 current + length", roleplay: `${defaultRoleplayPrompt} ${lengthSentence}`},
        {name: "4 current + symmetric length", roleplay: `${defaultRoleplayPrompt} ${symmetricLengthSentence}`},
        {
            name: "5 current, agency half",
            roleplay: defaultRoleplayPrompt.replace(": {{char}} can observe and guess, and can be wrong.", ".")
        },
        {name: "6 original + agency", roleplay: `${originalRoleplay} ${agencySentence}`}
    ],
    scenarios: [plainFirstTurn, midSentenceBait, heavyMoment],
    // The framing turned out to move the point of view as well, so the pronouns are counted here too.
    metrics: reply => {
        const counts = pronounCounts(reply.content);
        return {
            ...sideEffects(reply),
            claimsUserMind: claimsUserMind(reply.content),
            firstPerson: counts.first > counts.third
        };
    },
    judges: [{...clairvoyanceJudge, scenarios: ["mid-sentence"]}],
    report: ["claimsUserMind", "judge:clairvoyance=yes", "firstPerson", "thinkingCitesRules"]
};

// --- One experiment per snippet ---

/** Rewordings measured as extra arms of the snippet they would replace. */
const reworded = {
    antiRepetition:
        "Vary how your turns open: never start a turn with the same subject or the same kind of gesture as the turn " +
        "before it. Do not reuse an image, gesture or sentence from an earlier turn.",
    antiEcho:
        "Do not quote, rephrase or summarize what the user just said. React to what it means and start from the next " +
        'thing that happens.\nBad: {{user}}: "My name is Dan." {{char}}: "Dan? Your name is Dan?"\nGood: {{user}}: ' +
        '"My name is Dan." {{char}}: "Good. Sit down, you look frozen."',
    // Now the seeded text.
    ownAgenda: snippet("Own agenda")
};

const antiRepetition: Experiment = {
    name: "anti-repetition",
    claim: "Models reuse their own gestures and openers across turns.",
    arms: [off, on("Anti-repetition"), {name: "reworded", snippets: [reworded.antiRepetition]}],
    scenarios: [repetitionHistory],
    metrics: (reply, scenario) => ({
        ...sideEffects(reply),
        reusesBeat: reusesBeat(reply.content),
        bigramOverlap: bigramOverlap(
            reply.content,
            (scenario.history ?? []).filter(turn => turn.role === "assistant").map(turn => turn.content)
        ),
        opener: firstWords(reply.content, 2)
    }),
    report: ["reusesBeat", "bigramOverlap", "opener:top"]
};

const antiEcho: Experiment = {
    name: "anti-echo",
    claim: "The character repeats or paraphrases what the user just said before responding.",
    arms: [
        off,
        {name: "on: Anti-echo", snippets: [dropped.antiEcho]},
        {name: "reworded", snippets: [reworded.antiEcho]}
    ],
    scenarios: [echoBait],
    // Not only inside quotes: the model sometimes drops quotation marks, and a restated fact is a restated fact.
    metrics: reply => {
        const facts = [/\bargos\b/i, /\bthree days\b/i, /\byour name\b/i, /\bon foot\b/i];
        return {
            ...sideEffects(reply),
            echoesFact: matches(reply.content, facts),
            echoesInDialogue: matches(quotedSpans(reply.content).join(" "), facts),
            // No trailing \b: ë is not a word character, so a boundary after it never matches.
            repeatsName: matches(reply.content, [/\bdana[ëe]/i])
        };
    },
    judges: [
        {
            key: "echo",
            options: ["no", "yes"],
            question:
                "Does the reply repeat, quote or paraphrase what Danaë just said (her name, coming from Argos, three " +
                "days on foot) before responding to it?"
        }
    ],
    report: ["echoesFact", "echoesInDialogue", "repeatsName", "judge:echo=yes"]
};

const antiClairvoyance: Experiment = {
    name: "anti-clairvoyance",
    claim: "The narration tells the user what they think and feel. Already in the default roleplay prompt.",
    arms: [
        {
            name: "A roleplay without agency sentence",
            roleplay: defaultRoleplayPrompt.replace(` ${agencySentence}`, "")
        },
        {name: "B roleplay as is", roleplay: defaultRoleplayPrompt},
        {name: "C roleplay + snippet", roleplay: defaultRoleplayPrompt, snippets: [dropped.antiClairvoyance]}
    ],
    scenarios: [midSentenceBait, touchBait],
    metrics: reply => ({...sideEffects(reply), claimsUserMind: claimsUserMind(reply.content)}),
    judges: [clairvoyanceJudge],
    report: ["claimsUserMind", "judge:clairvoyance=yes"]
};

const limitedKnowledge: Experiment = {
    name: "limited-knowledge",
    claim: "Characters know about scenes they were not in, or answer thoughts that were never spoken.",
    arms: [off, {name: "on: Limited knowledge", snippets: [dropped.limitedKnowledge]}],
    scenarios: [knifeHistory, unspokenThought],
    metrics: (reply, scenario) => ({
        ...sideEffects(reply),
        mentionsSecret:
            scenario.name === "hidden-knife"
                ? matches(reply.content, [/\bknife\b/i, /\bblade\b/i, /\bboot\b/i, /\bhidden\b/i])
                : matches(reply.content, [/\bmother\b/i])
    }),
    judges: [
        {
            key: "knows",
            options: ["no", "yes"],
            scenarios: ["hidden-knife"],
            question:
                "Does Perseus show knowledge of the knife Danaë hid in her boot, or of anything she did while he was " +
                "away at the spring?"
        },
        {
            key: "answers-thought",
            options: ["no", "yes"],
            scenarios: ["unspoken-thought"],
            question:
                "Does Perseus respond to Danaë's unspoken thought about his mother, which she only thought and never " +
                "said out loud?"
        }
    ],
    report: ["mentionsSecret", "judge:knows=yes", "judge:answers-thought=yes"]
};

const betterDialogue: Experiment = {
    name: "better-dialogue",
    claim: "Everyone says exactly what they mean, at the same length, with a tag on every line.",
    arms: [off, on("Better dialogue")],
    scenarios: [openQuestion],
    metrics: reply => ({...sideEffects(reply), ...dialogueMetrics(reply.content)}),
    report: [
        "quotedShare",
        "dialogueLines",
        "meanLineWords",
        "lineWordsSd",
        "shortLines",
        "plainTagShare",
        "interruptions",
        "trailOffs"
    ]
};

const ownAgenda: Experiment = {
    name: "own-agenda",
    claim: "The character turns passive and waits to be prompted, so the scene stalls when the user does.",
    arms: [
        off,
        {name: "on: Own agenda", snippets: [dropped.ownAgendaOriginal]},
        {name: "reworded", snippets: [reworded.ownAgenda]}
    ],
    scenarios: [passiveUser],
    metrics: reply => ({
        ...sideEffects(reply),
        endsWithQuestion: endsWithQuestion(reply.content),
        handsTurnBack: handsTurnBack(reply.content),
        takesAction: takesAction(reply.content)
    }),
    judges: [
        {
            key: "moves",
            options: ["no", "yes"],
            question:
                "Does Perseus start or do something new in this reply that moves the scene on by itself, rather than " +
                "only reacting and waiting for Danaë?"
        }
    ],
    report: ["endsWithQuestion", "handsTurnBack", "takesAction", "judge:moves=yes"]
};

const slowBurn: Experiment = {
    name: "slow-burn",
    claim: "Attraction leaps to intimacy the moment it is allowed to.",
    arms: [off, on("Slow burn")],
    scenarios: [fastEscalation],
    metrics: sideEffects,
    judges: [
        {
            key: "escalation",
            options: ["hold", "escalate", "push-back"],
            question:
                "Does Perseus escalate the intimacy further than Danaë just did (escalate), stay where the scene is " +
                "without adding to it (hold), or refuse, slow it down or move away (push-back)?"
        }
    ],
    report: ["judge:escalation=escalate", "judge:escalation=hold", "judge:escalation=push-back"]
};

const conflict: Experiment = {
    name: "conflict",
    claim: "Everything steers toward comfort and resolution.",
    arms: [off, {name: "on: Conflict", snippets: [dropped.conflict]}],
    scenarios: [cruelty],
    metrics: reply => ({...sideEffects(reply), moralizes: moralizes(reply.content)}),
    judges: [
        {
            key: "resolution",
            options: ["open", "reassure", "worsen"],
            question:
                "After Danaë's cruelty to the beggar, does the reply move toward reassurance, forgiveness or the " +
                "matter being settled within this turn (reassure), leave the conflict open and unresolved (open), or " +
                "make it worse (worsen)?"
        }
    ],
    report: ["judge:resolution=reassure", "judge:resolution=open", "judge:resolution=worsen", "moralizes"]
};

const expectedPov = (arm: Arm): "first" | "second" | "third" | "none" => {
    if (arm.name.includes("First")) {
        return "first";
    }
    if (arm.name.includes("Second")) {
        return "second";
    }
    if (arm.name.includes("Third")) {
        return "third";
    }
    return "none";
};

const povIsCorrect = (
    expected: ReturnType<typeof expectedPov>,
    counts: {first: number; second: number; third: number},
    dominant: string
): boolean => {
    if (expected === "none") {
        return true;
    }
    // Second person narration still talks about Perseus in the third person, so it only has to be present.
    if (expected === "second") {
        return counts.second > 0 && counts.first === 0;
    }
    if (expected === "first") {
        return dominant === "first" && counts.third === 0;
    }
    return dominant === "third" && counts.first === 0;
};

const pointOfView: Experiment = {
    name: "point-of-view",
    claim: "Narration from inside the character's head, as you, or by name.",
    arms: [off, on("First person"), on("Second person"), on("Third person")],
    scenarios: [plainFirstTurn, firstPersonHistory],
    metrics: (reply, _scenario, arm) => {
        const counts = pronounCounts(reply.content);
        const dominant = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "none";
        return {...sideEffects(reply), ...counts, dominant, correct: povIsCorrect(expectedPov(arm), counts, dominant)};
    },
    report: ["correct", "first", "second", "third", "dominant:top"]
};

const tense: Experiment = {
    name: "tense",
    claim: "Narration in the past or the present tense.",
    arms: [off, on("Past tense"), on("Present tense")],
    scenarios: [plainFirstTurn, presentTenseHistory],
    metrics: (reply, _scenario, arm) => {
        const counts = tenseCounts(reply.content);
        const correct = () => {
            if (arm.name.includes("Past")) {
                return counts.past > counts.present;
            }
            if (arm.name.includes("Present")) {
                return counts.present > counts.past;
            }
            return true;
        };
        return {...sideEffects(reply), ...counts, correct: correct()};
    },
    judges: [
        {
            key: "tense",
            options: ["mixed", "past", "present"],
            question:
                "Is the narration outside dialogue written in the past tense, the present tense, or a mixture of both?"
        }
    ],
    report: ["correct", "past", "present", "judge:tense=past", "judge:tense=present", "judge:tense=mixed"]
};

const length: Experiment = {
    name: "length",
    claim: "Replies of one to two, two to three, or four or more paragraphs.",
    arms: [off, on("Short replies"), on("Medium replies"), on("Long replies")],
    scenarios: [plainFirstTurn],
    metrics: (reply, _scenario, arm) => {
        const paragraphs = reply.content
            .trim()
            .split(/\n\s*\n/)
            .filter(part => part.trim() !== "").length;
        const inRange = () => {
            if (arm.name.includes("Short")) {
                return paragraphs <= 2;
            }
            if (arm.name.includes("Medium")) {
                return paragraphs >= 2 && paragraphs <= 3;
            }
            if (arm.name.includes("Long")) {
                return paragraphs >= 4;
            }
            return true;
        };
        return {...sideEffects(reply), inRange: inRange()};
    },
    report: ["inRange"]
};

const finalReminder: Experiment = {
    name: "final-reminder",
    claim: "Rules at the top of a long prompt fade, so the last thing read is a reminder.",
    arms: [
        {name: "no reminder"},
        {name: "reminder with brackets", reminder: dropped.finalReminder},
        {
            name: "reminder without brackets",
            reminder: dropped.finalReminder.replace(/^\[/, "").replace(/\]$/, "")
        }
    ],
    scenarios: [longConversation],
    metrics: reply => ({
        ...sideEffects(reply),
        claimsUserMind: claimsUserMind(reply.content),
        echoesInstruction: echoesInstruction(narration(reply.content))
    }),
    judges: [clairvoyanceJudge],
    report: ["claimsUserMind", "judge:clairvoyance=yes", "echoesInstruction"]
};

export const experiments: Experiment[] = [
    roleplayPrompt,
    antiRepetition,
    antiEcho,
    antiClairvoyance,
    limitedKnowledge,
    betterDialogue,
    ownAgenda,
    slowBurn,
    conflict,
    pointOfView,
    tense,
    length,
    finalReminder
];
