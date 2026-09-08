import {ButtonBase, Dialog} from "@mui/material";
import {useState} from "react";

import {useDb} from "../../db/DatabaseProvider.ts";
import {StoredImage} from "../../images/StoredImage.tsx";

const maxWidth = 320;
const maxHeight = 240;

/** How much of the window the opened image may take. */
const viewFraction = 0.9;

/**
 * An image shown in a message at its own proportions, scaled down to fit a modest box. Clicking opens it as large as the
 * window allows. Nothing if the row is gone.
 */
export const MessageImage = ({imageId, testId}: {imageId: string; testId?: string}) => {
    const db = useDb("image");
    const [open, setOpen] = useState(false);
    const image = db.findOne(db.query.selectFrom("image").select(["width", "height"]).where("id", "=", imageId));
    if (!image) {
        return null;
    }
    const fit = (boxWidth: number, boxHeight: number, maxScale: number) => {
        const scale = Math.min(maxScale, boxWidth / image.width, boxHeight / image.height);
        return {width: Math.round(image.width * scale), height: Math.round(image.height * scale)};
    };
    const thumbnail = fit(maxWidth, maxHeight, 1);
    // Opened at most at its own pixels: on a scaled display a CSS pixel is more than one device pixel.
    const full = fit(window.innerWidth * viewFraction, window.innerHeight * viewFraction, 1 / window.devicePixelRatio);

    return (
        <>
            <ButtonBase
                onClick={() => setOpen(true)}
                sx={{alignSelf: "flex-start", borderRadius: 1}}
                data-testid={testId}
            >
                <StoredImage imageId={imageId} width={thumbnail.width} height={thumbnail.height} fit="contain" />
            </ButtonBase>
            {/* Sized by the image, not the theme's full-width default for dialogs. */}
            {open && (
                <Dialog
                    open
                    onClose={() => setOpen(false)}
                    maxWidth={false}
                    fullWidth={false}
                    onClick={() => setOpen(false)}
                >
                    <StoredImage imageId={imageId} width={full.width} height={full.height} fit="contain" />
                </Dialog>
            )}
        </>
    );
};
