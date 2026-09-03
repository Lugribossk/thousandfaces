# pi-ai notes

Non-obvious @earendil-works/pi-ai behaviors found while wiring up generation, last checked against 0.84.4.

- The `openai-completions` API throws `No API key for provider` when the resolved key is empty, even for keyless local servers. `src/llm/connections.ts` resolves a placeholder key for llama.cpp, which ignores it.
- Streams end with a `done` event or an `error` event; both carry the final `AssistantMessage`. A user abort arrives as an `error` event with `stopReason: "aborted"`, not as a thrown exception. Aborting before the stream starts (e.g. during a model list fetch) throws instead, so check `signal.aborted` in the catch.
- llama.cpp's `reasoning_content` field is mapped to `thinking_delta` events. Thinking is toggled per request with `chat_template_kwargs: {enable_thinking: true}`, which pi-ai emits from `compat.thinkingFormat: "chat-template"` plus `chatTemplateKwargs: {enable_thinking: {$var: "thinking.enabled"}}` when the stream options set `reasoning`. Verified against a server started with `--reasoning-format none`: the request override still returns the thinking separately.
- Passing `apiKey` in the stream options overrides whatever the provider's auth resolves, so connection rows can carry their own key without going through pi-ai's credential store.
- `fauxProvider()` keeps a response queue per handle, so the handle must be reused across requests. Responses can be factories receiving the `Context`, which is handy for asserting what was sent.
