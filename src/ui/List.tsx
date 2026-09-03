import type {ReactNode} from "react";

import {Typography} from "./Typography.tsx";
import {ButtonBase, type ButtonBaseProps} from "./button/ButtonBase.tsx";
import {useTheme} from "./theme/ThemeProvider.tsx";
import {resolveSx, type Sx} from "./theme/sx.ts";

export type ListProps = {
    children: ReactNode;
    style?: Sx;
    testId?: string;
};

/** A column of ListItemButtons. */
export const List = ({children, style, testId}: ListProps) => {
    const theme = useTheme();

    return (
        <div testId={testId} style={resolveSx(theme, {display: "flex", flexDirection: "column", gap: 0.5, ...style})}>
            {children}
        </div>
    );
};

export type ListItemButtonProps = Omit<ButtonBaseProps, "hover" | "active" | "loading"> & {
    /** A string renders as body Typography clipped to one line; pass a node to take over. */
    children: ReactNode;
    /** A string renders as a caption below the primary text, clipped to one line; pass a node to take over. */
    secondary?: ReactNode;
    /** Shown before the text, e.g. an icon. */
    icon?: ReactNode;
    selected?: boolean;
};

const singleLine: Sx = {whiteSpace: "nowrap", textOverflow: "ellipsis"};

/** A clickable row in a List, highlighted while selected. */
export const ListItemButton = ({
    children,
    secondary,
    icon,
    selected = false,
    style,
    ...baseProps
}: ListItemButtonProps) => {
    const theme = useTheme();

    return (
        <ButtonBase
            {...baseProps}
            hover={selected ? undefined : {bgcolor: "action.hover"}}
            active={{bgcolor: "action.focus"}}
            style={{
                gap: 1.5,
                py: 1,
                px: 1.5,
                borderRadius: theme.shape.borderRadius,
                ...(selected ? {bgcolor: "action.selected"} : {}),
                ...style
            }}
        >
            {icon}
            {/* A column so the texts get a definite width to clip to; minWidth 0 lets it shrink below the unclipped line. */}
            <div style={{display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0}}>
                {typeof children === "string" && <Typography style={singleLine}>{children}</Typography>}
                {typeof children !== "string" && children}
                {typeof secondary === "string" && (
                    <Typography variant="caption" style={singleLine}>
                        {secondary}
                    </Typography>
                )}
                {typeof secondary !== "string" && secondary}
            </div>
        </ButtonBase>
    );
};
