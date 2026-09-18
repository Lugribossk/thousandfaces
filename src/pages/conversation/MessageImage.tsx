import {ButtonBase} from "@mui/material";
import React, {useState} from "react";

import {useDb} from "../../db/useDb.ts";
import {StoredImage} from "../../images/StoredImage.tsx";
import {ImageLightbox} from "../ImageLightbox.tsx";

const maxWidth = 320;
const maxHeight = 240;

/**
 * An image shown in a message at its own proportions, scaled down to fit a modest box. Clicking opens it as large as the
 * window allows. Nothing if the row is gone.
 */
export const MessageImage: React.FunctionComponent<{imageId: string; testId?: string}> = ({imageId, testId}) => {
    const db = useDb("image");
    const [open, setOpen] = useState(false);
    const image = db.findOne(db.query.selectFrom("image").select(["width", "height"]).where("id", "=", imageId));
    if (!image) {
        return null;
    }
    const scale = Math.min(1, maxWidth / image.width, maxHeight / image.height);

    return (
        <>
            <ButtonBase
                onClick={() => setOpen(true)}
                sx={{alignSelf: "flex-start", borderRadius: 1}}
                data-testid={testId}
            >
                <StoredImage
                    imageId={imageId}
                    width={Math.round(image.width * scale)}
                    height={Math.round(image.height * scale)}
                    fit="contain"
                />
            </ButtonBase>
            {open && (
                <ImageLightbox width={image.width} height={image.height} onClose={() => setOpen(false)}>
                    <StoredImage imageId={imageId} width="100%" height="100%" fit="contain" />
                </ImageLightbox>
            )}
        </>
    );
};
