import * as SelectPrimitive from "@gpuix/react/select";
import {Children, isValidElement, type ReactElement, type ReactNode} from "react";

import {Typography} from "./Typography.tsx";
import {useTheme} from "./theme/ThemeProvider.tsx";
import type {Theme} from "./theme/theme.ts";

export type MenuProps = {
    /** The element that opens the menu when clicked, e.g. an IconButton. It must pass HostProps through to its root. */
    trigger: ReactElement;
    /** MenuItem children, picked with the mouse or the keyboard. */
    children: ReactNode;
    disabled?: boolean;
    side?: "top" | "bottom" | "left" | "right";
    /** Which edge of the trigger the menu lines up with; "end" right-aligns a menu below its trigger. */
    align?: "start" | "center" | "end";
    testId?: string;
};

/**
 * A list of actions that drops down from its trigger. Closes on pick, Escape or a click outside.
 * Built on the select primitive, since gpuix has no menu primitive, with no value ever selected.
 */
export const Menu = ({trigger, children, disabled = false, side = "bottom", align = "start", testId}: MenuProps) => {
    const theme = useTheme();

    // Items are keyed by their index, so their onClick can be found from the picked value.
    const items = Children.toArray(children).filter(
        (child): child is ReactElement<MenuItemProps> => isValidElement<MenuItemProps>(child) && child.type === MenuItem
    );

    return (
        <SelectPrimitive.Root
            value=""
            onValueChange={value => items[Number(value)]?.props.onClick?.()}
            disabled={disabled}
        >
            {/* asChild merges the trigger behavior into the element itself. A wrapper would not do:
                a filled child swallows the click before a wrapping trigger sees it. */}
            <SelectPrimitive.Trigger asChild testId={testId}>
                {trigger}
            </SelectPrimitive.Trigger>
            <SelectPrimitive.Content
                side={side}
                align={align}
                sideOffset={theme.spacing(0.5)}
                style={menuListStyle(theme)}
            >
                {items.map((item, index) => toItemElement(theme, String(index), item.props))}
            </SelectPrimitive.Content>
        </SelectPrimitive.Root>
    );
};

export type MenuItemProps = {
    /** What the item stands for in a Select. */
    value?: string;
    /** Fires when the item is picked in a Menu. */
    onClick?: () => void;
    /** A string renders as body Typography; pass a node to take over. */
    children: ReactNode;
    disabled?: boolean;
    testId?: string;
};

/**
 * An entry in a Menu or Select. Must be a direct child of one: the gpuix select primitives
 * only recognize their own Item elements (by element type), so the parent transforms
 * MenuItem elements into those and this component never itself renders.
 */
export const MenuItem = (_props: MenuItemProps): never => {
    throw new Error("MenuItem must be a direct child of a Menu or Select");
};

/** The Item element a MenuItem stands for. Inlined so the primitive's element-type scan finds it. */
export const toItemElement = (theme: Theme, value: string, {children, disabled = false, testId}: MenuItemProps) => (
    <SelectPrimitive.Item
        key={value}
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

/** The style of the floating list of items shared by Menu and Select. */
export const menuListStyle = (theme: Theme) => ({
    minWidth: 160,
    maxHeight: 320,
    overflowY: "scroll" as const,
    ...theme.padding(0.5),
    // Opaque, as gpuix overlays must be.
    backgroundColor: theme.palette.background.paper,
    borderWidth: 1,
    borderColor: theme.palette.divider,
    borderRadius: theme.shape.borderRadius
});
