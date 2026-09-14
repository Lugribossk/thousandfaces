// @vitest-environment jsdom
import {Button, Stack, Typography} from "@mui/material";
import {waitFor} from "@testing-library/react";
import {describe, expect, it, vi} from "vitest";

import {TextField} from "../../../src/ui/form/TextField.tsx";
import {useForm} from "../../../src/ui/form/useForm.ts";
import {render} from "../../support/utils.tsx";

type Values = {name: string; nickname: string};

const Form = ({onSubmit}: {onSubmit: (values: Values) => Promise<void> | void}) => {
    const form = useForm<Values>({
        initialValues: {name: "", nickname: ""},
        validate: {name: value => !value.trim() && "A name is required."},
        onSubmit
    });

    return (
        <Stack sx={{width: 300}}>
            <TextField label="Name" helperText="Shown to others." testId="name" {...form.field("name")} />
            <TextField label="Nickname" testId="nickname" {...form.field("nickname")} />
            <Button data-testid="save" {...form.submitButton}>
                Save
            </Button>
            {form.submitError !== undefined && (
                <Typography data-testid="submit-error">{form.submitError.message}</Typography>
            )}
            <Typography data-testid="dirty">{form.dirty ? "dirty" : "clean"}</Typography>
        </Stack>
    );
};

describe("useForm", () => {
    it("shows the static helper text until a submit reveals the error", async () => {
        const onSubmit = vi.fn();
        const view = render(<Form onSubmit={onSubmit} />);
        expect(view.getByText("Shown to others.")).toBeDefined();

        await view.user.click(view.getByTestId("save"));

        expect(onSubmit).not.toHaveBeenCalled();
        expect(view.getByText("A name is required.")).toBeDefined();
    });

    it("shows the error once the field was edited to something invalid", async () => {
        const view = render(<Form onSubmit={() => {}} />);

        await view.user.type(view.getByTestId("name"), "Perseus");
        expect(view.queryByText("A name is required.")).toBeNull();

        await view.user.clear(view.getByTestId("name"));
        expect(view.queryByText("A name is required.")).not.toBeNull();
    });

    it("submits the values from enter in a field", async () => {
        const onSubmit = vi.fn();
        const view = render(<Form onSubmit={onSubmit} />);

        await view.user.type(view.getByTestId("name"), "Perseus");
        await view.user.type(view.getByTestId("nickname"), "Percy{Enter}");

        expect(onSubmit).toHaveBeenCalledWith({name: "Perseus", nickname: "Percy"});
    });

    it("is dirty while the values differ from the initial ones", async () => {
        const view = render(<Form onSubmit={() => {}} />);
        expect(view.getByTestId("dirty").textContent).toBe("clean");

        await view.user.type(view.getByTestId("name"), "P");
        expect(view.getByTestId("dirty").textContent).toBe("dirty");

        await view.user.clear(view.getByTestId("name"));
        expect(view.getByTestId("dirty").textContent).toBe("clean");
    });

    it("keeps what onSubmit threw", async () => {
        const view = render(
            <Form
                onSubmit={() => {
                    throw new Error("Server said no");
                }}
            />
        );

        await view.user.type(view.getByTestId("name"), "Perseus");
        await view.user.click(view.getByTestId("save"));

        await waitFor(() => expect(view.getByText("Server said no")).toBeDefined());
    });
});
