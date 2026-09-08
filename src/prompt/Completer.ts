/** A one-off request for text, as the utilities that suggest names, scenarios and characters send them. */
export type Completion = {
    systemPrompt?: string;
    prompt: string;
    /** Left to the provider's default when not given. */
    temperature?: number;
    /** A ceiling on the answer, for answers that must be complete to be usable, like JSON. */
    maxTokens?: number;
    /** Gets the answer so far while it streams in, at most every flush interval, for showing progress. */
    onPartial?: (text: string) => void;
    signal?: AbortSignal;
};

/** What the utilities need from the model: an answer, and the immersion prompt to keep the model willing. The Llm is one. */
export type Completer = {
    complete: (completion: Completion) => Promise<string>;
    immersionPrompt: () => Promise<string>;
};
