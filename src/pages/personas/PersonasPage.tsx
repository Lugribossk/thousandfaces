import {Box, Button, Card, CardActionArea, CardContent, Typography} from "@mui/material";

import {useDb} from "../../db/useDb.ts";
import {PageHeader} from "../../ui/PageHeader.tsx";
import {ScrollArea} from "../../ui/ScrollArea.tsx";
import {PlusIcon} from "../../ui/icons/Icons.tsx";
import {LibraryLayout} from "../LibraryLayout.tsx";
import {PortraitAvatar} from "../PortraitAvatar.tsx";

/** The personas the user can play. Each new conversation picks one and copies its description into its prompt. */
export const PersonasPage = () => {
    const db = useDb("image", "persona");
    const personas = db.findAll(db.query.selectFrom("persona").selectAll().orderBy("createdAt"));

    return (
        <LibraryLayout active="personas">
            <PageHeader title="Personas" variant="h3">
                <Button variant="contained" startIcon={<PlusIcon />} href="/personas/new" data-testid="add-persona">
                    Add persona
                </Button>
            </PageHeader>
            <ScrollArea spacing={2} padding={2} data-testid="persona-list">
                <Typography color="text.secondary" sx={{maxWidth: 720}}>
                    A persona is who you play in a conversation. It has a name and description that is sent to the
                    model.
                </Typography>
                {personas.map(persona => (
                    <Card key={persona.id}>
                        <CardActionArea href={`/personas/${persona.id}/edit`} data-testid="persona">
                            <CardContent sx={{py: 1.5, display: "flex", alignItems: "center", gap: 1.5}}>
                                <PortraitAvatar imageId={persona.avatarImageId} name={persona.name} size={40} />
                                <Box sx={{minWidth: 0}}>
                                    <Typography variant="subtitle1" noWrap sx={{lineHeight: 1.3}}>
                                        {persona.name}
                                    </Typography>
                                    <Typography variant="body2" color="text.secondary" noWrap>
                                        {persona.description || "No description"}
                                    </Typography>
                                </Box>
                            </CardContent>
                        </CardActionArea>
                    </Card>
                ))}
            </ScrollArea>
        </LibraryLayout>
    );
};
