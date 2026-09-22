import {Slider, Stack, Tooltip} from "@mui/material";
import React from "react";
import {useTranslation} from "react-i18next";

import {useDb} from "../db/useDb.ts";
import {Volume1Icon, Volume2Icon, VolumeXIcon} from "../ui/icons/Icons.tsx";

/** Above 1 the player boosts the sound with a limiter behind it, so this is how far that goes. */
const maxVolume = 1.5;

/** The speech volume slider, saved as it moves since the setting takes effect on the player right away. */
export const VolumeControl: React.FunctionComponent<{sx?: object}> = ({sx}) => {
    const db = useDb("setting");
    const {t} = useTranslation();
    const {volume} = db.findUnique(db.query.selectFrom("setting").select("volume"));
    const setVolume = (value: number) =>
        db.run(db.query.updateTable("setting").set({volume: value}).where("id", "=", 1));

    return (
        <Tooltip title={t("speech.volume")}>
            <Stack direction="row" spacing={1.5} sx={{alignItems: "center", minWidth: 160, ...sx}}>
                <VolumeIcon volume={volume} />
                <Slider
                    value={volume}
                    onChange={(_event, value) => setVolume(value)}
                    min={0}
                    max={maxVolume}
                    step={0.05}
                    // The mark shows where the boost begins, which the player limits so it does not distort.
                    marks={[{value: 1, label: "100%"}]}
                    valueLabelDisplay="auto"
                    valueLabelFormat={value => `${Math.round(value * 100)}%`}
                    size="small"
                    aria-label={t("speech.volume")}
                    // Without the room Mui reserves under a labelled mark, the slider is as tall as its track alone, so
                    // the icon centers on the track rather than on track plus label.
                    sx={{
                        "&.MuiSlider-marked": {mb: 0},
                        // Only a caption for the mark, so it neither jumps the thumb when clicked nor hangs far below.
                        "& .MuiSlider-markLabel": {fontSize: "0.7rem", top: 20, pointerEvents: "none"}
                    }}
                    data-testid="volume-slider"
                />
            </Stack>
        </Tooltip>
    );
};

/** A speaker at three levels, so the icon shows the volume where the slider is not. */
export const VolumeIcon: React.FunctionComponent<{volume: number; fontSize?: "inherit" | "small" | "medium"}> = ({
    volume,
    fontSize
}) => {
    if (volume === 0) {
        return <VolumeXIcon fontSize={fontSize} />;
    }
    if (volume < 0.5) {
        return <Volume1Icon fontSize={fontSize} />;
    }
    return <Volume2Icon fontSize={fontSize} />;
};
