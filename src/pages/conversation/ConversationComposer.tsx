import {Alert, Button} from "@mui/material";
import type {Selectable} from "kysely";

import {dbNow} from "../../data/timestamps.ts";
import {useDb} from "../../db/DatabaseProvider.ts";
import type {Message} from "../../db/schema.ts";
import {storeImageFile} from "../../images/storeImageFile.ts";
import {useLlm} from "../../llm/LlmProvider.ts";
import {WandSparklesIcon} from "../../ui/icons/Icons.tsx";

import {type Attachment, Composer} from "./Composer.tsx";

/** The composer at the bottom of a conversation, sending a new message or, in rewrite mode, a direction for a reply. */
export const ConversationComposer = ({
    conversationId,
    parentId,
    characterName,
    rewrite,
    onCancelRewrite
}: {
    conversationId: string;
    parentId: string | null;
    /** Who the rewrite direction is about, for the banner and placeholder. */
    characterName: string;
    /** The message the next send rewrites, or null for normal chatting. */
    rewrite: Selectable<Message> | null;
    onCancelRewrite: () => void;
}) => {
    const db = useDb("conversation", "image", "message");
    const llm = useLlm();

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

    return (
        <>
            {rewrite && (
                <Alert
                    severity="info"
                    square
                    action={
                        <Button color="inherit" size="small" onClick={onCancelRewrite} data-testid="cancel-rewrite">
                            Cancel
                        </Button>
                    }
                    data-testid="rewrite-banner"
                >
                    {`Rewriting ${characterName}'s reply. Describe the change and send, or send empty for a different approach. Esc cancels.`}
                </Alert>
            )}
            <Composer
                onSend={rewrite ? sendRewrite : send}
                disabled={busy}
                allowEmpty={!!rewrite}
                sendIcon={rewrite ? <WandSparklesIcon /> : undefined}
                placeholder={
                    rewrite
                        ? `e.g. "more terse", "he refuses first" - empty for a different approach`
                        : busy && !generatingHere
                          ? "A reply is being generated elsewhere"
                          : undefined
                }
                onStop={generatingHere ? () => llm.stop() : undefined}
            />
        </>
    );
};
