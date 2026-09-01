import type {JSX} from "@gpuix/react/jsx-runtime";

/**
 * The gpuix div props a clickable component passes through to its root, so primitives like the Menu and Tooltip triggers
 * can merge their behavior into it with asChild.
 */
export type HostProps = Pick<
    JSX.IntrinsicElements["div"],
    | "ref"
    | "tabIndex"
    | "onMouseDown"
    | "onMouseUp"
    | "onMouseEnter"
    | "onMouseLeave"
    | "onKeyDown"
    | "onKeyUp"
    | "onFocus"
    | "onBlur"
>;
