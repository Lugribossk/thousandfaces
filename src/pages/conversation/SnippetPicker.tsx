import {MenuItem, Stack, Typography} from "@mui/material";
import type {Selectable} from "kysely";
import React from "react";
import {useTranslation} from "react-i18next";

import type {PromptSnippet} from "../../db/schema.ts";
import {Checkbox} from "../../ui/form/Checkbox.tsx";
import {Select} from "../../ui/form/Select.tsx";

/**
 * The switches for the prompt snippets a conversation starts with: a checkbox per independent snippet, with the failure
 * it fixes beside it, and a select per exclusive group with an empty choice for leaving it to the character card.
 */
export const SnippetPicker: React.FunctionComponent<{
    snippets: Selectable<PromptSnippet>[];
    enabledIds: string[];
    onChange: (enabledIds: string[]) => void;
    disabled?: boolean;
}> = ({snippets, enabledIds, onChange, disabled = false}) => {
    const {t} = useTranslation();
    const enabled = new Set(enabledIds);
    const independent = snippets.filter(snippet => snippet.exclusiveGroup === null);
    const groups = [...new Set(snippets.flatMap(snippet => (snippet.exclusiveGroup ? [snippet.exclusiveGroup] : [])))];

    const toggle = (id: string, on: boolean) => {
        const next = new Set(enabled);
        if (on) {
            next.add(id);
        } else {
            next.delete(id);
        }
        onChange([...next]);
    };
    const pick = (group: string, id: string) => {
        const next = new Set(enabled);
        for (const snippet of snippets) {
            if (snippet.exclusiveGroup === group) {
                next.delete(snippet.id);
            }
        }
        if (id !== "") {
            next.add(id);
        }
        onChange([...next]);
    };

    return (
        <Stack spacing={1} data-testid="snippets">
            <Stack>
                {independent.map(snippet => (
                    <Checkbox
                        key={snippet.id}
                        value={enabled.has(snippet.id)}
                        onChange={on => toggle(snippet.id, on)}
                        disabled={disabled}
                        label={
                            <Stack direction="row" spacing={1} sx={{alignItems: "baseline", flexWrap: "wrap"}}>
                                <Typography variant="body2">{snippet.name}</Typography>
                                <Typography variant="caption" color="text.secondary">
                                    {snippet.why}
                                </Typography>
                            </Stack>
                        }
                        testId={`snippet-${snippet.name}`}
                    />
                ))}
            </Stack>
            <Stack direction="row" spacing={1} sx={{flexWrap: "wrap", rowGap: 1, pt: 1}}>
                {groups.map(group => (
                    <Select
                        key={group}
                        label={group}
                        value={snippets.find(s => s.exclusiveGroup === group && enabled.has(s.id))?.id ?? ""}
                        onChange={id => pick(group, id)}
                        disabled={disabled}
                        sx={{minWidth: 180}}
                        testId={`snippet-group-${group}`}
                    >
                        <MenuItem value="">{t("conversation.snippets.asWritten")}</MenuItem>
                        {snippets
                            .filter(snippet => snippet.exclusiveGroup === group)
                            .map(snippet => (
                                <MenuItem key={snippet.id} value={snippet.id}>
                                    {snippet.name}
                                </MenuItem>
                            ))}
                    </Select>
                ))}
            </Stack>
        </Stack>
    );
};
