# pi-ai notes

Non-obvious @earendil-works/pi-ai behaviors found while wiring up generation, last checked against 1.10.0.

- The `openai-completions` API throws `No API key for provider` when the resolved key is empty, even for keyless local servers. `src/llm/llamacpp.ts` resolves a placeholder key for llama.cpp, which ignores it.
- Streams end with a `done` event or an `error` event; both carry the final `AssistantMessage`. A user abort arrives as an `error` event with `stopReason: "aborted"`, not as a thrown exception. Aborting before the stream starts (e.g. during a model list fetch) throws instead, so check `signal.aborted` in the catch.
- llama.cpp's `reasoning_content` field is mapped to `thinking_delta` events. Thinking is toggled per request with `chat_template_kwargs: {enable_thinking: true}`, which pi-ai emits from `compat.thinkingFormat: "chat-template"` plus `chatTemplateKwargs: {enable_thinking: {$var: "thinking.enabled"}}` when the stream options set `reasoning`. Verified against a server started with `--reasoning-format none`: the request override still returns the thinking separately.
- Passing `apiKey` in the stream options overrides whatever the provider's auth resolves, so connection rows can carry their own key without going through pi-ai's credential store.
- The final `AssistantMessage` carries `usage` with `input`, `output`, `cacheRead` and `cacheWrite`. `input` excludes the cached tokens, so the prompt size is the sum of the three. The `openai-completions` API asks for `stream_options.include_usage`, which llama.cpp honors, so usage arrives for streamed replies too. All zeros means the provider did not report it.
- Every `Model` has a `contextWindow`. pi-ai's built-in provider registries fill it in for hosted models; for llama.cpp it has to come from the server's `/v1/models` response, whose `meta.n_ctx` is the context size the server was started with.
- Tools work through `streamSimple` by putting them on `Context.tools`; no `compat` flag is needed for llama.cpp, and the thinking chat-template kwargs keep working alongside them. Tool calls arrive as `toolCall` blocks on the final message with parsed `arguments`. When a response has several calls, their `toolcall_delta` events interleave, so never concatenate deltas across calls; key them by `contentIndex` or just use the final message.
- `thinking_end` can arrive after `text_start` and `toolcall_start`, so it is not a phase boundary.
- Prefill through llama.cpp's chat endpoint (checked 2026-09-20 against gemma-4-31B): a trailing assistant message
  is rendered as an open turn by default, so the model continues it, and `prefill_assistant: false` changed nothing.
  `/apply-template` shows the rendered prompt. The response echoes the prefilled text, so it must not be appended
  again. Three shapes: `content` alone continues the text with an empty thinking channel; `reasoning_content` with
  `content: ""` continues the thinking; both together fix the thinking and continue the text.
- KoboldCpp (1.120, gemma-4-31B, checked 2026-09-20) prefills a trailing assistant message's `content` like llama.cpp
  does, and honors a `system` message in the middle of the history. A trailing `reasoning_content` is rendered into
  the prompt, the token count grows with it, but as a closed thought block: with `content: ""` the model opens a fresh
  thinking channel, and with content as well it continues the content. So no thinking prefill there. That run also
  returned the thinking inline in `content` as `<|channel>thought` rather than as `reasoning_content`, despite
  `jinja: true` and the chat template kwarg, unlike the 2026-09-10 run; the server setting behind that is not known.
- pi-ai passes a trailing assistant message with text through as is, so text prefill works from the `Context`. Thinking
  only reaches the payload when the message's `provider`, `api` and `model` equal the target model's and the block's
  `thinkingSignature` is `reasoning_content`; otherwise `transformMessages` drops the block (since 1.3). And an
  assistant message with thinking but no text is dropped as empty, so a thinking-only prefill needs the `onPayload`
  stream option, which gets the finished request body and can append `{role: "assistant", content: "",
  reasoning_content}` or a `system` message anywhere in `messages`. Gemma 4's template renders a system message in the
  middle of the history as its own turn. This is what `src/llm/payloadHook.ts` does. Verified through `streamSimple`:
  the echoed prefill arrives inside the first `thinking_delta` together with the first generated token, so the stored
  thinking starts with it without the app adding anything. The same works after a tool result: with a tool call,
  its response and then the open assistant message, Gemma 4's template renders the thinking channel open right after
  the response and the model continues the prefix, so the hook applies to tool continuations too.
- KoboldCpp (1.120, checked 2026-09-10 against gemma-4-31B-it) works through `openAICompletionsApi()` with exactly the llama.cpp
  model shape: `chat_template_kwargs: {enable_thinking: {$var: "thinking.enabled"}}` is honored, thinking comes back as
  `reasoning_content` and reaches pi-ai as `thinking_delta`, and `stream_options.include_usage` is answered. It ignores
  `reasoning_effort` and the native `think` flag, so the chat-template kwarg is the only way to toggle thinking; without it
  the model writes its reasoning into the prose instead. This needs the server's jinja templating, which
  `/api/extra/version` reports as `jinja: true`.
- A past assistant turn's `reasoning_content` is dropped when KoboldCpp renders the prompt: the same prompt token count
  with and without it. Thinking folded into the message text is not, and costs its full length, so stored thinking has to
  stay in the thinking channel. Not measured against llama.cpp yet.
- OpenCode Go (`opencodeGoProvider()`) works through `streamSimple` with the connection's key in the stream options like the others, but its API sends no CORS headers, so a browser origin cannot call it without main rewriting the response headers, see `main.ts`. Its `/v1/models` listing also answers 200 for a bad key, so a key can only be checked with an actual completion.
- `Models.streamSimple()` finds the provider by the model's `provider` id and never checks that the model is in that
  provider's catalog, so a `Model` copied from a catalog entry with another `id` streams fine. That is how a typed-in
  model id works for the catalog providers, see `catalogLookalike` in `src/llm/connections.ts`.
- The `openai-completions` API detects compat from the base URL when the model sets none: `deepseek.com`, `together`,
  `openrouter.ai`, `api.x.ai` and others get their thinking format and `max_tokens` field without configuration, which
  is what the generic OpenAI-compatible provider in `../src/llm/openaiCompatibleServer.ts` relies on. Everything else gets
  OpenAI's `reasoning_effort`, which unknown servers may ignore.
- `fauxProvider()` keeps a response queue per handle, so the handle must be reused across requests. Responses can be
  factories receiving what was sent, which is handy for asserting on it. Since 0.86 that is a `TranscriptContext`: the
  `Context`'s `systemPrompt` and `tools` are folded into a leading `system` message, read back with
  `getCurrentSystemPrompt()` and `getCurrentTools()`. `test/llm/Llm.test.ts` wraps `setResponses` to undo that.
- Since 0.86 `Message` includes a `system` role, which can also appear mid-conversation. The `openai-completions` API
  collapses later ones into the leading message unless the model's `compat.supportsMidConvoSystemMessages` is set,
  which is off for unknown servers, so the reminder still goes in through the payload hook.
- Since 1.5 the main entry no longer exports TypeBox's `Type`, so tools import it from `typebox`. `Tool.parameters` is
  any JSON Schema object, and `validateToolCall()` checks arguments with pi-schema rather than TypeBox.
- Since 1.5.1 the `openai-completions` API leaves `tools` out instead of sending `[]` when a request has no tools but
  the history has tool calls. `compat.requiresToolsWithToolHistory` brings the empty array back for servers that want it.
- The built-in catalogs lose models as providers retire them, `claude-sonnet-4-5` went between 1.1 and 1.10. A saved
  connection with such an id still resolves through `catalogLookalike`.
