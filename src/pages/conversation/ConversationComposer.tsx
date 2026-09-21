import {Alert, Button} from "@mui/material";
import type {Selectable} from "kysely";
import React from "react";
import {useTranslation} from "react-i18next";

import {dbNow} from "../../data/timestamps.ts";
import type {Message} from "../../db/schema.ts";
import {useDb} from "../../db/useDb.ts";
import {storeImageFile} from "../../images/storeImageFile.ts";
import {useLlm} from "../../llm/useLlm.ts";
import {WandSparklesIcon} from "../../ui/icons/Icons.tsx";

import {type Attachment, Composer} from "./Composer.tsx";

/** The composer at the bottom of a conversation, sending a new message or, in rewrite mode, a direction for a reply. */
export const ConversationComposer: React.FunctionComponent<{
    conversationId: string;
    parentId: string | null;
    /** Who the rewrite direction is about, for the banner and placeholder. */
    characterName: string;
    /** The message the next send rewrites, or null for normal chatting. */
    rewrite: Selectable<Message> | null;
    onCancelRewrite: () => void;
}> = ({conversationId, parentId, characterName, rewrite, onCancelRewrite}) => {
    // Only writes, so no table subscription: following the message table would re-render the field on every streamed
    // chunk.
    const db = useDb();
    const llm = useLlm();
    const {t} = useTranslation();

    // Only one reply is generated at a time, also across conversations.
    const busy = llm.generation !== undefined;
    const generatingHere = llm.generation?.conversationId === conversationId;

    /** Adds the message as a reply to the end of the active branch and starts generating the answer. */
    const send = (content: string, attachment: Attachment | undefined) => {
        using tx = db.transaction();
        const attachmentImageId = attachment ? storeImageFile(db, attachment.name, attachment.data) : null;
        const {id} = db.run(
            db.query
                .insertInto("message")
                .values({conversationId, role: "user", parentId, content, attachmentImageId, completedAt: dbNow})
                .returning("id")
        );
        db.run(db.query.updateTable("conversation").set({activeLeafId: id}).where("id", "=", conversationId));
        tx.commit();
        void llm.reply(id);
    };

    /** An empty direction is the super-regenerate: another take, deliberately unlike the draft. */
    const sendRewrite = (content: string) => {
        onCancelRewrite();
        void llm.rewrite(rewrite!.id, content);
    };

    let placeholder: string | undefined;
    if (rewrite) {
        placeholder = t("conversation.rewrite.placeholder");
    } else if (busy && !generatingHere) {
        placeholder = t("conversation.composer.busyElsewhere");
    }

    return (
        <>
            {rewrite && (
                <Alert
                    severity="info"
                    square
                    action={
                        <Button color="inherit" size="small" onClick={onCancelRewrite} data-testid="cancel-rewrite">
                            {t("common.cancel")}
                        </Button>
                    }
                    data-testid="rewrite-banner"
                >
                    {t("conversation.rewrite.banner", {name: characterName})}
                </Alert>
            )}
            <Composer
                onSend={rewrite ? sendRewrite : send}
                disabled={busy}
                allowEmpty={!!rewrite}
                sendIcon={rewrite ? <WandSparklesIcon /> : undefined}
                placeholder={placeholder}
                onStop={generatingHere ? () => llm.stop() : undefined}
            />
        </>
    );
};
