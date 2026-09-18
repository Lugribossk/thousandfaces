import {Box, Dialog} from "@mui/material";
import React, {type ReactNode} from "react";

/** How much of the window the opened image may take. */
const viewFraction = 0.9;

/** An image as large as the window allows, closed by clicking anywhere. Sized by the image, not the dialog default. */
export const ImageLightbox: React.FunctionComponent<{
    /** The image's own pixels, which it is never scaled beyond. */
    width: number;
    height: number;
    children: ReactNode;
    onClose: () => void;
}> = ({width, height, children, onClose}) => {
    // Opened at most at its own pixels: on a scaled display a CSS pixel is more than one device pixel.
    const scale = Math.min(
        1 / window.devicePixelRatio,
        (window.innerWidth * viewFraction) / width,
        (window.innerHeight * viewFraction) / height
    );
    return (
        <Dialog open onClose={onClose} maxWidth={false} fullWidth={false} onClick={onClose} data-testid="lightbox">
            <Box sx={{display: "flex", width: Math.round(width * scale), height: Math.round(height * scale)}}>
                {children}
            </Box>
        </Dialog>
    );
};
