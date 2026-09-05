import {Avatar as MuiAvatar} from "@mui/material";

import {StoredImage} from "../images/StoredImage.tsx";

export type AvatarProps = {
    imageId: string | null;
    /** Falls back to the first letter of this when there is no image. */
    name: string;
    size?: number;
    testId?: string;
};

/** A square character image cropped from the top, where the face usually is, or its initial on a colored square. */
export const Avatar = ({imageId, name, size = 40, testId}: AvatarProps) => {
    if (imageId !== null) {
        return <StoredImage imageId={imageId} width={size} height={size} align="top" testId={testId} />;
    }
    return (
        <MuiAvatar
            variant="square"
            data-testid={testId}
            sx={{width: size, height: size, fontSize: size * 0.45, bgcolor: "primary.main"}}
        >
            {name.trim().charAt(0).toUpperCase()}
        </MuiAvatar>
    );
};
