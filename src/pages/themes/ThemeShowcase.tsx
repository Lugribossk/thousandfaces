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
import React, {type ReactNode, useState} from "react";

import {CardHeader} from "../../ui/CardHeader.tsx";
import {DialogWithClose} from "../../ui/DialogWithClose.tsx";
import {DropdownButton} from "../../ui/button/DropdownButton.tsx";
import {SplitButton} from "../../ui/button/SplitButton.tsx";
import {Checkbox} from "../../ui/form/Checkbox.tsx";
import {FieldRow} from "../../ui/form/FieldRow.tsx";
import {Select} from "../../ui/form/Select.tsx";
import {TextField} from "../../ui/form/TextField.tsx";
import {
    BookIcon,
    HammerIcon,
    MoreVerticalIcon,
    PaletteIcon,
    PlusIcon,
    SearchIcon,
    SettingsIcon,
    SparklesIcon,
    Trash2Icon
} from "../../ui/icons/Icons.tsx";
import {MessageText} from "../../ui/message/MessageText.tsx";
import {PortraitAvatar} from "../PortraitAvatar.tsx";

const lorem =
    "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.";

// The roleplay conventions MessageText styles: narration, "speech", *actions* and *"emphasis"* inside speech.
const userMessage = '*User sits down across the fire.* "Tell me about the Gorgon. How did you keep your hand steady?"';
const characterMessage =
    '*Perseus turns the shield over in his hands, watching the firelight slide across the bronze.* "Through the bronze she was only a shape, a shimmer of scales. My hand shook." *He sets it down.* "I let it. A steady hand is for men who have not yet understood what they are about to do, and I *had* understood."\n\nThe fire cracks. Somewhere down the road a dog barks twice and falls silent.';

const Section: React.FunctionComponent<{title: string; children: ReactNode}> = ({title, children}) => (
    <Stack spacing={1} sx={{alignItems: "flex-start"}}>
        <Typography variant="h3">{title}</Typography>
        {children}
    </Stack>
);

const ThemeTextField: React.FunctionComponent<Omit<Parameters<typeof TextField>[0], "value" | "onChange">> = props => {
    const [value, setValue] = useState("");
    return <TextField value={value} onChange={setValue} {...props} />;
};

const ThemeSelect: React.FunctionComponent = () => {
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

const ThemeCheckboxes: React.FunctionComponent = () => {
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

const ThemeRadios: React.FunctionComponent = () => {
    const [value, setValue] = useState("one");

    return (
        <RadioGroup value={value} onChange={event => setValue(event.target.value)}>
            <FormControlLabel value="one" control={<Radio />} label="Option 1" />
            <FormControlLabel value="two" control={<Radio />} label="Option 2" />
            <FormControlLabel value="three" control={<Radio />} label="Option 3" disabled />
        </RadioGroup>
    );
};

const ThemeList: React.FunctionComponent = () => {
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

/** A message as the conversation shows it: the speaker above a Paper in the user's or the character's color. */
const ThemeMessage: React.FunctionComponent<{speaker: string; text: string; fromUser: boolean}> = ({
    speaker,
    text,
    fromUser
}) => (
    <Stack spacing={0.25} sx={{width: "100%"}}>
        <Typography variant="caption" sx={{fontWeight: "medium"}}>
            {speaker}
        </Typography>
        <Paper sx={{py: 1, px: 1.5, ...(fromUser ? {bgcolor: "background.user"} : {})}}>
            <MessageText text={text} />
        </Paper>
    </Stack>
);

const ThemeDialog: React.FunctionComponent = () => {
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

/** The custom components and the common Mui ones in every state, so a theme can be judged by eye. */
export const ThemeShowcase: React.FunctionComponent = () => (
    <>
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
                <Typography variant="caption">caption {lorem}</Typography>
            </Stack>
        </Section>

        <Section title="Message">
            <Stack spacing={1.5} sx={{maxWidth: 720}}>
                <ThemeMessage speaker="User" text={userMessage} fromUser />
                <ThemeMessage speaker="Perseus" text={characterMessage} fromUser={false} />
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
                <PortraitAvatar imageId={null} name="Perseus" />
                <PortraitAvatar imageId={null} name="Ariadne" size={32} />
                <PortraitAvatar imageId={null} name="Theseus" size={64} />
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
                <ThemeTextField label="Label" placeholder="Placeholder" />
                <ThemeTextField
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
                <ThemeTextField label="With help" helperText={lorem} />
                <ThemeTextField label="With error" error helperText="Oh noes" />
                <ThemeTextField label="Disabled" disabled />
                <ThemeTextField label="Multiline" multiline maxRows={6} />
                <ThemeTextField label="Full width" fullWidth />
                <FieldRow>
                    <ThemeTextField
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
            <ThemeSelect />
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
                <SplitButton label="Split" onClick={() => {}} testId="showcase-split">
                    <MenuItem>Another way</MenuItem>
                </SplitButton>
            </Stack>
        </Section>

        <Section title="Checkbox">
            <ThemeCheckboxes />
        </Section>

        <Section title="Radio">
            <ThemeRadios />
        </Section>

        <Section title="List">
            <ThemeList />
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
            <ThemeDialog />
        </Section>
    </>
);
