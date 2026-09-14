import {useState} from "react";

type Values = Record<string, unknown>;

/** Returns a message when the value is invalid. Gets all values too, for rules that span fields. */
type Validator<T extends Values, K extends keyof T> = (value: T[K], values: T) => string | false | undefined | null;

type UseFormOptions<T extends Values> = {
    initialValues: T;
    validate?: {[K in keyof T]?: Validator<T, K>};
    onSubmit: (values: T) => Promise<void> | void;
};

/** Spread onto a TextField, Checkbox or Select. onSubmit is for TextField's enter key, the others ignore it. */
type FieldProps<V> = {
    value: V;
    onChange: (value: V) => void;
    onSubmit: () => void;
    disabled: boolean;
    error?: boolean;
    helperText?: string;
};

type UseForm<T extends Values> = {
    values: T;
    /** Changes values from outside the inputs, e.g. after picking an image. */
    setValues: (values: Partial<T>) => void;
    field: <K extends keyof T & string>(name: K) => FieldProps<T[K]>;
    /**
     * Validates everything, showing the errors, and calls onSubmit if all is well. Overrides are merged into the values for
     * this submission only, for input that is not a field, like a composer's text.
     */
    submit: (overrides?: Partial<T>) => Promise<void>;
    /** Spread onto the Button that submits. */
    submitButton: {onClick: () => void; loading: boolean};
    submitting: boolean;
    /** What onSubmit last threw, cleared on the next submit. */
    submitError: Error | undefined;
    /** Whether the values differ from the initial ones, i.e. there is something to lose by leaving. */
    dirty: boolean;
};

/**
 * Form state for a dialog or screen with a submit step: values, validation shown once a field was edited or a submit was
 * attempted, and inputs disabled while the submit runs. Pages that save on every change do not need this.
 */
export const useForm = <T extends Values>({initialValues, validate = {}, onSubmit}: UseFormOptions<T>): UseForm<T> => {
    const [values, setAllValues] = useState(initialValues);
    // The values as first seen; the option is a fresh object on every render.
    const [initial] = useState(initialValues);
    const [touched, setTouched] = useState<ReadonlySet<keyof T>>(new Set());
    const [submitting, setSubmitting] = useState(false);
    const [submitError, setSubmitError] = useState<Error | undefined>(undefined);

    const errorOf = <K extends keyof T>(name: K, all: T): string | false | undefined | null =>
        validate[name]?.(all[name], all);

    const setValues = (changes: Partial<T>) => setAllValues(previous => ({...previous, ...changes}));

    const submit = async (overrides: Partial<T> = {}) => {
        const submitted = {...values, ...overrides};
        const names = Object.keys(validate) as (keyof T)[];
        if (names.some(name => errorOf(name, submitted))) {
            setTouched(new Set(Object.keys(submitted) as (keyof T)[]));
            return;
        }

        setSubmitting(true);
        setSubmitError(undefined);
        try {
            await onSubmit(submitted);
        } catch (error) {
            setSubmitError(error instanceof Error ? error : new Error(String(error)));
        } finally {
            setSubmitting(false);
        }
    };

    return {
        values,
        setValues,
        field: name => {
            const error = touched.has(name) ? errorOf(name, values) : undefined;
            return {
                value: values[name],
                onChange: value => {
                    setAllValues(previous => ({...previous, [name]: value}));
                    setTouched(previous => (previous.has(name) ? previous : new Set(previous).add(name)));
                },
                onSubmit: () => void submit(),
                disabled: submitting,
                // Only set while there is an error, so a static helperText on the element shows the rest of the time.
                ...(!error ? {} : {error: true, helperText: error})
            };
        },
        submit,
        submitButton: {onClick: () => void submit(), loading: submitting},
        submitting,
        submitError,
        // Values are plain data, so a serialization compares nested ones like greeting lists too.
        dirty: JSON.stringify(values) !== JSON.stringify(initial)
    };
};
