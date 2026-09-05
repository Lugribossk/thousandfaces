import {
    Alert,
    Button,
    Card,
    CardActions,
    CardContent,
    CardHeader,
    DialogActions,
    DialogContent,
    IconButton,
    InputAdornment,
    MenuItem,
    Stack,
    Tooltip,
    Typography
} from "@mui/material";
import {type ReactNode, useState} from "react";

import {DialogWithClose} from "../ui/DialogWithClose.tsx";
import {ScrollArea} from "../ui/ScrollArea.tsx";
import {DropdownButton} from "../ui/button/DropdownButton.tsx";
import {Checkbox} from "../ui/form/Checkbox.tsx";
import {Select} from "../ui/form/Select.tsx";
import {TextField} from "../ui/form/TextField.tsx";
import {
    BookIcon,
    HammerIcon,
    MoonIcon,
    MoreVerticalIcon,
    PaletteIcon,
    PlusIcon,
    SearchIcon,
    SettingsIcon,
    SunIcon,
    Trash2Icon
} from "../ui/icons/Icons.tsx";
import {useColorScheme} from "../ui/theme/ThemeProvider.tsx";

import {PageHeader} from "./PageHeader.tsx";

const lorem =
    "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.";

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

const GalleryColorScheme = () => {
    const {mode, setMode} = useColorScheme();

    return (
        <IconButton onClick={() => setMode(mode === "dark" ? "light" : "dark")} data-testid="color-scheme">
            {mode === "dark" ? <SunIcon /> : <MoonIcon />}
        </IconButton>
    );
};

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

/** Shows the theme and the custom components, for checking them by eye. */
export const GalleryPage = () => (
    <Stack sx={{flexGrow: 1, minHeight: 0}}>
        <PageHeader title="UI Gallery" backTo="/">
            <GalleryColorScheme />
        </PageHeader>
        <ScrollArea spacing={3} padding={3}>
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
                        slotProps={{title: {variant: "h3"}, subheader: {variant: "caption"}}}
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
