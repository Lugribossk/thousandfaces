import {type ReactNode, useState} from "react";

import {Alert} from "./ui/Alert";
import {Button} from "./ui/Button";
import {Card, CardActions, CardContent, CardHeader} from "./ui/Card";
import {Checkbox} from "./ui/Checkbox";
import {Dialog, DialogActions, DialogContent} from "./ui/Dialog";
import {Divider} from "./ui/Divider";
import {DropdownButton} from "./ui/DropdownButton";
import {IconButton} from "./ui/IconButton";
import {LoadingIndicator} from "./ui/LoadingIndicator";
import {MenuItem} from "./ui/Menu";
import {ScrollArea} from "./ui/ScrollArea";
import {Select} from "./ui/Select";
import {Stack} from "./ui/Stack";
import {TextField} from "./ui/TextField";
import {Tooltip} from "./ui/Tooltip";
import {Typography} from "./ui/Typography";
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
} from "./ui/icons/Icons";
import {useColorScheme, useTheme} from "./ui/theme/ThemeProvider.tsx";

const lorem =
    "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.";

const Section = ({title, children}: {title: string; children: ReactNode}) => (
    <Stack spacing={1} style={{alignItems: "flex-start"}}>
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
        <Select value={value} onChange={setValue} label="Model" placeholder="Select a model" style={{minWidth: 200}}>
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
        <IconButton onClick={() => setMode(mode === "dark" ? "light" : "dark")} testId="color-scheme">
            {mode === "dark" ? <SunIcon /> : <MoonIcon />}
        </IconButton>
    );
};

const GalleryDialog = () => {
    const [open, setOpen] = useState(false);

    return (
        <>
            <Button onClick={() => setOpen(true)}>Open</Button>
            {open && (
                <Dialog title="Hello" onClose={() => setOpen(false)}>
                    <DialogContent>
                        <Typography style={{maxWidth: 400}}>{lorem}</Typography>
                    </DialogContent>
                    <DialogActions>
                        <Button variant="text" onClick={() => setOpen(false)}>
                            Cancel
                        </Button>
                        <Button onClick={() => setOpen(false)}>Do stuff</Button>
                    </DialogActions>
                </Dialog>
            )}
        </>
    );
};

export const GalleryPage = () => {
    const theme = useTheme();

    return (
        <div
            style={{
                display: "flex",
                flexDirection: "column",
                width: "100%",
                height: "100%",
                backgroundColor: theme.palette.background.default
            }}
        >
            <ScrollArea>
                <Stack spacing={3} style={{padding: theme.spacing(3)}}>
                    <Stack direction="row" spacing={2} style={{alignItems: "center"}}>
                        <Typography variant="h1" style={{flexGrow: 1}}>
                            UI Gallery
                        </Typography>
                        <GalleryColorScheme />
                    </Stack>

                    <Section title="Button">
                        <Stack direction="row" spacing={1}>
                            <Button onClick={() => {}}>Contained</Button>
                            <Button variant="outlined" onClick={() => {}}>
                                Outlined
                            </Button>
                            <Button variant="text" onClick={() => {}}>
                                Text
                            </Button>
                        </Stack>
                        <Stack direction="row" spacing={1}>
                            <Button startIcon={<HammerIcon />} onClick={() => {}}>
                                With icon
                            </Button>
                            <Button endIcon={<Trash2Icon />} onClick={() => {}}>
                                After
                            </Button>
                            <Button disabled onClick={() => {}}>
                                Disabled
                            </Button>
                            <Button loading onClick={() => {}}>
                                Loading
                            </Button>
                        </Stack>
                        <Stack direction="row" spacing={1}>
                            <Button color="error" startIcon={<Trash2Icon />} onClick={() => {}}>
                                Delete
                            </Button>
                            <Button color="error" variant="outlined" onClick={() => {}}>
                                Delete
                            </Button>
                            <Button color="success" variant="text" onClick={() => {}}>
                                Save
                            </Button>
                        </Stack>
                    </Section>

                    <Section title="Icon button">
                        <Stack direction="row" spacing={1}>
                            <Tooltip title="Search">
                                <IconButton onClick={() => {}}>
                                    <SearchIcon />
                                </IconButton>
                            </Tooltip>
                            <IconButton onClick={() => {}} disabled>
                                <SettingsIcon />
                            </IconButton>
                            <IconButton onClick={() => {}} loading>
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

                    <Section title="Icon">
                        <Stack direction="row" spacing={1} style={{alignItems: "center"}}>
                            <BookIcon />
                            <BookIcon size={24} />
                            <BookIcon size={32} />
                            <PaletteIcon color={theme.palette.primary.main} />
                            <PaletteIcon color={theme.palette.success.main} />
                            <PaletteIcon color={theme.palette.error.main} />
                        </Stack>
                    </Section>

                    <Section title="Text field">
                        <Stack spacing={1} style={{minWidth: 320}}>
                            <GalleryTextField label="Label" placeholder="Placeholder" />
                            <GalleryTextField label="With icon" startIcon={<SearchIcon />} />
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
                        <Stack direction="row" spacing={1} style={{alignItems: "center"}}>
                            <DropdownButton label="Actions">
                                <MenuItem onClick={() => {}}>Rename</MenuItem>
                                <MenuItem onClick={() => {}}>Duplicate</MenuItem>
                                <MenuItem onClick={() => {}} disabled>
                                    Archive
                                </MenuItem>
                                <MenuItem onClick={() => {}}>Delete</MenuItem>
                            </DropdownButton>
                            <DropdownButton label="Outlined" variant="outlined">
                                <MenuItem onClick={() => {}}>One</MenuItem>
                                <MenuItem onClick={() => {}}>Two</MenuItem>
                            </DropdownButton>
                            <DropdownButton icon={<MoreVerticalIcon />} align="end">
                                <MenuItem onClick={() => {}}>Right-aligned</MenuItem>
                                <MenuItem onClick={() => {}}>Delete</MenuItem>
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
                        <Card style={{maxWidth: 400}}>
                            <CardHeader
                                title="Headline"
                                subheader="Subheader"
                                action={
                                    <IconButton onClick={() => {}}>
                                        <PlusIcon />
                                    </IconButton>
                                }
                            />
                            <CardContent>
                                <Typography>{lorem}</Typography>
                            </CardContent>
                            <CardActions>
                                <Button variant="text" onClick={() => {}}>
                                    Do stuff
                                </Button>
                            </CardActions>
                        </Card>
                    </Section>

                    <Section title="Divider">
                        <div style={{display: "flex", flexDirection: "column", width: 300, gap: theme.spacing(1)}}>
                            <Typography>Above</Typography>
                            <Divider />
                            <Typography>Below</Typography>
                        </div>
                    </Section>

                    <Section title="Loading indicator">
                        <div
                            style={{
                                display: "flex",
                                width: 200,
                                height: 100,
                                borderWidth: 1,
                                borderColor: theme.palette.divider
                            }}
                        >
                            <LoadingIndicator />
                        </div>
                    </Section>

                    <Section title="Dialog">
                        <GalleryDialog />
                    </Section>
                </Stack>
            </ScrollArea>
        </div>
    );
};
