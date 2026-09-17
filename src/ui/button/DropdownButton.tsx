import {Button, type ButtonProps, IconButton, type IconButtonProps, Menu} from "@mui/material";
import React, {Children, cloneElement, isValidElement, type MouseEvent, type ReactNode, useState} from "react";

import {ChevronDownIcon} from "../icons/Icons.tsx";

type LabelVariant = Omit<ButtonProps, "onClick" | "children"> & {
    /** Renders as a Button with this label and a chevron. */
    label: string;
    icon?: never;
};

type IconVariant = Omit<IconButtonProps, "onClick" | "children"> & {
    /** Renders as an IconButton showing this icon. */
    icon: ReactNode;
    label?: never;
};

type DropdownButtonProps = (LabelVariant | IconVariant) & {
    /** Mui MenuItems with an onClick each. The menu closes when one is picked. */
    children: ReactNode;
    /** Which edge of the button the menu lines up with; "end" right-aligns a menu below its button. */
    align?: "start" | "end";
};

const isIconVariant = (props: LabelVariant | IconVariant): props is IconVariant => props.icon !== undefined;

/** A Button or IconButton that opens a Menu of its MenuItem children. */
export const DropdownButton: React.FunctionComponent<DropdownButtonProps> = ({children, align = "start", ...props}) => {
    const [anchor, setAnchor] = useState<HTMLElement | null>(null);
    const open = (event: MouseEvent<HTMLElement>) => setAnchor(event.currentTarget);
    const close = () => setAnchor(null);

    const items = Children.map(children, child =>
        isValidElement<{onClick?: () => void}>(child)
            ? cloneElement(child, {
                  onClick: () => {
                      close();
                      child.props.onClick?.();
                  }
              })
            : child
    );

    let button: ReactNode;
    if (isIconVariant(props)) {
        const {icon, ...buttonProps} = props;
        button = (
            <IconButton {...buttonProps} onClick={open}>
                {icon}
            </IconButton>
        );
    } else {
        const {label, ...buttonProps} = props;
        button = (
            <Button variant="contained" endIcon={<ChevronDownIcon />} {...buttonProps} onClick={open}>
                {label}
            </Button>
        );
    }

    return (
        <>
            {button}
            <Menu
                open={anchor !== null}
                anchorEl={anchor}
                onClose={close}
                anchorOrigin={{vertical: "bottom", horizontal: align === "end" ? "right" : "left"}}
                transformOrigin={{vertical: "top", horizontal: align === "end" ? "right" : "left"}}
            >
                {items}
            </Menu>
        </>
    );
};
