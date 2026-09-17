import {Dialog} from "@mui/material";
import React from "react";

import {StoredImage} from "../images/StoredImage.tsx";

/** How much of the window the opened image may take. */
const viewFraction = 0.9;

/** An image as large as the window allows, closed by clicking anywhere. Sized by the image, not the dialog default. */
export const ImageLightbox: React.FunctionComponent<{
    imageId: string;
    /** The image's own pixels, which it is never scaled beyond. */
    width: number;
    height: number;
    onClose: () => void;
}> = ({imageId, width, height, onClose}) => {
    // Opened at most at its own pixels: on a scaled display a CSS pixel is more than one device pixel.
    const scale = Math.min(
        1 / window.devicePixelRatio,
        (window.innerWidth * viewFraction) / width,
        (window.innerHeight * viewFraction) / height
    );
    return (
        <Dialog open onClose={onClose} maxWidth={false} fullWidth={false} onClick={onClose} data-testid="lightbox">
            <StoredImage
                imageId={imageId}
                width={Math.round(width * scale)}
                height={Math.round(height * scale)}
                fit="contain"
            />
        </Dialog>
    );
};
