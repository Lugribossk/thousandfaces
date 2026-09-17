import React from "react";

import {LibraryLayout} from "../LibraryLayout.tsx";

import {CharacterList} from "./CharacterList.tsx";

/** The start page: every character, each opening its own page. */
export const CharactersPage: React.FunctionComponent = () => (
    <LibraryLayout active="characters">
        <CharacterList />
    </LibraryLayout>
);
