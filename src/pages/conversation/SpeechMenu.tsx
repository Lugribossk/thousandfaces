import {IconButton, Popover, Stack, Tooltip} from "@mui/material";
import React, {useState} from "react";
import {useTranslation} from "react-i18next";

import {useDb} from "../../db/useDb.ts";
import {Checkbox} from "../../ui/form/Checkbox.tsx";
import {VolumeOffIcon} from "../../ui/icons/Icons.tsx";
import {VolumeControl, VolumeIcon} from "../VolumeControl.tsx";

/**
 * The speaker button in the conversation header: whether this conversation's new replies are read aloud, and how loud.
 * Only there when a voice connection is active, since nothing would happen otherwise.
 */
export const SpeechMenu: React.FunctionComponent<{conversationId: string}> = ({conversationId}) => {
    const db = useDb("conversation", "setting");
    const [anchor, setAnchor] = useState<HTMLElement | null>(null);
    const {t} = useTranslation();
    const setting = db.findUnique(db.query.selectFrom("setting").select(["activeTtsConnectionId", "volume"]));
    const {readAloud} = db.findUnique(
        db.query.selectFrom("conversation").select("readAloud").where("id", "=", conversationId)
    );
    if (setting.activeTtsConnectionId === null) {
        return null;
    }
    const reading = readAloud === 1;

    return (
        <>
            <Tooltip title={t("speech.title")}>
                <IconButton onClick={event => setAnchor(event.currentTarget)} data-testid="speech-menu">
                    {reading && <VolumeIcon volume={setting.volume} />}
                    {!reading && <VolumeOffIcon />}
                </IconButton>
            </Tooltip>
            <Popover
                open={anchor !== null}
                anchorEl={anchor}
                onClose={() => setAnchor(null)}
                anchorOrigin={{vertical: "bottom", horizontal: "right"}}
                transformOrigin={{vertical: "top", horizontal: "right"}}
            >
                {/* Extra room at the bottom for the slider's mark label, which hangs below its track. */}
                <Stack spacing={1} sx={{p: 2, pb: 3, minWidth: 260}} data-testid="speech-popover">
                    <Checkbox
                        label={t("speech.readAloud")}
                        value={reading}
                        onChange={value =>
                            db.run(
                                db.query
                                    .updateTable("conversation")
                                    .set({readAloud: value ? 1 : 0})
                                    .where("id", "=", conversationId)
                            )
                        }
                        testId="read-replies"
                    />
                    <VolumeControl />
                </Stack>
            </Popover>
        </>
    );
};
