import {
    AliasNode,
    DeleteQueryNode,
    InsertQueryNode,
    type OperationNode,
    SelectQueryNode,
    TableNode,
    UpdateQueryNode
} from "kysely";

const nodeTableName = (node: OperationNode | undefined): string | undefined => {
    if (!node) {
        return undefined;
    }
    if (TableNode.is(node)) {
        return node.table.identifier.name;
    }
    if (AliasNode.is(node)) {
        return nodeTableName(node.node);
    }
    return undefined;
};

const withTables = (operation: string, tables: readonly (OperationNode | undefined)[]): string => {
    const names = tables.map(nodeTableName).filter(name => name !== undefined);
    return names.length === 0 ? operation : `${operation} ${names.join(", ")}`;
};

/**
 * The tables written to by an insert/update/delete query. Only sees the tables named in the query itself.
 * Tables mutated indirectly via ON DELETE/UPDATE CASCADE foreign keys or triggers are not included.
 */
export const mutatedTables = (node: OperationNode): string[] => {
    const tables: (string | undefined)[] = [];
    if (InsertQueryNode.is(node)) {
        tables.push(nodeTableName(node.into));
    } else if (UpdateQueryNode.is(node)) {
        tables.push(nodeTableName(node.table));
    } else if (DeleteQueryNode.is(node)) {
        tables.push(...node.from.froms.map(nodeTableName));
    }
    return tables.filter(t => t !== undefined);
};

/**
 * A short label for a query, e.g. "select message" or "update conversation". The names are the snake_case ones the
 * camelCase plugin already put in the node tree, matching the SQL rather than the types.
 */
export const describeQuery = (node: OperationNode): string => {
    if (SelectQueryNode.is(node)) {
        return withTables("select", node.from?.froms ?? []);
    }
    if (InsertQueryNode.is(node)) {
        return withTables("insert", [node.into]);
    }
    if (UpdateQueryNode.is(node)) {
        return withTables("update", [node.table]);
    }
    if (DeleteQueryNode.is(node)) {
        return withTables("delete", node.from.froms);
    }
    return node.kind.replace(/Node$/, "").toLowerCase();
};
