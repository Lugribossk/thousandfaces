// oxlint-disable no-console
/**
 * Runs the prompt snippet experiment against the llama.cpp server and reports it. The server has one slot, so
 * generations go one at a time; a run of everything is a few hundred of them. Results are written after every sample
 * and a rerun skips what is already there, so it can be stopped and resumed.
 *
 *   node test/experiments/snippets/run.ts [experiment...] [--samples=8]
 *   node test/experiments/snippets/run.ts --report [experiment...]
 *   node test/experiments/snippets/run.ts --prompt <experiment> [--arm=<name>]   prints the prompt without calling
 */
import fs from "node:fs";
import path from "node:path";

import {experiments} from "./experiments.ts";
import type {Experiment} from "./experiments.ts";
import {
    askJudge,
    buildMessages,
    countParagraphs,
    countWords,
    generate,
    loadSamples,
    resultsDir,
    saveSamples
} from "./harness.ts";
import type {Arm, Sample, Scenario} from "./harness.ts";

const args = process.argv.slice(2);
const flag = (name: string) =>
    args
        .find(argument => argument.startsWith(`--${name}=`))
        ?.split("=")
        .slice(1)
        .join("=");
const samplesWanted = Number(flag("samples") ?? "8");
const names = args.filter(argument => !argument.startsWith("--"));
const selected = names.length === 0 ? experiments : experiments.filter(experiment => names.includes(experiment.name));
if (selected.length === 0) {
    throw new Error(`No experiment matches ${names.join(", ")}. Known: ${experiments.map(e => e.name).join(", ")}`);
}

const mean = (values: number[]) => (values.length === 0 ? 0 : values.reduce((sum, v) => sum + v, 0) / values.length);
const sd = (values: number[]) => {
    const average = mean(values);
    return Math.sqrt(mean(values.map(value => (value - average) ** 2)));
};
const rate = (values: boolean[]) => (values.length === 0 ? 0 : values.filter(Boolean).length / values.length);

const judgeContext = (scenario: Scenario) =>
    "In this roleplay the model writes Perseus and the user writes Danaë. Danaë's last message was:\n" +
    `"""\n${scenario.userMessage.trim()}\n"""`;

const runSample = async (experiment: Experiment, scenario: Scenario, arm: Arm, index: number): Promise<Sample> => {
    const reply = await generate(arm, scenario);
    const metrics: Record<string, number | boolean | string> = {
        ...experiment.metrics?.(reply, scenario, arm)
    };
    for (const judge of experiment.judges ?? []) {
        if (judge.scenarios && !judge.scenarios.includes(scenario.name)) {
            continue;
        }
        const verdict = await askJudge(judge.question, judge.options, judgeContext(scenario), reply.content);
        metrics[`judge:${judge.key}`] = verdict.verdict;
        metrics[`judge:${judge.key}:quote`] = verdict.quote;
    }
    return {
        experiment: experiment.name,
        scenario: scenario.name,
        arm: arm.name,
        sample: index,
        words: countWords(reply.content),
        paragraphs: countParagraphs(reply.content),
        thinkingWords: countWords(reply.thinking),
        metrics,
        content: reply.content,
        thinking: reply.thinking
    };
};

const run = async (experiment: Experiment) => {
    const stored = loadSamples(experiment.name);
    const done = new Set(stored.map(sample => `${sample.scenario}|${sample.arm}|${sample.sample}`));
    const wanted = experiment.samples ?? samplesWanted;
    const total = wanted * experiment.scenarios.length * experiment.arms.length;
    console.log(`\n=== ${experiment.name}: ${total} samples (${stored.length} already stored) ===`);
    let index = 0;
    for (let sample = 0; sample < wanted; sample++) {
        for (const scenario of experiment.scenarios) {
            for (const arm of experiment.arms) {
                index++;
                const key = `${scenario.name}|${arm.name}|${sample}`;
                if (done.has(key)) {
                    continue;
                }
                const started = Date.now();
                const result = await runSample(experiment, scenario, arm, sample);
                stored.push(result);
                saveSamples(experiment.name, stored);
                const judged = Object.entries(result.metrics)
                    .filter(([name]) => name.startsWith("judge:") && !name.endsWith(":quote"))
                    .map(([name, value]) => `${name.slice(6)}=${String(value)}`)
                    .join(" ");
                console.log(
                    `[${index}/${total}] ${scenario.name} | ${arm.name} #${sample}: ${result.words}w ` +
                        `${result.paragraphs}p think ${result.thinkingWords}w ${judged} ` +
                        `(${Math.round((Date.now() - started) / 1000)}s)`
                );
            }
        }
    }
};

// --- Reporting ---

const cell = (rows: Sample[], key: string): string => {
    if (key.endsWith(":top")) {
        const field = key.slice(0, -4);
        const counts = new Map<string, number>();
        for (const row of rows) {
            const value = String(row.metrics[field] ?? "");
            counts.set(value, (counts.get(value) ?? 0) + 1);
        }
        const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
        return top ? `${top[0]} ${top[1]}/${rows.length}` : "-";
    }
    if (key.startsWith("judge:") && key.includes("=")) {
        const [name, value] = key.split("=") as [string, string];
        if (!rows.some(row => name in row.metrics)) {
            return "-";
        }
        return `${Math.round(100 * rate(rows.map(row => row.metrics[name] === value)))}%`;
    }
    const values = rows.map(row => row.metrics[key]);
    if (values.every(value => typeof value === "boolean")) {
        return `${Math.round(100 * rate(values))}%`;
    }
    if (values.every(value => typeof value === "number")) {
        return mean(values).toFixed(2);
    }
    return values.map(value => String(value)).join("/");
};

const table = (experiment: Experiment, scenario: string, samples: Sample[]): string => {
    // Point of view and tense drift with any wording change, so they are columns on every table.
    const keys = [...experiment.report];
    for (const side of ["firstPerson", "presentTense"]) {
        if (!keys.includes(side)) {
            keys.push(side);
        }
    }
    const header = ["arm", "n", "words", "paragraphs", "thinking", ...keys];
    const lines = [`| ${header.join(" | ")} |`, `| ${header.map(() => "---").join(" | ")} |`];
    for (const arm of experiment.arms) {
        const rows = samples.filter(sample => sample.scenario === scenario && sample.arm === arm.name);
        if (rows.length === 0) {
            continue;
        }
        const words = rows.map(row => row.words);
        lines.push(
            `| ${[
                arm.name,
                String(rows.length),
                `${Math.round(mean(words))} ±${Math.round(sd(words))}`,
                mean(rows.map(row => row.paragraphs)).toFixed(1),
                String(Math.round(mean(rows.map(row => row.thinkingWords)))),
                ...keys.map(key => cell(rows, key))
            ].join(" | ")} |`
        );
    }
    return lines.join("\n");
};

const positive = (sample: Sample, key: string): boolean | undefined => {
    if (key.startsWith("judge:") && key.includes("=")) {
        const [name, value] = key.split("=") as [string, string];
        return sample.metrics[name] === value;
    }
    const value = sample.metrics[key];
    return typeof value === "boolean" ? value : undefined;
};

const excerpt = (text: string) => text.trim().replace(/\s+/g, " ").slice(0, 700);

const report = (experiment: Experiment): string => {
    const samples = loadSamples(experiment.name);
    if (samples.length === 0) {
        return `## ${experiment.name}\n\nNo samples yet.\n`;
    }
    const parts = [`## ${experiment.name}`, "", `Claim: ${experiment.claim}`, ""];
    for (const scenario of experiment.scenarios) {
        if (!samples.some(sample => sample.scenario === scenario.name)) {
            continue;
        }
        parts.push(`### ${scenario.name}`, "", table(experiment, scenario.name, samples), "");
    }
    const key = experiment.report.find(name => samples.some(sample => positive(sample, name) !== undefined));
    if (key) {
        const failing = samples.find(sample => positive(sample, key) === true);
        const passing = samples.find(sample => positive(sample, key) === false);
        if (failing) {
            parts.push(`Failing (${key}, ${failing.arm}, ${failing.scenario}): ${excerpt(failing.content)}`, "");
        }
        if (passing) {
            parts.push(`Passing (${key}, ${passing.arm}, ${passing.scenario}): ${excerpt(passing.content)}`, "");
        }
    }
    return parts.join("\n");
};

if (args.includes("--report")) {
    const text = selected.map(report).join("\n");
    fs.mkdirSync(resultsDir, {recursive: true});
    fs.writeFileSync(path.join(resultsDir, "report.md"), text);
    console.log(text);
} else if (args.includes("--recompute")) {
    // Rule-based metrics again over the stored replies, for when a detector was wrong. Judge verdicts are kept.
    for (const experiment of selected) {
        const stored = loadSamples(experiment.name);
        for (const sample of stored) {
            const scenario = experiment.scenarios.find(candidate => candidate.name === sample.scenario);
            const arm = experiment.arms.find(candidate => candidate.name === sample.arm);
            if (!scenario || !arm) {
                continue;
            }
            const judged = Object.entries(sample.metrics).filter(([key]) => key.startsWith("judge:"));
            const reply = {content: sample.content, thinking: sample.thinking};
            sample.metrics = {
                ...experiment.metrics?.(reply, scenario, arm),
                ...Object.fromEntries(judged)
            };
        }
        saveSamples(experiment.name, stored);
        console.log(`${experiment.name}: recomputed ${stored.length} samples`);
    }
} else if (args.includes("--dump")) {
    // Stored replies with their metrics and the judge's quote, for hand-checking verdicts.
    const limit = Number(flag("limit") ?? "8");
    for (const experiment of selected) {
        const rows = loadSamples(experiment.name)
            .filter(sample => !flag("scenario") || sample.scenario === flag("scenario"))
            .filter(sample => !flag("arm") || sample.arm === flag("arm"))
            .slice(0, limit);
        for (const row of rows) {
            const metrics = Object.entries(row.metrics)
                .filter(([key]) => !key.endsWith(":quote"))
                .map(([key, value]) => `${key}=${String(value)}`)
                .join(" ");
            const quotes = Object.entries(row.metrics)
                .filter(([key]) => key.endsWith(":quote"))
                .map(([key, value]) => `${key} ${String(value)}`)
                .join(" | ");
            console.log(`=== ${row.scenario} | ${row.arm} #${row.sample}\n${metrics}\n${quotes}\n${row.content}\n`);
        }
    }
} else if (args.includes("--prompt")) {
    const experiment = selected[0]!;
    const arm = experiment.arms.find(candidate => candidate.name === flag("arm")) ?? experiment.arms[0]!;
    for (const scenario of experiment.scenarios) {
        console.log(`--- ${experiment.name} | ${scenario.name} | ${arm.name} ---`);
        for (const message of buildMessages(arm, scenario)) {
            console.log(`[${message.role}]\n${message.content}\n`);
        }
    }
} else {
    for (const experiment of selected) {
        await run(experiment);
    }
    console.log("\nDone. Report with --report.");
}
