import {
    Alert,
    Button,
    Card,
    CardActions,
    CardContent,
    CircularProgress,
    DialogActions,
    DialogContent,
    FormControlLabel,
    IconButton,
    InputAdornment,
    List,
    ListItemButton,
    ListItemText,
    MenuItem,
    Paper,
    Radio,
    RadioGroup,
    Stack,
    Tooltip,
    Typography
} from "@mui/material";
import {type ReactNode, useState} from "react";

import {errorMessage} from "../data/errors.ts";
import {useDb} from "../db/DatabaseProvider.ts";
import {CardHeader} from "../ui/CardHeader.tsx";
import {DialogWithClose} from "../ui/DialogWithClose.tsx";
import {PageHeader} from "../ui/PageHeader.tsx";
import {ScrollArea} from "../ui/ScrollArea.tsx";
import {DropdownButton} from "../ui/button/DropdownButton.tsx";
import {Checkbox} from "../ui/form/Checkbox.tsx";
import {FieldRow} from "../ui/form/FieldRow.tsx";
import {Select} from "../ui/form/Select.tsx";
import {TextField} from "../ui/form/TextField.tsx";
import {
    BookIcon,
    DownloadIcon,
    HammerIcon,
    MoreVerticalIcon,
    PaletteIcon,
    PlusIcon,
    SearchIcon,
    SettingsIcon,
    SparklesIcon,
    Trash2Icon,
    UploadIcon
} from "../ui/icons/Icons.tsx";
import {MessageText} from "../ui/message/MessageText.tsx";
import {parseThemeFile} from "../ui/theme/themeDefinition.ts";

import {Avatar} from "./Avatar.tsx";

const lorem =
    "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.";

// The roleplay conventions MessageText styles: narration, "speech", *actions* and *"emphasis"* inside speech.
const userMessage = '*User sits down across the fire.* "Tell me about the Gorgon. How did you keep your hand steady?"';
const characterMessage =
    '*Perseus turns the shield over in his hands, watching the firelight slide across the bronze.* "Through the bronze she was only a shape, a shimmer of scales. My hand shook." *He sets it down.* "I let it. A steady hand is for men who have not yet understood what they are about to do, and I *had* understood."\n\nThe fire cracks. Somewhere down the road a dog barks twice and falls silent.';

const Section = ({title, children}: {title: string; children: ReactNode}) => (
    <Stack spacing={1} sx={{alignItems: "flex-start"}}>
        <Typography variant="h3">{title}</Typography>
        {children}
    </Stack>
);

const GalleryTextField = (props: Omit<Parameters<typeof TextField>[0], "value" | "onChange">) => {
    const [value, setValue] = useState("");
    return <TextField value={value} onChange={setValue} {...props} />;
};

const GallerySelect = () => {
    const [value, setValue] = useState("");

    return (
        <Select value={value} onChange={setValue} label="Model" placeholder="Select a model" sx={{minWidth: 200}}>
            <MenuItem value="claude-sonnet-5">Sonnet</MenuItem>
            <MenuItem value="claude-opus-5">Opus</MenuItem>
            <MenuItem value="claude-haiku-4-5" disabled>
                Haiku
            </MenuItem>
        </Select>
    );
};

const GalleryCheckboxes = () => {
    const [first, setFirst] = useState(true);
    const [second, setSecond] = useState(false);

    return (
        <Stack>
            <Checkbox value={first} onChange={setFirst} label="Option 1" />
            <Checkbox value={second} onChange={setSecond} label="Option 2" />
            <Checkbox value={false} onChange={() => {}} label="Option 3" disabled />
        </Stack>
    );
};

const GalleryRadios = () => {
    const [value, setValue] = useState("one");

    return (
        <RadioGroup value={value} onChange={event => setValue(event.target.value)}>
            <FormControlLabel value="one" control={<Radio />} label="Option 1" />
            <FormControlLabel value="two" control={<Radio />} label="Option 2" />
            <FormControlLabel value="three" control={<Radio />} label="Option 3" disabled />
        </RadioGroup>
    );
};

const GalleryList = () => {
    const [selected, setSelected] = useState("perseus");
    const items = [
        {id: "perseus", name: "Perseus", detail: "Slayer of Medusa, speaking in a heroic but weary tone."},
        {id: "theseus", name: "Theseus", detail: "Finder of the way out."},
        {id: "ariadne", name: "Ariadne", detail: "Keeper of the thread."}
    ];

    return (
        <Paper sx={{width: 360}}>
            <List disablePadding>
                {items.map(item => (
                    <ListItemButton
                        key={item.id}
                        selected={item.id === selected}
                        onClick={() => setSelected(item.id)}
                        disabled={item.id === "ariadne"}
                    >
                        <ListItemText primary={item.name} secondary={item.detail} />
                    </ListItemButton>
                ))}
            </List>
        </Paper>
    );
};

/** A message as the conversation shows it: the speaker above a Paper, flat for the user and raised for the character. */
const GalleryMessage = ({speaker, text, fromUser}: {speaker: string; text: string; fromUser: boolean}) => (
    <Stack spacing={0.25} sx={{width: "100%"}}>
        <Typography variant="caption" color="text.secondary" sx={{fontWeight: "medium"}}>
            {speaker}
        </Typography>
        <Paper sx={{py: 1, px: 1.5, ...(fromUser ? {bgcolor: "background.default"} : {})}}>
            <MessageText text={text} />
        </Paper>
    </Stack>
);

const GalleryDialog = () => {
    const [open, setOpen] = useState(false);

    return (
        <>
            <Button variant="contained" onClick={() => setOpen(true)}>
                Open
            </Button>
            {open && (
                <DialogWithClose title="Hello" onClose={() => setOpen(false)}>
                    <DialogContent>
                        <Typography sx={{maxWidth: 400}}>{lorem}</Typography>
                    </DialogContent>
                    <DialogActions>
                        <Button variant="text" onClick={() => setOpen(false)}>
                            Cancel
                        </Button>
                        <Button variant="contained" onClick={() => setOpen(false)}>
                            Do stuff
                        </Button>
                    </DialogActions>
                </DialogWithClose>
            )}
        </>
    );
};

/**
 * Where themes are picked, imported and deleted, showing the theme on the custom components and the common Mui ones so
 * it can be judged by eye.
 */
export const GalleryPage = () => {
    const db = useDb("setting", "theme");
    const [importing, setImporting] = useState(false);
    const [fileError, setFileError] = useState<string | undefined>(undefined);

    const {themeId} = db.findUnique(db.query.selectFrom("setting").select("themeId"));
    const themes = db.findAll(db.query.selectFrom("theme").selectAll().orderBy("createdAt"));
    const activeTheme = themes.find(theme => theme.id === themeId) ?? themes[0];

    /** Deleting the theme in use moves the setting to the oldest remaining one, which is a built-in. */
    const deleteTheme = (id: string) => {
        using tx = db.transaction();
        db.run(db.query.deleteFrom("theme").where("id", "=", id));
        const next = themes.find(theme => theme.id !== id);
        db.run(
            db.query
                .updateTable("setting")
                .set({themeId: next?.id ?? null})
                .where("id", "=", 1)
        );
        tx.commit();
    };

    /**
     * Reads a theme file, checks it and puts it on. A theme of the same name is replaced rather than added again, so a
     * file can be edited and imported over and over while working on it. The built-in ones are off limits.
     */
    const importTheme = async () => {
        setImporting(true);
        setFileError(undefined);
        try {
            const file = await window.files.openFile({
                title: "Import a theme",
                filters: [{name: "Theme files", extensions: ["json"]}]
            });
            if (!file) {
                return;
            }
            const {name, ...definition} = parseThemeFile(JSON.parse(new TextDecoder().decode(file.data)));
            const existing = themes.find(theme => theme.name === name);
            if (existing?.builtin === 1) {
                throw new Error(`"${name}" is a built-in theme. Give the file another name.`);
            }
            using tx = db.transaction();
            let id: string;
            if (existing) {
                id = existing.id;
                db.run(
                    db.query
                        .updateTable("theme")
                        .set({definition: JSON.stringify(definition)})
                        .where("id", "=", id)
                );
            } else {
                ({id} = db.run(
                    db.query
                        .insertInto("theme")
                        .values({name, definition: JSON.stringify(definition)})
                        .returning("id")
                ));
            }
            db.run(db.query.updateTable("setting").set({themeId: id}).where("id", "=", 1));
            tx.commit();
        } catch (error) {
            setFileError(errorMessage(error));
        } finally {
            setImporting(false);
        }
    };

    /** Writes the theme in use as a file in the shape the import takes, so any theme is a starting point for a new one. */
    const exportTheme = async () => {
        if (!activeTheme) {
            return;
        }
        setFileError(undefined);
        try {
            const file = {$schema: "./theme.schema.json", name: activeTheme.name, ...activeTheme.definition};
            await window.files.saveFile({
                title: "Export the theme",
                filters: [{name: "Theme files", extensions: ["json"]}],
                defaultName: `${activeTheme.name.toLowerCase()}.json`,
                data: new TextEncoder().encode(`${JSON.stringify(file, null, 4)}\n`)
            });
        } catch (error) {
            setFileError(errorMessage(error));
        }
    };

    return (
        <Stack sx={{flexGrow: 1, minHeight: 0}}>
            <PageHeader title="Themes" backTo="/">
                <FieldRow sx={{alignItems: "center"}}>
                    <Select
                        value={activeTheme?.id ?? ""}
                        onChange={id => db.run(db.query.updateTable("setting").set({themeId: id}).where("id", "=", 1))}
                        sx={{minWidth: 200}}
                        testId="theme"
                    >
                        {themes.map(theme => (
                            <MenuItem key={theme.id} value={theme.id}>
                                {theme.name}
                            </MenuItem>
                        ))}
                    </Select>
                    <Tooltip title="Import a theme from a JSON file, replacing one of the same name">
                        <Button
                            variant="outlined"
                            startIcon={<UploadIcon />}
                            onClick={() => void importTheme()}
                            loading={importing}
                            data-testid="import-theme"
                        >
                            Import
                        </Button>
                    </Tooltip>
                    <Tooltip title="Save the theme as a JSON file, to change and import under another name">
                        <Button
                            variant="outlined"
                            startIcon={<DownloadIcon />}
                            onClick={() => void exportTheme()}
                            data-testid="export-theme"
                        >
                            Export
                        </Button>
                    </Tooltip>
                    <Tooltip
                        title={activeTheme?.builtin === 1 ? "Built-in themes cannot be deleted" : "Delete the theme"}
                    >
                        <span>
                            <IconButton
                                onClick={() => activeTheme && deleteTheme(activeTheme.id)}
                                disabled={!activeTheme || activeTheme.builtin === 1}
                                data-testid="delete-theme"
                            >
                                <Trash2Icon />
                            </IconButton>
                        </span>
                    </Tooltip>
                </FieldRow>
            </PageHeader>
            {fileError && (
                <Alert severity="error" square onClose={() => setFileError(undefined)} data-testid="theme-file-error">
                    {fileError}
                </Alert>
            )}
            <ScrollArea spacing={3} padding={3}>
                <Typography color="text.secondary" sx={{maxWidth: 720}}>
                    A theme is a JSON file with the colors, font and corner radius. The themes folder next to the app
                    holds the schema, theme.schema.json, which editors use to check and complete a file that names it in
                    $schema, and sepia.json as an example. Export writes the theme in use in that shape, so any of them
                    is a starting point. Importing puts the theme on, and a file with the name of an imported theme
                    replaces it, so a theme can be worked on with the import button as the refresh.
                </Typography>
                <Section title="Button">
                    <Stack direction="row" spacing={1}>
                        <Button variant="contained">Contained</Button>
                        <Button variant="outlined">Outlined</Button>
                        <Button variant="text">Text</Button>
                    </Stack>
                    <Stack direction="row" spacing={1}>
                        <Button variant="contained" startIcon={<HammerIcon />}>
                            With icon
                        </Button>
                        <Button variant="contained" endIcon={<Trash2Icon />}>
                            After
                        </Button>
                        <Button variant="contained" disabled>
                            Disabled
                        </Button>
                        <Button variant="contained" loading>
                            Loading
                        </Button>
                    </Stack>
                    <Stack direction="row" spacing={1}>
                        <Button variant="contained" color="error" startIcon={<Trash2Icon />}>
                            Delete
                        </Button>
                        <Button color="error" variant="outlined">
                            Delete
                        </Button>
                        <Button color="success" variant="text">
                            Save
                        </Button>
                    </Stack>
                </Section>

                <Section title="Icon button">
                    <Stack direction="row" spacing={1}>
                        <Tooltip title="Search">
                            <IconButton>
                                <SearchIcon />
                            </IconButton>
                        </Tooltip>
                        <IconButton disabled>
                            <SettingsIcon />
                        </IconButton>
                        <IconButton loading>
                            <SettingsIcon />
                        </IconButton>
                    </Stack>
                </Section>

                <Section title="Typography">
                    <Stack>
                        <Typography variant="h1">h1 lorem ipsum</Typography>
                        <Typography variant="h2">h2 lorem ipsum</Typography>
                        <Typography variant="h3">h3 lorem ipsum</Typography>
                        <Typography>body {lorem}</Typography>
                        <Typography variant="caption" color="text.secondary">
                            caption {lorem}
                        </Typography>
                    </Stack>
                </Section>

                <Section title="Message">
                    <Stack spacing={1.5} sx={{maxWidth: 720}}>
                        <GalleryMessage speaker="User" text={userMessage} fromUser />
                        <GalleryMessage speaker="Perseus" text={characterMessage} fromUser={false} />
                    </Stack>
                </Section>

                <Section title="Icon">
                    <Stack direction="row" spacing={1} sx={{alignItems: "center"}}>
                        <BookIcon fontSize="small" />
                        <BookIcon />
                        <BookIcon fontSize="large" />
                        <PaletteIcon color="primary" />
                        <PaletteIcon color="success" />
                        <PaletteIcon color="error" />
                    </Stack>
                </Section>

                <Section title="Avatar">
                    <Stack direction="row" spacing={1} sx={{alignItems: "center"}}>
                        <Avatar imageId={null} name="Perseus" />
                        <Avatar imageId={null} name="Ariadne" size={32} />
                        <Avatar imageId={null} name="Theseus" size={64} />
                    </Stack>
                </Section>

                <Section title="Progress">
                    <Stack direction="row" spacing={2} sx={{alignItems: "center"}}>
                        <CircularProgress size={16} />
                        <CircularProgress size={24} />
                        <CircularProgress />
                    </Stack>
                </Section>

                <Section title="Text field">
                    <Stack spacing={2} sx={{minWidth: 320}}>
                        <GalleryTextField label="Label" placeholder="Placeholder" />
                        <GalleryTextField
                            label="With icon"
                            slotProps={{
                                input: {
                                    startAdornment: (
                                        <InputAdornment position="start">
                                            <SearchIcon fontSize="small" />
                                        </InputAdornment>
                                    )
                                }
                            }}
                        />
                        <GalleryTextField label="With help" helperText={lorem} />
                        <GalleryTextField label="With error" error helperText="Oh noes" />
                        <GalleryTextField label="Disabled" disabled />
                        <GalleryTextField label="Multiline" multiline maxRows={6} />
                        <GalleryTextField label="Full width" fullWidth />
                        <FieldRow>
                            <GalleryTextField
                                label="With a button beside it"
                                helperText="The button lines up with the field."
                                fullWidth
                            />
                            <Button variant="outlined" startIcon={<SparklesIcon />} sx={{flexShrink: 0}}>
                                Suggest
                            </Button>
                        </FieldRow>
                    </Stack>
                </Section>

                <Section title="Select">
                    <GallerySelect />
                </Section>

                <Section title="Menu">
                    <Stack direction="row" spacing={1} sx={{alignItems: "center"}}>
                        <DropdownButton label="Actions">
                            <MenuItem>Rename</MenuItem>
                            <MenuItem>Duplicate</MenuItem>
                            <MenuItem disabled>Archive</MenuItem>
                            <MenuItem>Delete</MenuItem>
                        </DropdownButton>
                        <DropdownButton label="Outlined" variant="outlined">
                            <MenuItem>One</MenuItem>
                            <MenuItem>Two</MenuItem>
                        </DropdownButton>
                        <DropdownButton icon={<MoreVerticalIcon />} align="end">
                            <MenuItem>Right-aligned</MenuItem>
                            <MenuItem>Delete</MenuItem>
                        </DropdownButton>
                    </Stack>
                </Section>

                <Section title="Checkbox">
                    <GalleryCheckboxes />
                </Section>

                <Section title="Radio">
                    <GalleryRadios />
                </Section>

                <Section title="List">
                    <GalleryList />
                </Section>

                <Section title="Alert">
                    <Stack spacing={1}>
                        <Alert severity="success">{lorem}</Alert>
                        <Alert severity="info">{lorem}</Alert>
                        <Alert severity="warning">{lorem}</Alert>
                        <Alert severity="error">{lorem}</Alert>
                    </Stack>
                </Section>

                <Section title="Card">
                    <Card sx={{maxWidth: 400}}>
                        <CardHeader
                            title="Headline"
                            subheader="Subheader"
                            action={
                                <IconButton>
                                    <PlusIcon />
                                </IconButton>
                            }
                        />
                        <CardContent>
                            <Typography>{lorem}</Typography>
                        </CardContent>
                        <CardActions>
                            <Button variant="text">Do stuff</Button>
                        </CardActions>
                    </Card>
                </Section>

                <Section title="Dialog">
                    <GalleryDialog />
                </Section>
            </ScrollArea>
        </Stack>
    );
};
