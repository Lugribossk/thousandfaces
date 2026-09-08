import {Box, Button, DialogContent, MenuItem, Stack, Typography} from "@mui/material";
import {useState} from "react";

import {useDb} from "../../db/DatabaseProvider.ts";
import {DialogWithClose} from "../../ui/DialogWithClose.tsx";
import {PageHeader} from "../../ui/PageHeader.tsx";
import {ScrollArea} from "../../ui/ScrollArea.tsx";
import {FieldRow} from "../../ui/form/FieldRow.tsx";
import {Select} from "../../ui/form/Select.tsx";
import {PaletteIcon, PlusIcon, UserIcon} from "../../ui/icons/Icons.tsx";

import {ConnectionCard} from "./ConnectionCard.tsx";
import {ConnectionSetup} from "./ConnectionSetup.tsx";
import {ModelProfileCard} from "./ModelProfileCard.tsx";

export const SettingsPage = () => {
    const db = useDb("connection", "modelProfile", "setting", "theme");
    const [addingConnection, setAddingConnection] = useState(false);

    const setting = db.findUnique(db.query.selectFrom("setting").selectAll());
    const connections = db.findAll(db.query.selectFrom("connection").selectAll().orderBy("createdAt"));
    const profiles = db.findAll(db.query.selectFrom("modelProfile").selectAll().orderBy("createdAt"));
    const themes = db.findAll(db.query.selectFrom("theme").select(["id", "name"]).orderBy("createdAt"));
    const activeThemeId = setting.themeId ?? themes[0]?.id;

    const addProfile = () => {
        db.run(db.query.insertInto("modelProfile").values({name: "New profile", pattern: "*", roleplayPrompt: ""}));
    };

    return (
        <Stack sx={{flexGrow: 1, minHeight: 0}}>
            <PageHeader title="Settings" backTo="/" />
            <ScrollArea spacing={2} padding={2}>
                <FieldRow>
                    <Select
                        label="Theme"
                        value={activeThemeId ?? ""}
                        onChange={themeId => db.run(db.query.updateTable("setting").set({themeId}).where("id", "=", 1))}
                        sx={{minWidth: 240}}
                        testId="theme"
                    >
                        {themes.map(theme => (
                            <MenuItem key={theme.id} value={theme.id}>
                                {theme.name}
                            </MenuItem>
                        ))}
                    </Select>
                    <Button variant="outlined" startIcon={<PaletteIcon />} href="/themes" data-testid="themes">
                        Themes
                    </Button>
                </FieldRow>
                <Button
                    variant="outlined"
                    startIcon={<UserIcon />}
                    href="/personas"
                    sx={{alignSelf: "flex-start"}}
                    data-testid="personas"
                >
                    Personas
                </Button>
                <Stack direction="row" spacing={1} sx={{alignItems: "center", mt: 2}}>
                    <Box sx={{flexGrow: 1}}>
                        <Typography variant="h3">Connections</Typography>
                        <Typography variant="caption" color="text.secondary">
                            The selected one is used for conversations.
                        </Typography>
                    </Box>
                    <Button variant="outlined" onClick={() => setAddingConnection(true)} data-testid="add-connection">
                        Add
                    </Button>
                </Stack>
                {addingConnection && (
                    <DialogWithClose
                        title="Add connection"
                        onClose={() => setAddingConnection(false)}
                        disableBackdropClose
                        fullWidth
                        maxWidth="sm"
                        testId="add-connection-dialog"
                    >
                        <DialogContent>
                            <ConnectionSetup onDone={() => setAddingConnection(false)} />
                        </DialogContent>
                    </DialogWithClose>
                )}
                {connections.map(connection => (
                    <ConnectionCard
                        key={connection.id}
                        connection={connection}
                        active={connection.id === setting.activeConnectionId}
                    />
                ))}
                <Stack direction="row" spacing={1} sx={{alignItems: "center", mt: 2}}>
                    <Box sx={{flexGrow: 1}}>
                        <Typography variant="h3">Model profiles</Typography>
                        <Typography variant="caption" color="text.secondary">
                            Default prompts and sampling for a model family, matched on the model id when a conversation
                            starts.
                        </Typography>
                    </Box>
                    <Button
                        variant="outlined"
                        startIcon={<PlusIcon />}
                        onClick={addProfile}
                        data-testid="add-model-profile"
                    >
                        Add
                    </Button>
                </Stack>
                {profiles.map(profile => (
                    <ModelProfileCard key={profile.id} profile={profile} />
                ))}
            </ScrollArea>
        </Stack>
    );
};
