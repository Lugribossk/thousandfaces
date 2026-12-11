import {Button, ButtonGroup, Menu} from "@mui/material";
import React, {type ReactNode, useState} from "react";
import {useTranslation} from "react-i18next";

import {ChevronDownIcon} from "../icons/Icons.tsx";

/** A Button for the usual action, joined to a narrow one that opens a Menu of other ways to do it. */
export const SplitButton: React.FunctionComponent<{
    label: string;
    onClick: () => void;
    /** Mui MenuItems with an onClick each. The menu closes when one is picked. */
    children: ReactNode;
    disabled?: boolean;
    /** The narrow button gets this with "-menu" added. */
    testId: string;
}> = ({label, onClick, children, disabled, testId}) => {
    const [anchor, setAnchor] = useState<HTMLElement | null>(null);
    const {t} = useTranslation();
    const close = () => setAnchor(null);

    return (
        <>
            <ButtonGroup variant="contained" disableElevation disabled={disabled} sx={{flexShrink: 0}}>
                <Button onClick={onClick} data-testid={testId}>
                    {label}
                </Button>
                <Button
                    onClick={event => setAnchor(event.currentTarget)}
                    aria-label={t("common.moreOptions")}
                    aria-haspopup="menu"
                    sx={{px: 0.5}}
                    data-testid={`${testId}-menu`}
                >
                    <ChevronDownIcon fontSize="small" />
                </Button>
            </ButtonGroup>
            <Menu
                open={anchor !== null}
                anchorEl={anchor}
                onClose={close}
                onClick={close}
                anchorOrigin={{vertical: "bottom", horizontal: "right"}}
                transformOrigin={{vertical: "top", horizontal: "right"}}
            >
                {children}
            </Menu>
        </>
    );
};
