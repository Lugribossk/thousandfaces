# pi-ai notes

Non-obvious @earendil-works/pi-ai behaviors found while wiring up generation, last checked against 0.84.4.

- The `openai-completions` API throws `No API key for provider` when the resolved key is empty, even for keyless local servers. `src/llm/connections.ts` resolves a placeholder key for llama.cpp, which ignores it.
- Streams end with a `done` event or an `error` event; both carry the final `AssistantMessage`. A user abort arrives as an `error` event with `stopReason: "aborted"`, not as a thrown exception. Aborting before the stream starts (e.g. during a model list fetch) throws instead, so check `signal.aborted` in the catch.
- llama.cpp's `reasoning_content` field is mapped to `thinking_delta` events. Thinking is toggled per request with `chat_template_kwargs: {enable_thinking: true}`, which pi-ai emits from `compat.thinkingFormat: "chat-template"` plus `chatTemplateKwargs: {enable_thinking: {$var: "thinking.enabled"}}` when the stream options set `reasoning`. Verified against a server started with `--reasoning-format none`: the request override still returns the thinking separately.
- Passing `apiKey` in the stream options overrides whatever the provider's auth resolves, so connection rows can carry their own key without going through pi-ai's credential store.
- The final `AssistantMessage` carries `usage` with `input`, `output`, `cacheRead` and `cacheWrite`. `input` excludes the cached tokens, so the prompt size is the sum of the three. The `openai-completions` API asks for `stream_options.include_usage`, which llama.cpp honors, so usage arrives for streamed replies too. All zeros means the provider did not report it.
- Every `Model` has a `contextWindow`. pi-ai's built-in provider registries fill it in for hosted models; for llama.cpp it has to come from the server's `/v1/models` response, whose `meta.n_ctx` is the context size the server was started with.
- `fauxProvider()` keeps a response queue per handle, so the handle must be reused across requests. Responses can be factories receiving the `Context`, which is handy for asserting what was sent.
