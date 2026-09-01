import type {StyleDesc} from "@gpuix/react";
import * as SelectPrimitive from "@gpuix/react/select";
import {Children, isValidElement, type ReactNode} from "react";

import {Typography} from "./Typography.tsx";
import {ChevronDownIcon} from "./icons/Icons.tsx";
import {useTheme} from "./theme/ThemeProvider.tsx";
import type {Theme} from "./theme/theme.ts";

export type SelectProps = {
    value: string;
    onChange: (value: string) => void;
    children: ReactNode;
    label?: string;
    placeholder?: string;
    disabled?: boolean;
    style?: StyleDesc;
    testId?: string;
};

/** Picks between its MenuItem children. No typing/filtering; that will be a Combobox. */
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
        <div style={{display: "flex", flexDirection: "column", gap: theme.spacing(0.5), ...style}}>
            {label !== undefined && <Typography variant="caption">{label}</Typography>}
            <SelectPrimitive.Root value={value} onValueChange={onChange} disabled={disabled}>
                <SelectPrimitive.Trigger
                    testId={testId}
                    style={state => ({
                        display: "flex",
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: theme.spacing(1),
                        ...theme.padding(1),
                        backgroundColor: theme.palette.background.default,
                        borderWidth: 1,
                        borderColor: state.open ? theme.palette.primary.main : theme.palette.divider,
                        borderRadius: theme.shape.borderRadius,
                        userSelect: "none",
                        ...(state.disabled
                            ? {opacity: theme.palette.action.disabledOpacity, cursor: "not-allowed"}
                            : {cursor: "pointer"})
                    })}
                >
                    <SelectPrimitive.Value
                        placeholder={<Typography color={theme.palette.text.secondary}>{placeholder}</Typography>}
                    />
                    <ChevronDownIcon color={theme.palette.text.secondary} />
                </SelectPrimitive.Trigger>
                <SelectPrimitive.Content
                    sideOffset={theme.spacing(0.5)}
                    style={{
                        minWidth: 160,
                        maxHeight: 320,
                        overflowY: "scroll",
                        ...theme.padding(0.5),
                        // Opaque, as gpuix overlays must be.
                        backgroundColor: theme.palette.background.paper,
                        borderWidth: 1,
                        borderColor: theme.palette.divider,
                        borderRadius: theme.shape.borderRadius
                    }}
                >
                    {Children.map(children, child =>
                        isValidElement<MenuItemProps>(child) && child.type === MenuItem
                            ? toItemElement(theme, child.props)
                            : child
                    )}
                </SelectPrimitive.Content>
            </SelectPrimitive.Root>
        </div>
    );
};

export type MenuItemProps = {
    value: string;
    children: ReactNode;
    disabled?: boolean;
    testId?: string;
};

/**
 * An option inside a Select. Must be a direct child of it: the gpuix select
 * primitives only recognize their own Item elements (by element type), so Select
 * transforms MenuItem elements into those and this component never itself renders.
 */
export const MenuItem = (_props: MenuItemProps): never => {
    throw new Error("MenuItem must be a direct child of a Select");
};

/** The Item element MenuItem stands for. Inlined so the primitive's element-type scan finds it. */
const toItemElement = (theme: Theme, {value, children, disabled = false, testId}: MenuItemProps) => (
    <SelectPrimitive.Item
        value={value}
        disabled={disabled}
        testId={testId}
        style={state => {
            let backgroundColor = theme.palette.background.paper;
            if (state.highlighted) {
                backgroundColor = theme.palette.action.hover;
            } else if (state.selected) {
                backgroundColor = theme.palette.action.selected;
            }
            return {
                ...theme.padding(1),
                borderRadius: theme.spacing(0.5),
                backgroundColor,
                userSelect: "none",
                ...(state.disabled ? {opacity: theme.palette.action.disabledOpacity} : {cursor: "pointer"})
            };
        }}
    >
        {typeof children === "string" ? <Typography>{children}</Typography> : children}
    </SelectPrimitive.Item>
);
