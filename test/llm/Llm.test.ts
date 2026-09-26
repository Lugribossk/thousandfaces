import {fauxAssistantMessage, fauxProvider, fauxText, fauxThinking, fauxToolCall} from "@earendil-works/pi-ai";
import type {Context} from "@earendil-works/pi-ai";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {dbNow} from "../../src/data/timestamps.ts";
import type {Database} from "../../src/db/Database.ts";
import type {Message} from "../../src/db/schema.ts";
import {ActiveModelStore} from "../../src/llm/ActiveModelStore.ts";
import {Llm} from "../../src/llm/Llm.ts";
import type {ResolveModel} from "../../src/llm/ResolvedModel.ts";
import {defaultImmersionPrompt} from "../../src/prompt/promptTextDefaults.ts";
import {createTestDatabase} from "../support/utils.tsx";

describe("Llm", () => {
    let db: Database;
    let characterId: string;
    let conversationId: string;
    // Fast enough for tests while still streaming in several deltas.
    const faux = fauxProvider({tokensPerSecond: 2000});
    const resolveFaux: ResolveModel = async () => ({provider: faux.provider, model: faux.getModel()});
    const createLlm = (resolve: ResolveModel = resolveFaux) => new Llm(db, new ActiveModelStore(db, resolve));

    const replies = () =>
        db.findAll(
            db.query
                .selectFrom("message")
                .selectAll()
                .where("conversationId", "=", conversationId)
                .where("role", "=", "assistant")
                .where("completedAt", "is not", null)
                .orderBy("createdAt")
        );

    const insertMessage = (role: Message["role"], content: string, parentId: string | null = null) =>
        db.run(
            db.query
                .insertInto("message")
                .values({conversationId, role, content, parentId, completedAt: dbNow})
                .returning("id")
        ).id;

    beforeEach(async () => {
        db = await createTestDatabase();
        ({id: characterId} = db.run(
            db.query.insertInto("character").values({name: "Perseus", prompt: "A hero."}).returning("id")
        ));
        conversationId = db.run(
            db.query
                .insertInto("conversation")
                .values({characterId, name: "Conversation 1", prompt: "You are Perseus."})
                .returning("id")
        ).id;
        // Replies need an active connection, which the injected resolver then ignores.
        const {id: connectionId} = db.run(
            db.query.insertInto("connection").values({name: "Dummy", provider: "faux"}).returning("id")
        );
        db.run(db.query.updateTable("setting").set({activeConnectionId: connectionId}).where("id", "=", 1));
        faux.setResponses([]);
    });

    afterEach(() => {
        vi.restoreAllMocks();
        performance.clearMeasures();
    });

    /** Starts recording, and reads back the names of the generation phases that landed on the LLM track, in order. */
    const recordPhases = (): (() => string[]) => {
        const {calls} = vi.spyOn(performance, "measure").mock;
        return () =>
            calls
                .filter(([, options]) => typeof options === "object" && options.detail.devtools.track === "LLM")
                .map(([name]) => name);
    };

    it("records the phases of a generation on the LLM track", async () => {
        const userId = insertMessage("user", "Hello");
        faux.setResponses([fauxAssistantMessage([fauxThinking("Greet back."), fauxText("Hello there.")])]);
        const phases = recordPhases();

        await createLlm().reply(userId);

        expect(phases()).toEqual(["resolve model", "build prompt", "wait for first token", "stream"]);
    });

    it("times the wait for each request separately when the model only calls tools", async () => {
        const userId = insertMessage("user", "My name is Bo.");
        faux.setResponses([
            fauxAssistantMessage([fauxToolCall("remember", {content: "The user's name is Bo."})], {
                stopReason: "toolUse"
            }),
            fauxAssistantMessage("Well met, Bo.")
        ]);
        const phases = recordPhases();

        await createLlm().reply(userId);

        // The first request streamed nothing, so it is all wait, and the tool run gets a phase of its own.
        expect(phases()).toEqual([
            "resolve model",
            "build prompt",
            "wait for reply",
            "run tools",
            "wait for first token",
            "stream"
        ]);
    });

    it("records a failed generation as its own phase", async () => {
        const userId = insertMessage("user", "Hello");
        const failing: ResolveModel = async () => {
            throw new Error("Connection refused");
        };
        const phases = recordPhases();

        await createLlm(failing).reply(userId);

        expect(phases()).toEqual(["failed"]);
    });

    it("streams the reply into a message row and completes it", async () => {
        const userId = insertMessage("user", "Hello");
        faux.setResponses([fauxAssistantMessage([fauxThinking("Greet back."), fauxText("Hello there, traveler.")])]);
        const llm = createLlm();

        const generation = llm.reply(userId);
        expect(llm.generation?.conversationId).toBe(conversationId);
        const pending = db.findUnique(
            db.query.selectFrom("message").selectAll().where("id", "=", llm.generation!.messageId)
        );
        expect(pending).toMatchObject({role: "assistant", parentId: userId, content: null, completedAt: null});

        await generation;

        expect(llm.generation).toBeUndefined();
        const reply = replies()[0]!;
        expect(reply).toMatchObject({
            content: "Hello there, traveler.",
            thinking: "Greet back.",
            error: null,
            model: faux.getModel().id
        });
    });

    it("records the token usage the provider reports on the reply", async () => {
        const userId = insertMessage("user", "Hello there, how are you doing today?");
        faux.setResponses([fauxAssistantMessage("I am doing well, thank you for asking.")]);

        await createLlm().reply(userId);

        const reply = replies()[0]!;
        expect(reply.promptTokens).toBeGreaterThan(0);
        expect(reply.completionTokens).toBeGreaterThan(0);
    });

    it("calibrates the model's characters per token from the reported prompt size", async () => {
        const userId = insertMessage("user", "word ".repeat(1000));
        faux.setResponses([fauxAssistantMessage("Hi")]);

        await createLlm().reply(userId);

        const calibration = db.findOne(
            db.query.selectFrom("tokenCalibration").selectAll().where("model", "=", faux.getModel().id)
        );
        expect(calibration?.samples).toBe(1);
        expect(calibration?.charsPerToken).toBeGreaterThan(1.5);
        expect(calibration?.charsPerToken).toBeLessThan(8);
    });

    it("fails the reply when the prompt leaves no room in the model's context", async () => {
        const userId = insertMessage("user", "word ".repeat(1000));
        const small: ResolveModel = async () => ({
            provider: faux.provider,
            model: {...faux.getModel(), contextWindow: 3000}
        });
        faux.setResponses([fauxAssistantMessage("Never sent")]);

        await createLlm(small).reply(userId);

        expect(replies()[0]!.error).toContain("no longer fits the model's context");
        expect(replies()[0]!.content).toBeNull();
    });

    it("sends the summary in place of the messages up to its anchor", async () => {
        const first = insertMessage("user", "Old talk");
        const second = insertMessage("assistant", "Old reply", first);
        const third = insertMessage("user", "New talk", second);
        db.run(
            db.query
                .insertInto("summary")
                .values({conversationId, anchorMessageId: second, content: "They talked of old things."})
        );
        faux.setResponses([
            context =>
                fauxAssistantMessage(
                    `${context.systemPrompt}|${context.messages.map(message => message.content as string).join(",")}`
                )
        ]);

        await createLlm().reply(third);

        const reply = db.findUnique(db.query.selectFrom("message").selectAll().where("parentId", "=", third));
        expect(reply.content).toBe(
            "You are Perseus.\n\nWhat has happened so far, before the messages below:\nThey talked of old things.|New talk"
        );
    });

    it("resolves the model once per connection, and again after a failed reply", async () => {
        let resolutions = 0;
        const counting: ResolveModel = async (...args) => {
            resolutions++;
            return resolveFaux(...args);
        };
        const llm = createLlm(counting);
        const userId = insertMessage("user", "Hello");

        await llm.activeModel.promise();
        faux.setResponses([fauxAssistantMessage("Hi"), fauxAssistantMessage("A name")]);
        await llm.reply(userId);
        await llm.complete({prompt: "Name this"});
        expect(resolutions).toBe(1);

        faux.setResponses([fauxAssistantMessage("", {stopReason: "error", errorMessage: "Gone"})]);
        await llm.reply(userId);
        faux.setResponses([fauxAssistantMessage("Hi again")]);
        await llm.reply(userId);
        expect(resolutions).toBe(2);
    });

    it("gives the matched profile's immersion prompt for the creators", async () => {
        const llm = createLlm();
        // Nothing matches the faux model yet, so the seeded catch-all profile applies.
        expect(await llm.immersionPrompt()).toBe(defaultImmersionPrompt);

        db.run(
            db.query.insertInto("modelProfile").values({
                name: "Faux",
                pattern: faux.getModel().id,
                roleplayPrompt: "",
                immersionPrompt: "Commit to it."
            })
        );

        expect(await llm.immersionPrompt()).toBe("Commit to it.");
    });

    it("sends the immersion prompt last in the system prompt", async () => {
        db.run(
            db.query
                .updateTable("conversation")
                .set({immersionPrompt: "Never break character."})
                .where("id", "=", conversationId)
        );
        const userId = insertMessage("user", "Hello");
        faux.setResponses([context => fauxAssistantMessage(context.systemPrompt ?? "")]);

        await createLlm().reply(userId);

        expect(replies()[0]!.content).toBe("You are Perseus.\n\nNever break character.");
    });

    it("makes the reply the conversation's active leaf as soon as it starts", async () => {
        const userId = insertMessage("user", "Hello");
        faux.setResponses([fauxAssistantMessage("Hi")]);
        const llm = createLlm();

        const generation = llm.reply(userId);
        const activeLeafId = () =>
            db.findUnique(db.query.selectFrom("conversation").select("activeLeafId").where("id", "=", conversationId))
                .activeLeafId;
        expect(activeLeafId()).toBe(llm.generation!.messageId);

        await generation;

        expect(activeLeafId()).toBe(replies()[0]!.id);
    });

    it("can leave the active leaf alone, for another take generated in the background", async () => {
        const userId = insertMessage("user", "Hello");
        const shown = insertMessage("assistant", "Take one", userId);
        db.run(db.query.updateTable("conversation").set({activeLeafId: shown}).where("id", "=", conversationId));
        faux.setResponses([fauxAssistantMessage("Take two")]);

        await createLlm().reply(userId, {activate: false});

        expect(
            db.findUnique(db.query.selectFrom("conversation").select("activeLeafId").where("id", "=", conversationId))
                .activeLeafId
        ).toBe(shown);
        expect(
            replies()
                .map(reply => reply.content)
                .sort((a, b) => a!.localeCompare(b!))
        ).toEqual(["Take one", "Take two"]);
    });

    it("sends the prompt and the parent chain as context", async () => {
        const first = insertMessage("user", "One");
        const second = insertMessage("assistant", "Two", first);
        const third = insertMessage("user", "Three", second);
        // Not part of the chain, so it must be left out.
        insertMessage("user", "Other branch", first);
        faux.setResponses([
            context => {
                const texts = context.messages.map(message =>
                    typeof message.content === "string"
                        ? message.content
                        : message.content.map(block => (block.type === "text" ? block.text : "")).join("")
                );
                return fauxAssistantMessage(`${context.systemPrompt}|${texts.join(",")}`);
            }
        ]);

        await createLlm().reply(third);

        // Looked up by parent since the seeded reply may share its millisecond timestamp with the generated one.
        const reply = db.findUnique(db.query.selectFrom("message").selectAll().where("parentId", "=", third));
        expect(reply.content).toBe("You are Perseus.|One,Two,Three");
    });

    it("resolves the name macros in the prompt and messages", async () => {
        db.run(
            db.query
                .updateTable("conversation")
                .set({prompt: "You are {{char}} talking to {{user}}."})
                .where("id", "=", conversationId)
        );
        const userId = insertMessage("user", "Hello {{char}}");
        faux.setResponses([
            context => {
                const first = context.messages[0]!;
                return fauxAssistantMessage(`${context.systemPrompt}|${first.content as string}`);
            }
        ]);

        await createLlm().reply(userId);

        expect(replies()[0]!.content).toBe("You are Perseus talking to User.|Hello Perseus");
    });

    describe("rewrite", () => {
        /** The texts of the context's messages, in order, for seeing what the rewrite prompt was made of. */
        const contextTexts = (context: Context) =>
            context.messages.map(message =>
                typeof message.content === "string"
                    ? message.content
                    : message.content.map(block => (block.type === "text" ? block.text : "")).join("")
            );

        it("rewrites a reply into a sibling of it", async () => {
            const first = insertMessage("user", "Hello");
            const draft = insertMessage("assistant", "Take one.", first);
            let seen: {system: string; texts: string[]; toolCount: number} | undefined;
            faux.setResponses([
                context => {
                    seen = {
                        system: context.systemPrompt ?? "",
                        texts: contextTexts(context),
                        toolCount: context.tools?.length ?? 0
                    };
                    return fauxAssistantMessage("Take two.");
                }
            ]);

            await createLlm().rewrite(draft, "make it shorter");

            const siblings = db.findAll(
                db.query
                    .selectFrom("message")
                    .select(["id", "content"])
                    .where("parentId", "=", first)
                    .where("role", "=", "assistant")
                    .where("completedAt", "is not", null)
            );
            // Sorted because the draft and its rewrite can share a subsecond timestamp.
            expect(siblings.map(sibling => sibling.content ?? "").sort((a, b) => a.localeCompare(b))).toEqual([
                "Take one.",
                "Take two."
            ]);
            // The rewrite is the active leaf, the draft stays as a swipeable alternative.
            const rewritten = siblings.find(sibling => sibling.content === "Take two.")!;
            expect(
                db.findUnique(
                    db.query.selectFrom("conversation").select("activeLeafId").where("id", "=", conversationId)
                ).activeLeafId
            ).toBe(rewritten.id);
            expect(seen!.system).toBe("You are Perseus.");
            expect(seen!.texts.at(-1)).toContain("Rewrite it following this direction: make it shorter");
            expect(seen!.texts.at(-1)).toContain("The last message above is the current draft of Perseus's reply.");
            expect(seen!.texts.at(-2)).toBe("Take one.");
            // Rewrites are pure text revisions: no tools, so no remember or show_image.
            expect(seen!.toolCount).toBe(0);
        });

        it("asks for a different approach when the direction is empty", async () => {
            const first = insertMessage("user", "Hello");
            const draft = insertMessage("assistant", "Take one.", first);
            faux.setResponses([context => fauxAssistantMessage(contextTexts(context).at(-1)!)]);

            await createLlm().rewrite(draft, "");

            // Looked up by id so the same-millisecond draft is not picked up.
            const rewritten = db.findOne(
                db.query
                    .selectFrom("message")
                    .select("content")
                    .where("conversationId", "=", conversationId)
                    .where("role", "=", "assistant")
                    .where("id", "!=", draft)
            );
            expect(rewritten!.content).toContain("substantially different approach");
            expect(rewritten!.content).toContain("Rewrite it");
        });
    });

    describe("continue", () => {
        const contextTexts = (context: Context) =>
            context.messages.map(message =>
                typeof message.content === "string"
                    ? message.content
                    : message.content.map(block => (block.type === "text" ? block.text : "")).join("")
            );

        it("appends the continuation to the reply in place", async () => {
            const first = insertMessage("user", "Hello");
            const reply = insertMessage("assistant", "The fire cracks.", first);
            db.run(db.query.updateTable("message").set({thinking: "Open quietly."}).where("id", "=", reply));
            let seen: {texts: string[]; toolCount: number} | undefined;
            faux.setResponses([
                context => {
                    seen = {texts: contextTexts(context), toolCount: context.tools?.length ?? 0};
                    return fauxAssistantMessage([fauxThinking("Add the dog."), fauxText("Somewhere a dog barks.")]);
                }
            ]);
            const llm = createLlm();

            const generation = llm.continue(reply);
            // The same row goes pending again rather than a new one being added.
            expect(llm.generation?.messageId).toBe(reply);
            await generation;

            expect(replies()).toHaveLength(1);
            expect(replies()[0]).toMatchObject({
                id: reply,
                content: "The fire cracks. Somewhere a dog barks.",
                thinking: "Open quietly.\n\nAdd the dog.",
                error: null
            });
            expect(seen!.texts.at(-2)).toBe("The fire cracks.");
            expect(seen!.texts.at(-1)).toContain("Perseus's reply so far");
            expect(seen!.toolCount).toBe(0);
        });

        it("keeps the existing text when the continuation fails", async () => {
            const first = insertMessage("user", "Hello");
            const reply = insertMessage("assistant", "The fire cracks.", first);
            faux.setResponses([fauxAssistantMessage("", {stopReason: "error", errorMessage: "Gone"})]);

            await createLlm().continue(reply);

            expect(replies()[0]).toMatchObject({content: "The fire cracks.", error: "Gone"});
        });
    });

    describe("memories", () => {
        const memories = () =>
            db.findAll(db.query.selectFrom("memory").selectAll().where("characterId", "=", characterId));
        const addMemory = (content: string, sourceMessageId: string | null) =>
            db.run(db.query.insertInto("memory").values({characterId, content, sourceMessageId}));
        /** Replies with the system prompt so the test can see which memories were sent. */
        const echoSystemPrompt = () => faux.setResponses([context => fauxAssistantMessage(context.systemPrompt ?? "")]);

        it("appends the memories on the parent chain to the system prompt", async () => {
            const first = insertMessage("user", "I am allergic to shellfish.");
            const second = insertMessage("assistant", "Noted.", first);
            const third = insertMessage("user", "Dinner?", second);
            addMemory("{{user}} is allergic to shellfish.", second);
            echoSystemPrompt();

            await createLlm().reply(third);

            const reply = db.findUnique(db.query.selectFrom("message").selectAll().where("parentId", "=", third));
            expect(reply.content).toBe(
                "You are Perseus.\n\nWhat Perseus remembers from earlier:\n- User is allergic to shellfish."
            );
        });

        it("leaves out memories from branches that were swiped away", async () => {
            const first = insertMessage("user", "Hello");
            const kept = insertMessage("assistant", "Take two", first);
            const swipedAway = insertMessage("assistant", "Take one", first);
            const next = insertMessage("user", "Go on", kept);
            addMemory("From the kept branch", kept);
            addMemory("From the swiped-away branch", swipedAway);
            echoSystemPrompt();

            await createLlm().reply(next);

            const reply = db.findUnique(db.query.selectFrom("message").selectAll().where("parentId", "=", next));
            expect(reply.content).toContain("From the kept branch");
            expect(reply.content).not.toContain("swiped-away");
        });

        it("includes memories from the active branch of the character's other conversations", async () => {
            const insertConversation = (ownCharacterId: string) =>
                db.run(
                    db.query
                        .insertInto("conversation")
                        .values({characterId: ownCharacterId, name: "Other", prompt: ""})
                        .returning("id")
                ).id;
            const insertReply = (ownConversationId: string, content: string) =>
                db.run(
                    db.query
                        .insertInto("message")
                        .values({conversationId: ownConversationId, role: "assistant", content, completedAt: dbNow})
                        .returning("id")
                ).id;
            // An earlier conversation with two branches, of which the second is active.
            const earlier = insertConversation(characterId);
            const inactive = insertReply(earlier, "Inactive branch");
            const active = insertReply(earlier, "Active branch");
            db.run(db.query.updateTable("conversation").set({activeLeafId: active}).where("id", "=", earlier));
            addMemory("From the earlier conversation's active branch", active);
            addMemory("From the earlier conversation's inactive branch", inactive);
            // Another character's conversation, whose memories belong to that character.
            const {id: otherCharacterId} = db.run(
                db.query.insertInto("character").values({name: "Theseus", prompt: "Another hero."}).returning("id")
            );
            const others = insertConversation(otherCharacterId);
            const othersReply = insertReply(others, "Hi");
            db.run(db.query.updateTable("conversation").set({activeLeafId: othersReply}).where("id", "=", others));
            db.run(
                db.query
                    .insertInto("memory")
                    .values({characterId: otherCharacterId, content: "Theseus' memory", sourceMessageId: othersReply})
            );
            addMemory("Added by hand", null);
            const userId = insertMessage("user", "Hello");
            echoSystemPrompt();

            await createLlm().reply(userId);

            const reply = db.findUnique(db.query.selectFrom("message").selectAll().where("parentId", "=", userId));
            expect(reply.content).toContain("From the earlier conversation's active branch");
            expect(reply.content).toContain("Added by hand");
            expect(reply.content).not.toContain("inactive branch");
            expect(reply.content).not.toContain("Theseus");
        });

        it("saves a memory when the model calls the remember tool alongside its reply", async () => {
            const userId = insertMessage("user", "My name is Bo.");
            faux.setResponses([
                fauxAssistantMessage([
                    fauxText("Well met, Bo."),
                    fauxToolCall("remember", {content: "The user's name is Bo."})
                ])
            ]);

            await createLlm().reply(userId);

            const reply = replies()[0]!;
            expect(reply.content).toBe("Well met, Bo.");
            expect(memories()).toMatchObject([{content: "The user's name is Bo.", sourceMessageId: reply.id}]);
        });

        it("lets the model continue once when it only called the tool and wrote nothing", async () => {
            const userId = insertMessage("user", "My name is Bo.");
            faux.setResponses([
                fauxAssistantMessage([fauxToolCall("remember", {content: "The user's name is Bo."})], {
                    stopReason: "toolUse"
                }),
                context => {
                    const last = context.messages.at(-1);
                    const result = last?.role === "toolResult" ? last.content[0] : undefined;
                    return fauxAssistantMessage(`Well met, Bo. (${result?.type === "text" ? result.text : "?"})`);
                }
            ]);

            await createLlm().reply(userId);

            expect(replies()).toHaveLength(1);
            expect(replies()[0]!.content).toBe("Well met, Bo. (Remembered.)");
            expect(memories()).toHaveLength(1);
        });

        it("gives up with an error when the continuations only call the tool again", async () => {
            const userId = insertMessage("user", "My name is Bo.");
            const onlyTool = () =>
                fauxAssistantMessage([fauxToolCall("remember", {content: "The user's name is Bo."})], {
                    stopReason: "toolUse"
                });
            faux.setResponses([onlyTool(), onlyTool(), onlyTool(), fauxAssistantMessage("Never sent")]);

            await createLlm().reply(userId);

            const reply = replies()[0]!;
            expect(reply.content).toBeNull();
            expect(reply.error).toBe("The model only called tools and wrote no text.");
            expect(memories()).toHaveLength(3);
        });

        it("rejects malformed and unknown tool calls without failing the reply", async () => {
            const userId = insertMessage("user", "Hello");
            faux.setResponses([
                fauxAssistantMessage([
                    fauxText("Hi."),
                    fauxToolCall("remember", {content: "   "}),
                    fauxToolCall("teleport", {to: "Argos"})
                ])
            ]);

            await createLlm().reply(userId);

            expect(replies()[0]).toMatchObject({content: "Hi.", error: null});
            expect(memories()).toHaveLength(0);
        });
    });

    it("sends the conversation's temperature and sampling parameters", async () => {
        db.run(
            db.query
                .updateTable("conversation")
                .set({temperature: 0.3, samplingParams: '{"top_k": 5}'})
                .where("id", "=", conversationId)
        );
        const userId = insertMessage("user", "Hello");
        faux.setResponses([
            (_context, options) =>
                fauxAssistantMessage(`${options?.temperature}|${JSON.stringify(options?.samplingParams)}`)
        ]);

        await createLlm().reply(userId);

        expect(replies()[0]!.content).toBe('0.3|{"top_k":5}');
    });

    it("fails the reply when the sampling parameters are not valid JSON", async () => {
        db.run(db.query.updateTable("conversation").set({samplingParams: "top_k=5"}).where("id", "=", conversationId));
        const userId = insertMessage("user", "Hello");

        await createLlm().reply(userId);

        expect(replies()[0]!.error).toContain("not valid JSON");
    });

    it("rejects a second generation while one is running", async () => {
        const userId = insertMessage("user", "Hello");
        faux.setResponses([fauxAssistantMessage("Hi")]);
        const llm = createLlm();

        const generation = llm.reply(userId);
        await expect(llm.reply(userId)).rejects.toThrow("already being generated");
        await generation;

        expect(replies()).toHaveLength(1);
    });

    it("keeps the partial reply and marks it stopped when aborted", async () => {
        const userId = insertMessage("user", "Tell me a long story");
        const story = "Once upon a time ".repeat(200);
        faux.setResponses([fauxAssistantMessage(fauxText(story))]);
        const llm = createLlm();

        const generation = llm.reply(userId);
        await new Promise(resolve => setTimeout(resolve, 50));
        llm.stop();
        await generation;

        const reply = replies()[0]!;
        expect(reply.error).toBe("Stopped.");
        expect(reply.content?.length ?? 0).toBeLessThan(story.length);
    });

    it("records provider errors on the reply", async () => {
        const userId = insertMessage("user", "Hello");
        const failing: ResolveModel = async () => {
            throw new Error("Connection refused");
        };

        await createLlm(failing).reply(userId);

        expect(replies()).toHaveLength(1);
        expect(replies()[0]).toMatchObject({content: null, error: "Connection refused"});
    });

    it("fails when there is no active connection", async () => {
        db.run(db.query.updateTable("setting").set({activeConnectionId: null}).where("id", "=", 1));
        const userId = insertMessage("user", "Hello");

        await createLlm().reply(userId);

        expect(replies()[0]!.error).toContain("No active connection");
    });

    describe("images", () => {
        const insertImage = () =>
            db.run(
                db.query
                    .insertInto("image")
                    .values({mimeType: "image/png", width: 1, height: 1, data: new Uint8Array([1, 2, 3])})
                    .returning("id")
            ).id;

        it("offers the show_image tool only when the character has images, and attaches the shown one", async () => {
            const userId = insertMessage("user", "How do you look?");
            faux.setResponses([
                context => fauxAssistantMessage(String(context.tools?.map(tool => tool.name).join(",")))
            ]);
            await createLlm().reply(userId);
            expect(replies()[0]!.content).toBe("remember");

            const imageId = insertImage();
            db.run(db.query.insertInto("characterImage").values({characterId, imageId, keyword: "smiling"}));
            faux.setResponses([
                fauxAssistantMessage([fauxText("Like this."), fauxToolCall("show_image", {keyword: "smiling"})])
            ]);
            await createLlm().reply(userId);

            const shown = replies().at(-1)!;
            expect(shown.content).toBe("Like this.");
            expect(shown.shownImageId).toBe(imageId);
        });

        it("sends an attached image only when the model can see images", async () => {
            const attachmentImageId = insertImage();
            const userId = db.run(
                db.query
                    .insertInto("message")
                    .values({conversationId, role: "user", content: "Look", attachmentImageId, completedAt: dbNow})
                    .returning("id")
            ).id;
            const echoFirstContent = () =>
                faux.setResponses([
                    context => {
                        const {content} = context.messages[0]!;
                        return fauxAssistantMessage(
                            typeof content === "string" ? content : content.map(block => block.type).join(",")
                        );
                    }
                ]);

            echoFirstContent();
            const blind: ResolveModel = async () => ({
                provider: faux.provider,
                model: {...faux.getModel(), input: ["text"]}
            });
            await createLlm(blind).reply(userId);
            expect(replies()[0]!.content).toContain("not shown to you");

            // The dummy model takes images.
            echoFirstContent();
            await createLlm().reply(userId);
            expect(replies().at(-1)!.content).toBe("text,image");
        });

        it("sends only the newest few attached images as pixels", async () => {
            let parentId: string | null = null;
            for (let i = 0; i < 5; i++) {
                parentId = db.run(
                    db.query
                        .insertInto("message")
                        .values({
                            conversationId,
                            role: "user",
                            parentId,
                            content: `Image ${i}`,
                            attachmentImageId: insertImage(),
                            completedAt: dbNow
                        })
                        .returning("id")
                ).id;
            }
            faux.setResponses([
                context =>
                    fauxAssistantMessage(
                        context.messages
                            .map(message => (typeof message.content === "string" ? "text" : "pixels"))
                            .join(",")
                    )
            ]);

            await createLlm().reply(parentId!);

            expect(replies()[0]!.content).toBe("text,text,pixels,pixels,pixels");
        });
    });

    describe("complete", () => {
        it("answers a one-off prompt as text without touching the message table", async () => {
            faux.setResponses([
                context => fauxAssistantMessage(`${context.systemPrompt}|${context.messages[0]!.content as string}`)
            ]);

            const answer = await createLlm().complete({systemPrompt: "Be brief.", prompt: "Name this"});

            expect(answer).toBe("Be brief.|Name this");
            expect(db.findAll(db.query.selectFrom("message").selectAll())).toHaveLength(0);
        });

        it("reports the answer so far while it streams", async () => {
            // 500 tokens take 250 ms at the faux rate, well past the flush interval on any timer resolution.
            const text = "word ".repeat(400);
            faux.setResponses([fauxAssistantMessage(text)]);
            const partials: string[] = [];

            const answer = await createLlm().complete({prompt: "Go", onPartial: p => partials.push(p)});

            expect(partials.length).toBeGreaterThan(0);
            expect(partials.at(-1)!.length).toBeLessThanOrEqual(answer.length + 1);
            expect(answer).toBe(text.trim());
        });

        it("sends an attached image as a content part", async () => {
            let sent: Context | undefined;
            faux.setResponses([
                context => {
                    sent = context;
                    return fauxAssistantMessage("Seen.");
                }
            ]);

            const answer = await createLlm().complete({
                prompt: "Who is this?",
                images: [{data: new Uint8Array([1, 2, 3]), mimeType: "image/png"}]
            });

            expect(answer).toBe("Seen.");
            expect(sent?.messages[0]?.content).toEqual([
                {type: "text", text: "Who is this?"},
                {type: "image", data: "AQID", mimeType: "image/png"}
            ]);
        });

        it("refuses an image when the model cannot see", async () => {
            const blind: ResolveModel = async () => ({
                provider: faux.provider,
                model: {...faux.getModel(), input: ["text"]}
            });

            await expect(
                createLlm(blind).complete({
                    prompt: "Who is this?",
                    images: [{data: new Uint8Array([1]), mimeType: "image/png"}]
                })
            ).rejects.toThrow("The model cannot see images.");
        });

        it("runs alongside a reply being generated", async () => {
            const userId = insertMessage("user", "Hello");
            faux.setResponses([fauxAssistantMessage("Hi there"), fauxAssistantMessage("A title")]);
            const llm = createLlm();

            const generation = llm.reply(userId);
            const answer = await llm.complete({prompt: "Name this"});
            await generation;

            expect(answer).toBe("A title");
            expect(replies()[0]!.content).toBe("Hi there");
        });

        it("rejects when there is no active connection", async () => {
            db.run(db.query.updateTable("setting").set({activeConnectionId: null}).where("id", "=", 1));

            await expect(createLlm().complete({prompt: "Name this"})).rejects.toThrow("No active connection");
        });
    });

    it("marks replies left unfinished by a previous run as failed", () => {
        db.run(db.query.insertInto("message").values({conversationId, role: "assistant", content: "Half a re"}));

        createLlm().recoverInterrupted();

        const reply = replies()[0]!;
        expect(reply.content).toBe("Half a re");
        expect(reply.error).toContain("Interrupted");
    });
});
