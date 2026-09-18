import {Stack, type StackProps, Typography, useTheme} from "@mui/material";
import React, {type DragEvent, useState} from "react";

type FileDropAreaProps = Omit<StackProps, "onDrop"> & {
    /** Shown over the content while files are dragged across. */
    hint: string;
    /** Gets the dropped files, read into memory. */
    onFiles: (files: {name: string; data: Uint8Array}[]) => void;
    /** Ignores drops, for when nothing could be done with the files right now. */
    disabled?: boolean;
};

/** A column that fills its space and takes files dropped anywhere on it, highlighting while they hover. */
export const FileDropArea: React.FunctionComponent<FileDropAreaProps> = ({
    hint,
    onFiles,
    disabled = false,
    sx,
    children,
    ...props
}) => {
    const theme = useTheme();
    const [dropping, setDropping] = useState(false);

    const hasFiles = (event: DragEvent<HTMLElement>) => !disabled && event.dataTransfer.types.includes("Files");
    const onDrop = async (event: DragEvent<HTMLElement>) => {
        event.preventDefault();
        setDropping(false);
        const files = await Promise.all(
            Array.from(event.dataTransfer.files).map(async file => ({
                name: file.name,
                data: new Uint8Array(await file.arrayBuffer())
            }))
        );
        onFiles(files);
    };

    return (
        <Stack
            {...props}
            onDragOver={event => {
                if (hasFiles(event)) {
                    event.preventDefault();
                    event.dataTransfer.dropEffect = "copy";
                    setDropping(true);
                }
            }}
            // Leaving for a child element fires this too, so only a leave to outside the area ends the highlight.
            onDragLeave={event => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                    setDropping(false);
                }
            }}
            onDrop={event => void onDrop(event)}
            sx={[{flexGrow: 1, minHeight: 0, position: "relative"}, ...(Array.isArray(sx) ? sx : [sx])]}
        >
            {dropping && (
                <Stack
                    sx={{
                        position: "absolute",
                        inset: 0,
                        zIndex: theme.zIndex.modal,
                        alignItems: "center",
                        justifyContent: "center",
                        bgcolor: "background.default",
                        opacity: 0.9,
                        outline: 2,
                        outlineStyle: "solid",
                        outlineColor: "primary.main",
                        outlineOffset: -2,
                        pointerEvents: "none"
                    }}
                    data-testid="drop-hint"
                >
                    <Typography color="primary">{hint}</Typography>
                </Stack>
            )}
            {children}
        </Stack>
    );
};
