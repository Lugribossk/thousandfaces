import type {ReactNode} from "react";

import {Menu, type MenuProps} from "../Menu.tsx";
import {ChevronDownIcon} from "../icons/Icons.tsx";

import {Button, type ButtonColor, type ButtonVariant} from "./Button.tsx";
import {IconButton} from "./IconButton.tsx";

type Common = Pick<MenuProps, "children" | "disabled" | "side" | "align" | "testId">;

export type DropdownButtonProps = Common &
    (
        | {
              /** Renders as a Button with this label and a chevron. */
              label: string;
              icon?: never;
              variant?: ButtonVariant;
              color?: ButtonColor;
          }
        | {
              /** Renders as an IconButton showing this icon. */
              icon: ReactNode;
              label?: never;
              variant?: never;
              color?: never;
          }
    );

/** A Button or IconButton that opens a Menu of its MenuItem children. */
export const DropdownButton = ({children, disabled, side, align, testId, ...props}: DropdownButtonProps) => {
    const trigger =
        props.icon !== undefined ? (
            <IconButton disabled={disabled}>{props.icon}</IconButton>
        ) : (
            <Button variant={props.variant} color={props.color} disabled={disabled} endIcon={<ChevronDownIcon />}>
                {props.label}
            </Button>
        );

    return (
        <Menu trigger={trigger} disabled={disabled} side={side} align={align} testId={testId}>
            {children}
        </Menu>
    );
};
