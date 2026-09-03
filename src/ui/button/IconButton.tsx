import {LoadingIndicator} from "../LoadingIndicator.tsx";
import {useTheme} from "../theme/ThemeProvider.tsx";

import {ButtonBase, type ButtonBaseProps} from "./ButtonBase.tsx";

export type IconButtonProps = Omit<ButtonBaseProps, "hover" | "active">;

// The default size of the icons in Icons.tsx, so the button keeps its size while loading.
const iconSize = 24;

/** A round button around a single icon from Icons.tsx. */
export const IconButton = ({children, loading = false, style, ...baseProps}: IconButtonProps) => {
    const theme = useTheme();

    return (
        <ButtonBase
            {...baseProps}
            loading={loading}
            hover={{bgcolor: "action.hover"}}
            active={{bgcolor: "action.focus"}}
            style={{alignSelf: "flex-start", justifyContent: "center", p: 1, borderRadius: 999, ...style}}
        >
            {loading && (
                <LoadingIndicator
                    size={4}
                    color={theme.palette.text.primary}
                    style={{flexGrow: 0, gap: 0.25, width: iconSize, height: iconSize}}
                />
            )}
            {!loading && children}
        </ButtonBase>
    );
};
