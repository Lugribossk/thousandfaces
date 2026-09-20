import type {Selectable} from "kysely";

import type {Conversation, Message} from "../../db/schema.ts";
import {useDb} from "../../db/useDb.ts";
import {estimateImageTokens} from "../../llm/imageTokens.ts";
import {defaultCharsPerToken} from "../../llm/textTokens.ts";
import {useActiveModel} from "../../llm/useActiveModel.ts";
import {type AssembledContext, assembleContext} from "../../prompt/assembleContext.ts";
import {type ContextFit, estimatePromptSize, fitInContext, type PromptSize} from "../../prompt/contextBudget.ts";
import type {PromptInputs} from "../../prompt/conversationPrompt.ts";
import type {MacroNames} from "../../prompt/macros.ts";

/** What the next prompt is built from, gathered once by the page and handed to everything that shows or sizes it. */
export type NextPromptSource = {
    conversation: Selectable<Conversation>;
    /** The character's and the persona's names, which the macros resolve to. */
    names: MacroNames;
    /** The active branch, whose end the next reply answers. */
    path: Selectable<Message>[];
    inputs: PromptInputs;
};

export type NextPrompt = {
    assembled: AssembledContext;
    size: PromptSize;
    /** Undefined when the model's context size is not known. */
    fit: ContextFit | undefined;
    contextWindow: number | undefined;
    charsPerToken: number;
    /** How many replies of the model the ratio was measured on, 0 for the default. */
    calibrationSamples: number;
    imageTokens: (imageId: string) => number;
};

/**
 * What the next reply on the branch would send and how big it is, for the usage ring, the banner, the inspector and the
 * summarize dialog to agree on. Suspends until the active model is known, since the size depends on it. Only assembles
 * and counts, the database reads are in the inputs.
 */
export const useNextPrompt = ({conversation, names, path, inputs}: NextPromptSource): NextPrompt => {
    const db = useDb("image", "tokenCalibration");
    const active = useActiveModel();

    // The same shaping as the generator's, see Llm.generate, so the inspector shows what would actually be sent.
    const assembled = assembleContext({
        conversation,
        characterName: names.char,
        userName: names.user,
        chain: path,
        ...inputs,
        canSeeImages: active.acceptsImages ?? false,
        reminderAsSystem: active.features?.systemInHistory ?? false,
        withThinkingPrefill: (active.features?.thinkingPrefill ?? false) && active.connection?.thinking === 1
    });

    const calibration = active.modelId
        ? db.findOne(db.query.selectFrom("tokenCalibration").selectAll().where("model", "=", active.modelId))
        : undefined;
    const charsPerToken = calibration?.charsPerToken ?? defaultCharsPerToken;
    const imageTokens = (imageId: string): number => {
        const image = db.findOne(db.query.selectFrom("image").select(["width", "height"]).where("id", "=", imageId));
        return image ? estimateImageTokens(active.modelId ?? "", image.width, image.height) : 0;
    };
    const size = estimatePromptSize(assembled, charsPerToken, imageTokens);
    return {
        assembled,
        size,
        fit: active.contextWindow ? fitInContext(size.total, active.contextWindow) : undefined,
        contextWindow: active.contextWindow,
        charsPerToken,
        calibrationSamples: calibration?.samples ?? 0,
        imageTokens
    };
};
