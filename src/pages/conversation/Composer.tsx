import {Alert, Box, IconButton, Stack, Tooltip} from "@mui/material";
import React, {type DragEvent, type ReactNode, Suspense, useEffect, useMemo, useState} from "react";
import {useTranslation} from "react-i18next";

import {readImageInfo} from "../../images/imageInfo.ts";
import {shrinkImage} from "../../images/shrinkImage.ts";
import {imageFileFilters} from "../../images/storeImageFile.ts";
import {useActiveModel} from "../../llm/useActiveModel.ts";
import {TextField} from "../../ui/form/TextField.tsx";
import {PaperclipIcon, SendIcon, SquareIcon, XIcon} from "../../ui/icons/Icons.tsx";

/** An image file picked or dropped to go with the message. */
export type Attachment = {name: string; data: Uint8Array};

/** The message input at the bottom of a conversation, with an optional image attached. Clears itself after sending. */
export const Composer: React.FunctionComponent<{
    onSend: (content: string, attachment: Attachment | undefined) => void;
    disabled?: boolean;
    placeholder?: string;
    /** Empty sends go through, for modes where an empty input means something, like a rewrite without a direction. */
    allowEmpty?: boolean;
    /** Replaces the send icon, e.g. the wand while a rewrite direction is expected. */
    sendIcon?: ReactNode;
    /** When set, a stop button replaces the send button and calls this. */
    onStop?: () => void;
}> = ({onSend, disabled = false, placeholder, allowEmpty = false, sendIcon, onStop}) => {
    const {t} = useTranslation();
    const [draft, setDraft] = useState("");
    const [attachment, setAttachment] = useState<Attachment | undefined>(undefined);
    const [unsupportedFile, setUnsupportedFile] = useState(false);
    const [dropping, setDropping] = useState(false);

    // The preview is an object URL of the bytes, released when the attachment changes or goes.
    const previewUrl = useMemo(
        () => attachment && URL.createObjectURL(new Blob([attachment.data as Uint8Array<ArrayBuffer>])),
        [attachment]
    );
    useEffect(() => {
        return () => {
            if (previewUrl) {
                URL.revokeObjectURL(previewUrl);
            }
        };
    }, [previewUrl]);

    const send = () => {
        const content = draft.trim();
        if ((content === "" && !allowEmpty) || disabled) {
            return;
        }
        onSend(content, attachment);
        setDraft("");
        setAttachment(undefined);
    };

    /** Large images are scaled down before anything else sees them, so the preview shows what the model gets. */
    const attach = async (name: string, data: Uint8Array) => {
        // A file with a valid header can still fail to decode when it is scaled down.
        const shrunk = readImageInfo(data) && (await shrinkImage(name, data).catch(() => undefined));
        setUnsupportedFile(!shrunk);
        if (shrunk) {
            setAttachment(shrunk);
        }
    };

    return (
        <Stack spacing={1} sx={{py: 2}}>
            {unsupportedFile && (
                <Alert severity="error" onClose={() => setUnsupportedFile(false)} data-testid="attachment-error">
                    {t("common.unsupportedImage")}
                </Alert>
            )}
            {attachment && (
                <Stack direction="row" spacing={1} sx={{alignItems: "center"}} data-testid="attachment-preview">
                    <Box
                        component="img"
                        src={previewUrl}
                        alt={attachment.name}
                        sx={{height: 64, maxWidth: 160, objectFit: "contain", borderRadius: 1}}
                    />
                    <Tooltip title={t("conversation.composer.removeImage")}>
                        <IconButton
                            size="small"
                            onClick={() => setAttachment(undefined)}
                            data-testid="remove-attachment"
                        >
                            <XIcon fontSize="inherit" />
                        </IconButton>
                    </Tooltip>
                </Stack>
            )}
            <Stack direction="row" spacing={1} sx={{alignItems: "flex-end"}}>
                <Suspense fallback={<ComposerField />}>
                    <AttachableComposerField
                        placeholder={placeholder ?? t("conversation.composer.placeholder")}
                        draft={draft}
                        setDraft={setDraft}
                        send={send}
                        attach={attach}
                        dropping={dropping}
                        setDropping={setDropping}
                        disabled={disabled}
                    />
                </Suspense>
                {onStop && (
                    <Tooltip title={t("conversation.composer.stop")}>
                        <IconButton onClick={onStop} data-testid="stop">
                            <SquareIcon />
                        </IconButton>
                    </Tooltip>
                )}
                {!onStop && (
                    <Tooltip title={t("conversation.composer.sendHint")}>
                        <span>
                            <IconButton
                                onClick={send}
                                disabled={(draft.trim() === "" && !allowEmpty) || disabled}
                                data-testid="send"
                            >
                                {sendIcon ?? <SendIcon />}
                            </IconButton>
                        </span>
                    </Tooltip>
                )}
            </Stack>
        </Stack>
    );
};

type FieldProps = {
    placeholder?: string;
    draft?: string;
    setDraft?: (draft: string) => void;
    send?: () => void;
    /** Present when images can be attached: the paperclip is enabled and files can be dropped on the field. */
    onFile?: (name: string, data: Uint8Array) => void;
    dropping?: boolean;
    setDropping?: (dropping: boolean) => void;
    disabled?: boolean;
};

/**
 * The text field with the paperclip next to it. Without onFile, attaching is off with a tooltip saying why, which is
 * also what shows while the active model is still being looked up.
 */
const ComposerField: React.FunctionComponent<FieldProps> = ({
    placeholder,
    draft = "",
    setDraft,
    send,
    onFile,
    dropping = false,
    setDropping,
    disabled = false
}) => {
    const {t} = useTranslation();
    const hasFiles = (event: DragEvent<HTMLElement>) => !!onFile && event.dataTransfer.types.includes("Files");
    const onDrop = async (event: DragEvent<HTMLElement>) => {
        event.preventDefault();
        setDropping?.(false);
        const file = event.dataTransfer.files[0];
        if (file) {
            onFile?.(file.name, new Uint8Array(await file.arrayBuffer()));
        }
    };
    const pick = async () => {
        const file = await window.files.openFile({title: t("conversation.composer.attach"), filters: imageFileFilters});
        if (file) {
            onFile?.(file.name, file.data);
        }
    };

    return (
        <>
            <Box
                onDragOver={event => {
                    if (hasFiles(event)) {
                        event.preventDefault();
                        event.dataTransfer.dropEffect = "copy";
                        setDropping?.(true);
                    }
                }}
                // Leaving for a child element fires this too, so only a leave to outside the field ends the highlight.
                onDragLeave={event => {
                    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                        setDropping?.(false);
                    }
                }}
                onDrop={event => void onDrop(event)}
                sx={{
                    flexGrow: 1,
                    borderRadius: 1,
                    ...(dropping ? {outline: 2, outlineStyle: "solid", outlineColor: "primary.main"} : {})
                }}
            >
                <TextField
                    placeholder={dropping ? t("conversation.composer.dropHint") : placeholder}
                    value={draft}
                    onChange={setDraft ?? (() => {})}
                    onSubmit={send}
                    multiline
                    minRows={1}
                    maxRows={6}
                    autoFocus
                    fullWidth
                    disabled={!setDraft}
                    testId="composer"
                />
            </Box>
            <Tooltip title={onFile ? t("conversation.composer.attach") : t("conversation.composer.cannotSeeImages")}>
                <span>
                    <IconButton onClick={() => void pick()} disabled={disabled || !onFile} data-testid="attach">
                        <PaperclipIcon />
                    </IconButton>
                </span>
            </Tooltip>
        </>
    );
};

/** The field once the active model is known, which decides whether attaching is on. Suspends until then. */
const AttachableComposerField: React.FunctionComponent<Omit<FieldProps, "onFile"> & {attach: FieldProps["onFile"]}> = ({
    attach,
    ...props
}) => {
    const active = useActiveModel();
    return <ComposerField {...props} onFile={active.acceptsImages ? attach : undefined} />;
};
