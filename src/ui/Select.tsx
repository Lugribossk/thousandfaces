import * as SelectPrimitive from "@gpuix/react/select";
import {Children, isValidElement, type ReactNode} from "react";

import {MenuItem, type MenuItemProps, menuListStyle, toItemElement} from "./Menu.tsx";
import {Typography} from "./Typography.tsx";
import {ChevronDownIcon} from "./icons/Icons.tsx";
import {useTheme} from "./theme/ThemeProvider.tsx";
import {resolveSx, type Sx} from "./theme/sx.ts";

export type SelectProps = {
    value: string;
    onChange: (value: string) => void;
    children: ReactNode;
    label?: string;
    placeholder?: string;
    disabled?: boolean;
    style?: Sx;
    testId?: string;
};

/** Picks between its MenuItem children. */
export const Select = ({
    value,
    onChange,
    children,
    label,
    placeholder,
    disabled = false,
    style,
    testId
}: SelectProps) => {
    const theme = useTheme();

    return (
        <div style={resolveSx(theme, {display: "flex", flexDirection: "column", gap: 0.5, ...style})}>
            {label !== undefined && <Typography variant="caption">{label}</Typography>}
            <SelectPrimitive.Root value={value} onValueChange={onChange} disabled={disabled}>
                <SelectPrimitive.Trigger
                    testId={testId}
                    style={state =>
                        resolveSx(theme, {
                            display: "flex",
                            flexDirection: "row",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 1,
                            p: 1,
                            bgcolor: "background.default",
                            borderWidth: 1,
                            borderColor: state.open ? "primary.main" : "divider",
                            borderRadius: theme.shape.borderRadius,
                            userSelect: "none",
                            ...(state.disabled
                                ? {opacity: theme.palette.action.disabledOpacity, cursor: "not-allowed"}
                                : {cursor: "pointer"})
                        })
                    }
                >
                    <SelectPrimitive.Value
                        placeholder={<Typography color={theme.palette.text.secondary}>{placeholder}</Typography>}
                    />
                    <ChevronDownIcon color={theme.palette.text.secondary} />
                </SelectPrimitive.Trigger>
                <SelectPrimitive.Content sideOffset={theme.spacing(0.5)} style={menuListStyle(theme)}>
                    {Children.map(children, child =>
                        isValidElement<MenuItemProps>(child) && child.type === MenuItem
                            ? toItemElement(theme, child.props.value ?? "", child.props)
                            : child
                    )}
                </SelectPrimitive.Content>
            </SelectPrimitive.Root>
        </div>
    );
};
