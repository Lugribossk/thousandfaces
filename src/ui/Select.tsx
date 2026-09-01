import type {StyleDesc} from "@gpuix/react";
import * as SelectPrimitive from "@gpuix/react/select";
import {Children, isValidElement, type ReactNode} from "react";

import {Typography} from "./Typography.tsx";
import {ChevronDownIcon} from "./icons/Icons.tsx";
import {type Theme, useTheme} from "./theme.ts";

export type SelectProps = {
    value: string;
    onChange: (value: string) => void;
    /** The MenuItem options to pick between. */
    children: ReactNode;
    /** Caption shown above the field. */
    label?: string;
    /** Shown in the field while nothing is selected. */
    placeholder?: string;
    /** Ignores clicks and mutes the styling. */
    disabled?: boolean;
    /** Extra styles merged on top of the root's own. */
    style?: StyleDesc;
    /** Stable locator id for automation, on the field itself. */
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
                        backgroundColor: theme.colors.background,
                        borderWidth: 1,
                        borderColor: state.open ? theme.colors.primary : theme.colors.border,
                        borderRadius: theme.radius,
                        userSelect: "none",
                        ...(state.disabled ? {opacity: 0.5, cursor: "not-allowed"} : {cursor: "pointer"})
                    })}
                >
                    <SelectPrimitive.Value
                        placeholder={<Typography color={theme.colors.textMuted}>{placeholder}</Typography>}
                    />
                    <ChevronDownIcon color={theme.colors.textMuted} />
                </SelectPrimitive.Trigger>
                <SelectPrimitive.Content
                    sideOffset={theme.spacing(0.5)}
                    style={{
                        minWidth: 160,
                        maxHeight: 320,
                        overflowY: "scroll",
                        ...theme.padding(0.5),
                        // Opaque, as gpuix overlays must be.
                        backgroundColor: theme.colors.surface,
                        borderWidth: 1,
                        borderColor: theme.colors.border,
                        borderRadius: theme.radius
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
    /** The Select value this option stands for. */
    value: string;
    /** A string renders as body Typography; pass a node to take over. */
    children: ReactNode;
    /** Skipped by keyboard navigation and ignores clicks. */
    disabled?: boolean;
    /** Stable locator id for automation. */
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
            let backgroundColor = theme.colors.surface;
            if (state.highlighted) {
                backgroundColor = theme.colors.surfaceHover;
            } else if (state.selected) {
                backgroundColor = theme.colors.selected;
            }
            return {
                ...theme.padding(1),
                borderRadius: theme.spacing(0.5),
                backgroundColor,
                userSelect: "none",
                ...(state.disabled ? {opacity: 0.5} : {cursor: "pointer"})
            };
        }}
    >
        {typeof children === "string" ? <Typography>{children}</Typography> : children}
    </SelectPrimitive.Item>
);
