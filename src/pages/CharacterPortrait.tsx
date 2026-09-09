import {Avatar} from "@mui/material";

import {useDb} from "../db/DatabaseProvider.ts";
import {StoredImage} from "../images/StoredImage.tsx";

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

/** A character image at the given width in its own proportions, so a portrait is seen whole, or its initial on a plate. */
export const CharacterPortrait = ({imageId, name, width, testId}: CharacterPortraitProps) => {
    const db = useDb("image");
    const image =
        imageId === null
            ? undefined
            : db.findOne(db.query.selectFrom("image").select(["width", "height"]).where("id", "=", imageId));

    if (image) {
        const height = Math.round(width * Math.min(image.height / image.width, maxAspect));
        return <StoredImage imageId={imageId!} width={width} height={height} align="top" testId={testId} />;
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
