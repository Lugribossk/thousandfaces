import type {Selectable} from "kysely";

import type {Message} from "../db/schema.ts";

/** A message on the active path together with the alternatives it was picked from, i.e. all children of its parent. */
export type PathEntry = {
    message: Selectable<Message>;
    siblings: Selectable<Message>[];
    /** Where the message sits among its siblings. */
    index: number;
    /** How many messages hang below this one, e.g. none for a user turn whose reply was deleted. */
    childCount: number;
};

/**
 * The messages of a conversation as a tree. Regenerating a reply or editing a message adds a sibling rather than replacing
 * anything, and the conversation's active leaf picks which branch is shown and sent to the model.
 */
export class MessageTree {
    private readonly byId = new Map<string, Selectable<Message>>();
    /** Children per parent id, oldest first. Roots are under null. */
    private readonly childrenOf = new Map<string | null, Selectable<Message>[]>();

    constructor(messages: Selectable<Message>[]) {
        for (const message of messages) {
            this.byId.set(message.id, message);
            this.childrenOf.set(message.parentId, [...(this.childrenOf.get(message.parentId) ?? []), message]);
        }
        // Several messages are inserted within the same millisecond when a conversation starts, so the id breaks ties
        // to keep the order stable between renders.
        for (const children of this.childrenOf.values()) {
            children.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
        }
    }

    /**
     * The path from the root to the given leaf. Falls back to following the newest child from the root when the leaf is
     * missing, so conversations from before leaves were tracked still show something.
     */
    activePath(leafId: string | null): PathEntry[] {
        const leaf = leafId === null ? undefined : this.byId.get(leafId);
        const target = leaf ?? this.newestLeaf(null);
        if (!target) {
            return [];
        }

        const path: PathEntry[] = [];
        for (let next: Selectable<Message> | undefined = target; next; next = this.parentOf(next)) {
            const siblings = this.childrenOf.get(next.parentId) ?? [];
            path.push({
                message: next,
                siblings,
                index: siblings.indexOf(next),
                childCount: this.childrenOf.get(next.id)?.length ?? 0
            });
        }
        return path.reverse();
    }

    /** The message reached by following the newest child down from the given one, or the newest root when null. */
    newestLeaf(fromId: string | null): Selectable<Message> | undefined {
        let current = fromId === null ? undefined : this.byId.get(fromId);
        for (
            let children = this.childrenOf.get(fromId);
            children?.length;
            children = this.childrenOf.get(current!.id)
        ) {
            current = children.at(-1);
        }
        return current;
    }

    /** The message and everything below it on every branch, which is what deleting it removes. */
    subtree(id: string): Selectable<Message>[] {
        const message = this.byId.get(id);
        if (!message) {
            return [];
        }
        return [message, ...(this.childrenOf.get(id) ?? []).flatMap(child => this.subtree(child.id))];
    }

    /**
     * The message to make the active leaf once the given one and everything below it is deleted: the newest leaf under the
     * nearest remaining sibling, otherwise the parent. Undefined when nothing would be left.
     */
    leafAfterDeleting(id: string): Selectable<Message> | undefined {
        const message = this.byId.get(id);
        if (!message) {
            return undefined;
        }
        const siblings = this.childrenOf.get(message.parentId) ?? [];
        const index = siblings.indexOf(message);
        const neighbour = siblings[index - 1] ?? siblings[index + 1];
        if (neighbour) {
            return this.newestLeaf(neighbour.id);
        }
        return this.parentOf(message);
    }

    private parentOf(message: Selectable<Message>): Selectable<Message> | undefined {
        return message.parentId === null ? undefined : this.byId.get(message.parentId);
    }
}
