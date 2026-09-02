import {describe, expect, it, vi} from "vitest";
import {Router} from "wouter";
import {memoryLocation} from "wouter/memory-location";

import {List, ListItemButton} from "../../src/ui/List";
import {render} from "../utils";

describe("List", () => {
    it("shows primary and secondary text and reports clicks", async () => {
        const onClick = vi.fn();
        const {app, renderer} = await render(
            <List>
                <ListItemButton onClick={onClick} secondary="Sep 3, 2026" testId="item">
                    Perseus
                </ListItemButton>
                <ListItemButton onClick={() => {}} selected>
                    Theseus
                </ListItemButton>
            </List>
        );

        expect(renderer.findByText("Perseus")).toBeDefined();
        expect(renderer.findByText("Sep 3, 2026")).toBeDefined();

        await app.getByTestId("item").click();

        expect(onClick).toHaveBeenCalledTimes(1);
    });

    it("navigates to href when clicked", async () => {
        const location = memoryLocation({path: "/", record: true});
        const {app} = await render(
            <Router hook={location.hook}>
                <List>
                    <ListItemButton href="/characters/1" testId="item">
                        Perseus
                    </ListItemButton>
                </List>
            </Router>
        );

        await app.getByTestId("item").click();

        expect(location.history.at(-1)).toBe("/characters/1");
    });
});
