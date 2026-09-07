import {CircularProgress, DialogContent, Stack, Typography} from "@mui/material";
import type {Selectable} from "kysely";
import {Suspense, use} from "react";

import type {MacroNames} from "../data/macros.ts";
import {useDb} from "../db/DatabaseProvider.ts";
import type {Conversation, Message} from "../db/schema.ts";
import {useLlm} from "../llm/LlmProvider.ts";
import {assembleContext, type PromptMessage} from "../llm/assembleContext.ts";
import {estimateImageTokens} from "../llm/imageTokens.ts";
import {characterLore} from "../llm/lore.ts";
import {activeMemories} from "../llm/memories.ts";
import {estimateTextTokens} from "../llm/textTokens.ts";
import {DialogWithClose} from "../ui/DialogWithClose.tsx";
import {ScrollArea} from "../ui/ScrollArea.tsx";

/** Rounds to thousands above that, e.g. 12.3k, since the exact count changes on every reply. */
const formatTokens = (tokens: number): string =>
    tokens < 1000 ? String(tokens) : `${(tokens / 1000).toFixed(tokens < 10000 ? 1 : 0)}k`;

/** A section caption with what the part costs, left and right. */
const PartCaption = ({label, tokens}: {label: string; tokens: number}) => (
    <Stack direction="row" spacing={1} sx={{alignItems: "center"}}>
        <Typography variant="caption" color="text.secondary" sx={{flexGrow: 1}}>
            {label}
        </Typography>
        <Typography variant="caption" color="text.secondary">
            {`~${formatTokens(tokens)}`}
        </Typography>
    </Stack>
);

/** The part's text as the model reads it, which is user content, so selectable but never rendered as HTML. */
const PartText = ({text}: {text: string}) => (
    <Typography variant="body2" component="div" sx={{whiteSpace: "pre-wrap", userSelect: "text"}}>
        {text}
    </Typography>
);

const messageLabel = (message: PromptMessage, names: MacroNames): string =>
    message.role === "user" ? names.user : names.char;

const InspectorContent = ({
    conversation,
    names,
    path
}: {
    conversation: Selectable<Conversation>;
    names: MacroNames;
    path: Selectable<Message>[];
}) => {
    const db = useDb("characterImage", "characterLorebook", "conversation", "image", "loreEntry", "memory", "message");
    const llm = useLlm();
    const active = use(llm.activeModel());

    // Memories apply when their source is on the active branch, so without an active leaf none do.
    const memories = conversation.activeLeafId
        ? activeMemories(db, conversation.characterId, conversation.id, conversation.activeLeafId).map(
              memory => memory.content
          )
        : [];
    const imageKeywords = db
        .findAll(
            db.query
                .selectFrom("characterImage")
                .select("keyword")
                .where("characterId", "=", conversation.characterId)
                .orderBy("createdAt")
        )
        .map(image => image.keyword.trim());
    const assembled = assembleContext({
        conversation,
        characterName: names.char,
        userName: names.user,
        chain: path,
        lore: characterLore(db, conversation.characterId),
        memories,
        imageKeywords,
        canSeeImages: active.acceptsImages ?? false
    });

    // Per-model image token estimates for the attachments that go as pixels, which the text estimate leaves out.
    const sentImageIds = assembled.messages.flatMap(message => (message.imageId ? [message.imageId] : []));
    const imageTokens = new Map(
        sentImageIds.length === 0
            ? []
            : db
                  .findAll(
                      db.query.selectFrom("image").select(["id", "width", "height"]).where("id", "in", sentImageIds)
                  )
                  .map(
                      image => [image.id, estimateImageTokens(active.modelId ?? "", image.width, image.height)] as const
                  )
    );
    const messageTokens = (message: PromptMessage): number =>
        estimateTextTokens(message.text) + (message.imageId ? (imageTokens.get(message.imageId) ?? 0) : 0);
    const toolTokens = estimateTextTokens(JSON.stringify(assembled.tools));
    const total =
        assembled.systemParts.reduce((sum, part) => sum + estimateTextTokens(part.text), 0) +
        assembled.messages.reduce((sum, message) => sum + messageTokens(message), 0) +
        toolTokens;

    return (
        <ScrollArea spacing={2} sx={{maxHeight: "60vh"}} data-testid="prompt-inspector-content">
            <Typography variant="caption" color="text.secondary">
                {active.contextWindow
                    ? `What the next reply would send, about ${formatTokens(total)} of ${formatTokens(active.contextWindow)} tokens.`
                    : `What the next reply would send, about ${formatTokens(total)} tokens.`}
            </Typography>
            {assembled.systemParts.map((part, index) => (
                <Stack key={index} spacing={0.5}>
                    <PartCaption label={part.label} tokens={estimateTextTokens(part.text)} />
                    <PartText text={part.text} />
                </Stack>
            ))}
            {assembled.messages.map((message, index) => (
                <Stack key={index} spacing={0.5}>
                    <PartCaption label={messageLabel(message, names)} tokens={messageTokens(message)} />
                    <PartText text={message.text} />
                    {message.imageId && (
                        <Typography variant="caption" color="text.secondary">
                            {`With an image, about ${formatTokens(imageTokens.get(message.imageId) ?? 0)} tokens.`}
                        </Typography>
                    )}
                </Stack>
            ))}
            <Stack spacing={0.5}>
                <PartCaption
                    label={assembled.tools.length === 1 ? "Tool" : `Tools (${assembled.tools.length})`}
                    tokens={toolTokens}
                />
                {assembled.tools.map(tool => (
                    <Typography key={tool.name} variant="body2">
                        {`${tool.name}: ${tool.description}`}
                    </Typography>
                ))}
            </Stack>
            <Typography variant="caption" color="text.secondary">
                Counts are estimates from the text length, not what the provider reports.
            </Typography>
        </ScrollArea>
    );
};

/** What the next reply would send the model: the system prompt's parts, the active branch and the tools. */
export const PromptInspectorDialog = ({
    conversation,
    names,
    path,
    onClose
}: {
    conversation: Selectable<Conversation>;
    /** The character's and the persona's names, which the macros resolve to. */
    names: MacroNames;
    /** The active branch, whose end the next reply answers. */
    path: Selectable<Message>[];
    onClose: () => void;
}) => (
    <DialogWithClose title="Next prompt" onClose={onClose} fullWidth maxWidth="sm" testId="prompt-inspector">
        <DialogContent sx={{display: "flex"}}>
            {/* The model is only needed for the image decision and the context size; errors leave both out. */}
            <Suspense fallback={<CircularProgress sx={{m: "auto"}} />}>
                <InspectorContent conversation={conversation} names={names} path={path} />
            </Suspense>
        </DialogContent>
    </DialogWithClose>
);
