import {Dialog, type DialogProps, DialogTitle, IconButton, Stack, Typography} from "@mui/material";
import React from "react";

import {XIcon} from "./icons/Icons.tsx";

type DialogWithCloseProps = Omit<DialogProps, "open" | "title" | "onClose"> & {
    title: string;
    onClose: () => void;
    /** Keep the dialog open when the backdrop is clicked, for dialogs with edits that would be lost. */
    disableBackdropClose?: boolean;
    /** Goes on the dialog's paper. */
    testId?: string;
};

/** Mui's Dialog with a title row that has a close button, which every dialog in the app has. */
export const DialogWithClose: React.FunctionComponent<DialogWithCloseProps> = ({
    title,
    onClose,
    children,
    disableBackdropClose = false,
    testId,
    slotProps,
    ...props
}) => (
    <Dialog
        {...props}
        open
        onClose={(_event, reason) => {
            if (reason !== "backdropClick" || !disableBackdropClose) {
                onClose();
            }
        }}
        slotProps={{...slotProps, paper: testId ? ({"data-testid": testId} as object) : slotProps?.paper}}
    >
        <DialogTitle component="div" sx={{pb: 1}}>
            <Stack direction="row" spacing={1} sx={{alignItems: "center"}}>
                <Typography variant="h3" sx={{flexGrow: 1}}>
                    {title}
                </Typography>
                <IconButton onClick={onClose} size="small" data-testid="dialog-close">
                    <XIcon fontSize="small" />
                </IconButton>
            </Stack>
        </DialogTitle>
        {children}
    </Dialog>
);
