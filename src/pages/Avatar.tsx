import {StoredImage} from "../images/StoredImage.tsx";
import {Typography} from "../ui/Typography.tsx";
import {useTheme} from "../ui/theme/ThemeProvider.tsx";
import {resolveSx} from "../ui/theme/sx.ts";

export type AvatarProps = {
    imageId: string | null;
    /** Falls back to the first letter of this when there is no image. */
    name: string;
    size?: number;
    testId?: string;
};

/** A square character image cropped from the top, where the face usually is, or its initial on a colored square. */
export const Avatar = ({imageId, name, size = 40, testId}: AvatarProps) => {
    const theme = useTheme();

    if (imageId !== null) {
        return <StoredImage imageId={imageId} width={size} height={size} align="top" testId={testId} />;
    }
    return (
        <div
            testId={testId}
            style={resolveSx(theme, {
                display: "flex",
                width: size,
                height: size,
                flexShrink: 0,
                alignItems: "center",
                justifyContent: "center",
                bgcolor: "primary.main"
            })}
        >
            <Typography color="primary.contrastText" style={{fontSize: size * 0.45, lineHeight: size * 0.45}}>
                {name.trim().charAt(0).toUpperCase()}
            </Typography>
        </div>
    );
};
