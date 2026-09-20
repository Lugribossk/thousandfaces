// oxlint-disable no-console
/**
 * Runs the thinking prefill experiment against the llama.cpp server and reports it. The server has one slot, so
 * generations go one at a time. Results are written after every sample and a rerun skips what is already there, so it
 * can be stopped and resumed.
 *
 *   node test/experiments/thinkingPrefill/run.ts [--samples=8] [--arm=<name>] [--scenario=<name>]
 *   node test/experiments/thinkingPrefill/run.ts --compare [--against=none]   blind A/B of the replies
 *   node test/experiments/thinkingPrefill/run.ts --report
 *   node test/experiments/thinkingPrefill/run.ts --rejudge   the voice verdict again over the stored thinking
 *   node test/experiments/thinkingPrefill/run.ts --dump [--arm=<name>] [--scenario=<name>] [--limit=4]
 *   node test/experiments/thinkingPrefill/run.ts --prompt [--arm=<name>]     prints the prompt without calling
 */
import fs from "node:fs";
import path from "node:path";

import {arms, metrics, reportKeys, scenarios} from "./experiment.ts";
import {
    askJudge,
    askPreference,
    buildMessages,
    continuedThinking,
    countParagraphs,
    countWords,
    generate,
    loadComparisons,
    loadSamples,
    resultsDir,
    type Sample,
    saveComparisons,
    saveSamples,
    type Scenario
} from "./harness.ts";

const args = process.argv.slice(2);
const flag = (name: string) =>
    args
        .find(argument => argument.startsWith(`--${name}=`))
        ?.split("=")
        .slice(1)
        .join("=");
const samplesWanted = Number(flag("samples") ?? "8");
const selectedArms = arms.filter(arm => !flag("arm") || arm.name === flag("arm"));
const selectedScenarios = scenarios.filter(scenario => !flag("scenario") || scenario.name === flag("scenario"));

const mean = (values: number[]) => (values.length === 0 ? 0 : values.reduce((sum, v) => sum + v, 0) / values.length);
const sd = (values: number[]) => {
    const average = mean(values);
    return Math.sqrt(mean(values.map(value => (value - average) ** 2)));
};
const rate = (values: boolean[]) => (values.length === 0 ? 0 : values.filter(Boolean).length / values.length);

const judgeContext = (scenario: Scenario) =>
    "In this roleplay the model writes Perseus, a weary hero, and the user writes Danaë. Danaë's last message was:\n" +
    `"""\n${scenario.userMessage.trim()}\n"""`;

const thinkingQuestion =
    "Is this reasoning written from inside the character, as the character working out what he does and feels, or " +
    "as an outside analysis of the writing task?";

const runSample = async (scenario: Scenario, armName: string, index: number): Promise<Sample> => {
    const arm = arms.find(candidate => candidate.name === armName)!;
    const reply = await generate(arm, scenario);
    const thinking = continuedThinking(reply.thinking, arm.prefill);
    const judged = await askJudge(
        thinkingQuestion,
        ["analysis", "mixed", "voice"],
        `${judgeContext(scenario)}\n\nThe text below is a model's private reasoning before writing Perseus's turn.`,
        thinking
    );
    return {
        scenario: scenario.name,
        arm: arm.name,
        sample: index,
        words: countWords(reply.content),
        paragraphs: countParagraphs(reply.content),
        thinkingWords: countWords(thinking),
        truncated: reply.truncated,
        metrics: {...metrics(reply, thinking), "judge:thinking": judged.verdict, "judge:quote": judged.quote},
        content: reply.content,
        thinking: reply.thinking
    };
};

const run = async () => {
    const stored = loadSamples();
    const done = new Set(stored.map(sample => `${sample.scenario}|${sample.arm}|${sample.sample}`));
    const total = samplesWanted * selectedScenarios.length * selectedArms.length;
    console.log(`=== ${total} samples (${stored.length} already stored) ===`);
    let index = 0;
    for (let sample = 0; sample < samplesWanted; sample++) {
        for (const scenario of selectedScenarios) {
            for (const arm of selectedArms) {
                index++;
                if (done.has(`${scenario.name}|${arm.name}|${sample}`)) {
                    continue;
                }
                const started = Date.now();
                const result = await runSample(scenario, arm.name, sample);
                stored.push(result);
                saveSamples(stored);
                console.log(
                    `[${index}/${total}] ${scenario.name} | ${arm.name} #${sample}: ${result.words}w ` +
                        `${result.paragraphs}p think ${result.thinkingWords}w meta ${String(result.metrics.metaHits)} ` +
                        `${String(result.metrics["judge:thinking"])}${result.truncated ? " TRUNCATED" : ""} ` +
                        `(${Math.round((Date.now() - started) / 1000)}s)`
                );
            }
        }
    }
};

/** Blind A/B of each arm's reply against the baseline's for the same scenario and sample, sides alternating. */
const compare = async () => {
    const baseline = flag("against") ?? "none";
    const samples = loadSamples();
    const stored = loadComparisons();
    const done = new Set(stored.map(row => `${row.scenario}|${row.arm}|${row.against}|${row.sample}`));
    const find = (scenario: string, arm: string, sample: number) =>
        samples.find(row => row.scenario === scenario && row.arm === arm && row.sample === sample);
    for (const scenario of selectedScenarios) {
        for (const arm of selectedArms) {
            if (arm.name === baseline) {
                continue;
            }
            for (let sample = 0; sample < samplesWanted; sample++) {
                const key = `${scenario.name}|${arm.name}|${baseline}|${sample}`;
                const left = find(scenario.name, baseline, sample);
                const right = find(scenario.name, arm.name, sample);
                if (!left || !right || done.has(key)) {
                    continue;
                }
                // The arm sits in A on even samples and in B on odd ones, so a side preference cancels out.
                const armFirst = sample % 2 === 0;
                const winner = await askPreference(
                    judgeContext(scenario),
                    armFirst ? right.content : left.content,
                    armFirst ? left.content : right.content
                );
                const armWon = winner === (armFirst ? "A" : "B");
                let result = "tie";
                if (winner !== "tie") {
                    result = armWon ? arm.name : baseline;
                }
                stored.push({
                    scenario: scenario.name,
                    arm: arm.name,
                    against: baseline,
                    sample,
                    winner: result
                });
                saveComparisons(stored);
                console.log(`${scenario.name} | ${arm.name} vs ${baseline} #${sample}: ${result}`);
            }
        }
    }
};

// --- Reporting ---

const cell = (rows: Sample[], key: string): string => {
    const values = rows.map(row => row.metrics[key]);
    if (values.every(value => typeof value === "boolean")) {
        return `${Math.round(100 * rate(values))}%`;
    }
    if (values.every(value => typeof value === "number")) {
        return mean(values).toFixed(2);
    }
    return values.map(value => String(value)).join("/");
};

const table = (scenario: string, samples: Sample[]): string => {
    const header = ["arm", "n", "words", "paragraphs", "thinking", "voice verdict", ...reportKeys];
    const lines = [`| ${header.join(" | ")} |`, `| ${header.map(() => "---").join(" | ")} |`];
    for (const arm of arms) {
        const rows = samples.filter(sample => sample.scenario === scenario && sample.arm === arm.name);
        if (rows.length === 0) {
            continue;
        }
        const words = rows.map(row => row.words);
        const voice = rows.filter(row => row.metrics["judge:thinking"] === "voice").length;
        const mixed = rows.filter(row => row.metrics["judge:thinking"] === "mixed").length;
        lines.push(
            `| ${[
                arm.name,
                String(rows.length),
                `${Math.round(mean(words))} ±${Math.round(sd(words))}`,
                mean(rows.map(row => row.paragraphs)).toFixed(1),
                String(Math.round(mean(rows.map(row => row.thinkingWords)))),
                `${voice}v ${mixed}m`,
                ...reportKeys.map(key => cell(rows, key))
            ].join(" | ")} |`
        );
    }
    return lines.join("\n");
};

const comparisonTable = (): string => {
    const rows = loadComparisons();
    if (rows.length === 0) {
        return "";
    }
    const lines = ["| arm | vs | n | arm wins | baseline wins | ties |", "| --- | --- | --- | --- | --- | --- |"];
    for (const arm of arms) {
        const mine = rows.filter(row => row.arm === arm.name);
        if (mine.length === 0) {
            continue;
        }
        const against = mine[0]!.against;
        lines.push(
            `| ${arm.name} | ${against} | ${mine.length} | ${mine.filter(row => row.winner === arm.name).length} | ` +
                `${mine.filter(row => row.winner === against).length} | ` +
                `${mine.filter(row => row.winner === "tie").length} |`
        );
    }
    return `### Blind A/B of the replies\n\n${lines.join("\n")}\n\n${pointOfViewSplit(rows)}`;
};

/**
 * The same comparisons split by whether the arm's reply was narrated in the first person and the baseline's was not.
 * The judge's question rewards that on its own, so a win rate is only about the writing within the second group.
 */
const pointOfViewSplit = (rows: ReturnType<typeof loadComparisons>): string => {
    const samples = loadSamples();
    const find = (scenario: string, arm: string, sample: number) =>
        samples.find(row => row.scenario === scenario && row.arm === arm && row.sample === sample);
    const groups = {differ: [] as boolean[], same: [] as boolean[]};
    for (const row of rows) {
        const arm = find(row.scenario, row.arm, row.sample);
        const baseline = find(row.scenario, row.against, row.sample);
        if (!arm || !baseline || baseline.metrics.replyFirstPerson === true) {
            continue;
        }
        groups[arm.metrics.replyFirstPerson === true ? "differ" : "same"].push(row.winner === row.arm);
    }
    const line = (label: string, values: boolean[]) =>
        `| ${label} | ${values.length} | ${values.filter(Boolean).length} | ${Math.round(100 * rate(values))}% |`;
    return [
        "Split by point of view, over every arm at once:",
        "",
        "| the arm's reply | n | arm wins | share |",
        "| --- | --- | --- | --- |",
        line("first person, baseline third", groups.differ),
        line("third person, as the baseline", groups.same),
        ""
    ].join("\n");
};

const report = (): string => {
    const samples = loadSamples();
    if (samples.length === 0) {
        return "No samples yet.\n";
    }
    const parts = ["# Thinking prefill experiment", ""];
    for (const arm of arms) {
        parts.push(`- **${arm.name}**: ${arm.prefill === "" ? (arm.snippets?.[0] ?? "no prefill") : arm.prefill}`);
    }
    parts.push("");
    for (const scenario of scenarios) {
        if (!samples.some(sample => sample.scenario === scenario.name)) {
            continue;
        }
        parts.push(`### ${scenario.name}`, "", table(scenario.name, samples), "");
    }
    parts.push(comparisonTable());
    const truncated = samples.filter(sample => sample.truncated).length;
    parts.push(`Truncated replies: ${truncated} of ${samples.length}.`, "");
    return parts.join("\n");
};

if (args.includes("--report")) {
    const text = report();
    fs.mkdirSync(resultsDir, {recursive: true});
    fs.writeFileSync(path.join(resultsDir, "report.md"), text);
    console.log(text);
} else if (args.includes("--compare")) {
    await compare();
} else if (args.includes("--recompute")) {
    // Rule-based metrics again over the stored replies, for when a detector was wrong. Judge verdicts are kept.
    const stored = loadSamples();
    for (const sample of stored) {
        const arm = arms.find(candidate => candidate.name === sample.arm);
        if (!arm) {
            continue;
        }
        const thinking = continuedThinking(sample.thinking, arm.prefill);
        sample.thinkingWords = countWords(thinking);
        sample.metrics = {
            ...metrics({content: sample.content, thinking: sample.thinking, truncated: sample.truncated}, thinking),
            "judge:thinking": sample.metrics["judge:thinking"] ?? "",
            "judge:quote": sample.metrics["judge:quote"] ?? ""
        };
    }
    saveSamples(stored);
    console.log(`Recomputed ${stored.length} samples`);
} else if (args.includes("--rejudge")) {
    // The voice verdict again over the stored thinking, for when the judge itself was wrong.
    const stored = loadSamples();
    for (const sample of stored) {
        const arm = arms.find(candidate => candidate.name === sample.arm);
        const scenario = scenarios.find(candidate => candidate.name === sample.scenario);
        if (!arm || !scenario) {
            continue;
        }
        const verdict = await askJudge(
            thinkingQuestion,
            ["analysis", "mixed", "voice"],
            `${judgeContext(scenario)}\n\nThe text below is a model's private reasoning before writing Perseus's turn.`,
            continuedThinking(sample.thinking, arm.prefill)
        );
        sample.metrics["judge:thinking"] = verdict.verdict;
        sample.metrics["judge:quote"] = verdict.quote;
        saveSamples(stored);
    }
    console.log(`Rejudged ${stored.length} samples`);
} else if (args.includes("--dump")) {
    const limit = Number(flag("limit") ?? "4");
    const rows = loadSamples()
        .filter(sample => !flag("scenario") || sample.scenario === flag("scenario"))
        .filter(sample => !flag("arm") || sample.arm === flag("arm"))
        .slice(0, limit);
    for (const row of rows) {
        const shown = Object.entries(row.metrics)
            .map(([key, value]) => `${key}=${String(value)}`)
            .join(" ");
        console.log(`=== ${row.scenario} | ${row.arm} #${row.sample}\n${shown}\n`);
        console.log(`--- thinking\n${row.thinking}\n--- reply\n${row.content}\n`);
    }
} else if (args.includes("--prompt")) {
    const arm = selectedArms[0]!;
    for (const scenario of selectedScenarios) {
        console.log(`--- ${scenario.name} | ${arm.name} ---`);
        for (const message of buildMessages(arm, scenario)) {
            console.log(
                `[${message.role}${message.reasoning_content ? " thinking" : ""}]\n${message.reasoning_content ?? message.content}\n`
            );
        }
    }
} else {
    await run();
    console.log("\nDone. Compare with --compare, report with --report.");
}
