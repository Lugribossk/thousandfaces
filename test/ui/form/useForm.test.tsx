import {describe, expect, it, vi} from "vitest";

import {Button} from "../../../src/ui/button/Button.tsx";
import {TextField} from "../../../src/ui/form/TextField.tsx";
import {useForm} from "../../../src/ui/form/useForm";
import {render} from "../../utils";

type Values = {name: string; nickname: string};

const Form = ({onSubmit}: {onSubmit: (values: Values) => Promise<void> | void}) => {
    const form = useForm<Values>({
        initialValues: {name: "", nickname: ""},
        validate: {name: value => !value.trim() && "A name is required."},
        onSubmit
    });

    return (
        <div style={{display: "flex", flexDirection: "column", width: 300}}>
            <TextField label="Name" helperText="Shown to others." testId="name" {...form.field("name")} />
            <TextField label="Nickname" testId="nickname" {...form.field("nickname")} />
            <Button testId="save" {...form.submitButton}>
                Save
            </Button>
            {form.submitError !== undefined && <text testId="submit-error">{form.submitError.message}</text>}
        </div>
    );
};

describe("useForm", () => {
    it("shows the static helper text until a submit reveals the error", async () => {
        const onSubmit = vi.fn();
        const {app, renderer} = await render(<Form onSubmit={onSubmit} />);
        expect(renderer.findByText("Shown to others.")).toBeDefined();

        await app.getByTestId("save").click();

        expect(onSubmit).not.toHaveBeenCalled();
        expect(renderer.findByText("A name is required.")).toBeDefined();
    });

    it("shows the error once the field was edited to something invalid", async () => {
        const {app, renderer} = await render(<Form onSubmit={() => {}} />);

        await app.getByTestId("name").fill("Perseus");
        expect(renderer.findByText("A name is required.")).toBeUndefined();

        await app.getByTestId("name").fill("");
        expect(renderer.findByText("A name is required.")).toBeDefined();
    });

    it("submits the values from enter in a field", async () => {
        const onSubmit = vi.fn();
        const {app} = await render(<Form onSubmit={onSubmit} />);

        await app.getByTestId("name").fill("Perseus");
        await app.getByTestId("nickname").fill("Percy");
        await app.getByTestId("nickname").press("enter");

        expect(onSubmit).toHaveBeenCalledWith({name: "Perseus", nickname: "Percy"});
    });

    it("keeps what onSubmit threw", async () => {
        const {app, renderer} = await render(
            <Form
                onSubmit={() => {
                    throw new Error("Server said no");
                }}
            />
        );

        await app.getByTestId("name").fill("Perseus");
        await app.getByTestId("save").click();
        await app.getByTestId("submit-error").waitFor();

        expect(renderer.findByText("Server said no")).toBeDefined();
    });
});
