import {Avatar, ButtonBase} from "@mui/material";
import {useState} from "react";

import {useDb} from "../db/DatabaseProvider.ts";
import {StoredImage} from "../images/StoredImage.tsx";

import {ImageLightbox} from "./ImageLightbox.tsx";

/** Taller images than 3:5 are cropped from the top rather than running down the whole sidebar. */
const maxAspect = 5 / 3;
/** The plate for a character without an image has the 2:3 of a typical portrait. */
const plateAspect = 3 / 2;

type CharacterPortraitProps = {
    imageId: string | null;
    /** Falls back to the first letter of this when there is no image. */
    name: string;
    width: number;
    testId?: string;
};

/**
 * A character image at the given width in its own proportions, so a portrait is seen whole, or its initial on a plate.
 * Clicking the image opens it as large as the window allows, which also shows what a crop left out.
 */
export const CharacterPortrait = ({imageId, name, width, testId}: CharacterPortraitProps) => {
    const db = useDb("image");
    const [open, setOpen] = useState(false);
    const image =
        imageId === null
            ? undefined
            : db.findOne(db.query.selectFrom("image").select(["width", "height"]).where("id", "=", imageId));

    if (image) {
        const height = Math.round(width * Math.min(image.height / image.width, maxAspect));
        return (
            <>
                <ButtonBase onClick={() => setOpen(true)} sx={{display: "block"}} data-testid={testId}>
                    <StoredImage imageId={imageId!} width={width} height={height} align="top" />
                </ButtonBase>
                {open && (
                    <ImageLightbox
                        imageId={imageId!}
                        width={image.width}
                        height={image.height}
                        onClose={() => setOpen(false)}
                    />
                )}
            </>
        );
    }
    return (
        <Avatar
            variant="square"
            data-testid={testId}
            sx={{width, height: Math.round(width * plateAspect), fontSize: width * 0.4, bgcolor: "primary.main"}}
        >
            {name.trim().charAt(0).toUpperCase()}
        </Avatar>
    );
};
