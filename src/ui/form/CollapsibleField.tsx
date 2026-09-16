import {Box, ButtonBase, Collapse, Divider, Stack, Switch, Typography} from "@mui/material";
import {type ReactNode, useState} from "react";
import {useTranslation} from "react-i18next";

import {estimateTextTokens, formatTokens} from "../../llm/textTokens.ts";
import {ChevronDownIcon, ChevronRightIcon} from "../icons/Icons.tsx";

import {TextField} from "./TextField.tsx";

type CollapsibleFieldProps = {
    label: string;
    value: string;
    onChange: (value: string) => void;
    /** Shown under the text field when expanded. */
    helperText?: string;
    disabled?: boolean;
    /**
     * With a value, the row gets a switch and the header dims when off; the text stays editable either way so what an off
     * part would say can still be seen and tweaked.
     */
    enabled?: boolean;
    onToggle?: (enabled: boolean) => void;
    /** Extra controls in the header, e.g. a Pager over alternatives. */
    action?: ReactNode;
    expandedAction?: ReactNode;
    /** Goes on the text input; the toggle gets "-toggle" and the switch "-switch" appended. */
    testId?: string;
};

/** The text's first line, for the header of a collapsed field. */
const preview = (value: string): string => value.trim().split("\n")[0] ?? "";

/**
 * A multiline text field folded into a one-line header with the label, the text's first line and its rough token cost,
 * so a page of long prompts stays scannable. Clicking the header expands the field.
 */
export const CollapsibleField = ({
    label,
    value,
    onChange,
    helperText,
    disabled = false,
    enabled,
    onToggle,
    action,
    expandedAction,
    testId
}: CollapsibleFieldProps) => {
    const [expanded, setExpanded] = useState(false);
    const {t} = useTranslation();
    const off = enabled === false;
    const empty = value.trim() === "";

    return (
        <Box sx={{border: 1, borderColor: "divider", borderRadius: 1}} data-testid={testId && `${testId}-field`}>
            <Stack direction="row" sx={{alignItems: "center"}}>
                {/* The switch sits beside the button rather than inside it, since nested buttons are invalid. */}
                <ButtonBase
                    onClick={() => setExpanded(!expanded)}
                    disableRipple
                    sx={{
                        flexGrow: 1,
                        minWidth: 0,
                        justifyContent: "flex-start",
                        textAlign: "left",
                        gap: 1,
                        px: 1.5,
                        py: 1.25,
                        borderRadius: 1,
                        color: off ? "text.disabled" : "text.primary",
                        "&:hover": {bgcolor: "action.hover"}
                    }}
                    aria-expanded={expanded}
                    data-testid={testId && `${testId}-toggle`}
                >
                    {expanded && <ChevronDownIcon fontSize="small" sx={{flexShrink: 0}} />}
                    {!expanded && <ChevronRightIcon fontSize="small" sx={{flexShrink: 0}} />}
                    <Typography variant="body2" sx={{flexShrink: 0, fontWeight: "medium"}}>
                        {label}
                    </Typography>
                    {!expanded && (
                        <Typography
                            variant="body2"
                            color={off ? "text.disabled" : "text.secondary"}
                            noWrap
                            sx={{flexGrow: 1, minWidth: 0, fontStyle: "italic"}}
                            data-testid={testId && `${testId}-preview`}
                        >
                            {empty ? t("common.empty") : preview(value)}
                        </Typography>
                    )}
                    {expanded && <Box sx={{flexGrow: 1}} />}
                    {!empty && (
                        <Typography
                            variant="caption"
                            color={off ? "text.disabled" : "text.secondary"}
                            sx={{flexShrink: 0, fontVariantNumeric: "tabular-nums"}}
                        >
                            {`~${formatTokens(estimateTextTokens(value))}`}
                        </Typography>
                    )}
                </ButtonBase>
                {action}
                {enabled !== undefined && (
                    <Switch
                        checked={enabled}
                        onChange={event => onToggle?.(event.target.checked)}
                        disabled={disabled}
                        size="small"
                        slotProps={{input: {"data-testid": testId && `${testId}-switch`} as object}}
                    />
                )}
            </Stack>
            <Divider />
            <Collapse in={expanded}>
                <Stack spacing={1} sx={{p: 1.5}}>
                    {expandedAction}
                    <TextField
                        value={value}
                        onChange={onChange}
                        helperText={helperText}
                        disabled={disabled}
                        multiline
                        minRows={3}
                        fullWidth
                        testId={testId}
                    />
                </Stack>
            </Collapse>
        </Box>
    );
};
