import {
    AliasNode,
    ColumnNode,
    IdentifierNode,
    type OperationNode,
    ReferenceNode,
    SelectAllNode,
    SelectQueryNode,
    TableNode
} from "kysely";

/**
 * Columns stored as JSON text, by camelCase table and column, with the TypeScript type of the parsed value. Drives both
 * the generated column types and the parsing of query results, so a column listed here comes out of find queries as the
 * parsed value. Writes still take the JSON string. Nullable columns end their type in "| null".
 */
export const jsonColumns: Record<string, Record<string, string>> = {
    character: {card: "Record<string, unknown> | null"},
    lorebook: {raw: "Record<string, unknown> | null"},
    loreEntry: {keys: "string[]", secondaryKeys: "string[]", raw: "Record<string, unknown> | null"},
    theme: {definition: "ThemeDefinition"}
};

/** Imports the generated schema needs for the types named above, relative to src/db. */
export const jsonColumnImports = ['import type {ThemeDefinition} from "../ui/theme/themeDefinition.ts";'];

/** The camelCase plugin has already renamed the identifiers in a built query's node tree; the rows come back camelCase. */
const camelCase = (name: string): string => name.replace(/_([a-z])/g, (_match, letter: string) => letter.toUpperCase());

/**
 * The result keys of a select query that hold JSON columns, worked out from which tables it selects from and how the
 * columns are aliased. Raw SQL and subquery selections have no table to resolve against and are left alone.
 */
export const jsonResultKeys = (node: OperationNode): string[] => {
    if (!SelectQueryNode.is(node) || !node.selections) {
        return [];
    }

    // Tables by the name they are referenced with in the query, i.e. their alias when they have one.
    const tables = new Map<string, string>();
    const addTable = (table: OperationNode) => {
        if (TableNode.is(table)) {
            const name = camelCase(table.table.identifier.name);
            tables.set(name, name);
        } else if (AliasNode.is(table) && TableNode.is(table.node) && IdentifierNode.is(table.alias)) {
            tables.set(camelCase(table.alias.name), camelCase(table.node.table.identifier.name));
        }
    };
    node.from?.froms.forEach(addTable);
    node.joins?.forEach(join => addTable(join.table));

    const columnsOf = (table: string | undefined): string[] =>
        table === undefined ? [] : Object.keys(jsonColumns[table] ?? {});
    /** The table a plain column name belongs to, when exactly one selected table has it as a JSON column. */
    const tableOfColumn = (column: string): string | undefined => {
        const matches = [...tables.values()].filter(table => columnsOf(table).includes(column));
        return matches.length === 1 ? matches[0] : undefined;
    };
    const resolve = (table: TableNode | undefined, column: string): string | undefined =>
        table ? tables.get(camelCase(table.table.identifier.name)) : tableOfColumn(column);

    const keys = new Set<string>();
    for (const {selection} of node.selections) {
        if (SelectAllNode.is(selection)) {
            for (const table of tables.values()) {
                columnsOf(table).forEach(column => keys.add(column));
            }
        } else if (ReferenceNode.is(selection) && SelectAllNode.is(selection.column)) {
            columnsOf(resolve(selection.table, "")).forEach(column => keys.add(column));
        } else {
            const [inner, alias] = AliasNode.is(selection) ? [selection.node, selection.alias] : [selection, undefined];
            let table: TableNode | undefined;
            let column: string | undefined;
            if (ReferenceNode.is(inner) && ColumnNode.is(inner.column)) {
                table = inner.table;
                column = camelCase(inner.column.column.name);
            } else if (ColumnNode.is(inner)) {
                column = camelCase(inner.column.name);
            }
            if (column !== undefined && columnsOf(resolve(table, column)).includes(column)) {
                keys.add(alias && IdentifierNode.is(alias) ? camelCase(alias.name) : column);
            }
        }
    }
    return [...keys];
};

/** Parses the JSON columns of the rows in place. Null stays null. */
export const parseJsonColumns = (rows: Record<string, unknown>[], keys: string[]): void => {
    if (keys.length === 0) {
        return;
    }
    for (const row of rows) {
        for (const key of keys) {
            const value = row[key];
            if (typeof value === "string") {
                try {
                    row[key] = JSON.parse(value);
                } catch (error) {
                    // Not with JSON.parse's own message, which quotes part of the value.
                    throw new Error(`Column "${key}" holds invalid JSON.`, {cause: error});
                }
            }
        }
    }
};
