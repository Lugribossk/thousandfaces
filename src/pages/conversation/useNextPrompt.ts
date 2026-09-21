import type {Selectable} from "kysely";

import type {Database} from "../../db/Database.ts";
import type {Conversation, DB, Message} from "../../db/schema.ts";
import {useDb} from "../../db/useDb.ts";
import {estimateImageTokens} from "../../llm/imageTokens.ts";
import {defaultCharsPerToken} from "../../llm/textTokens.ts";
import {useActiveModel} from "../../llm/useActiveModel.ts";
import {useLlm} from "../../llm/useLlm.ts";
import {type AssembledContext, assembleContext} from "../../prompt/assembleContext.ts";
import {type ContextFit, estimatePromptSize, fitInContext, type PromptSize} from "../../prompt/contextBudget.ts";
import {type PromptInputs, promptInputs} from "../../prompt/conversationPrompt.ts";
import {fallbackUserName, type MacroNames} from "../../prompt/macros.ts";
import {MessageTree} from "../../prompt/messageTree.ts";

/** What the next prompt is built from, for everything that shows or sizes it to agree on. */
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

const sourceTables = [
    "character",
    "characterImage",
    "characterLorebook",
    "conversation",
    "loreEntry",
    "memory",
    "message",
    "persona",
    "summary"
] as const satisfies readonly (keyof DB)[];
type SourceTable = (typeof sourceTables)[number];
const frozenTables: SourceTable[] = ["conversation"];

/** The conversation with its character's display fields, and who the two sides are called. */
export const readConversation = (db: Database<Pick<DB, "character" | "conversation" | "persona">>, id: string) => {
    const conversation = db.findUnique(
        db.query
            .selectFrom("conversation")
            .innerJoin("character", "character.id", "conversation.characterId")
            .selectAll("conversation")
            .select([
                "character.name as characterName",
                "character.subtitle as characterSubtitle",
                "character.avatarImageId as characterAvatarImageId"
            ])
            .where("conversation.id", "=", id)
    );
    // Read live, so renaming the persona applies to old conversations too; a deleted one shows as User without an image.
    const persona =
        conversation.personaId === null
            ? undefined
            : db.findOne(
                  db.query
                      .selectFrom("persona")
                      .select(["name", "avatarImageId"])
                      .where("id", "=", conversation.personaId)
              );
    const names: MacroNames = {char: conversation.characterName, user: persona?.name ?? fallbackUserName};
    return {conversation, persona, names};
};

/**
 * Reads what the next reply in the conversation would be built from. A streaming reply changes the message table many
 * times a second, and following that would re-render the ring, the banner and the dialogs on every flush for a size
 * that moves by a few tokens. So while a reply is generated only branch changes are followed, and everything is read
 * again once it is done.
 */
export const useNextPromptSource = (conversationId: string): NextPromptSource => {
    const busy = useLlm().generation !== undefined;
    const db = useDb(...(busy ? frozenTables : sourceTables));
    const {conversation, names} = readConversation(db, conversationId);
    const tree = new MessageTree(
        db.findAll(db.query.selectFrom("message").selectAll().where("conversationId", "=", conversationId))
    );
    return {
        conversation,
        names,
        path: tree.activePath(conversation.activeLeafId).map(entry => entry.message),
        inputs: promptInputs(db, conversation, conversation.activeLeafId ?? undefined)
    };
};

/**
 * What the next reply on the branch would send and how big it is, for the usage ring, the banner, the inspector and the
 * summarize dialog to agree on. Suspends until the active model is known, since the size depends on it. Only assembles
 * and counts, the database reads are in the source.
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
