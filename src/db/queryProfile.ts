import {type CompiledQuery, SelectQueryNode} from "kysely";

import {trackEntry} from "../app/performanceTrack.ts";

import {describeQuery} from "./queryNodes.ts";

const trackName = "Database";

type QueryResult = {rows: unknown[]; numAffectedRows: bigint};

/**
 * Records a query on the devtools performance track, lined up with the render or handler that ran it, so a recording shows how much of
 * the time went into the database and which queries it was.
 */
export const measureQuery = (compiledQuery: CompiledQuery, startMs: number, endMs: number, result: QueryResult) => {
    const isSelect = SelectQueryNode.is(compiledQuery.query);
    trackEntry(trackName, describeQuery(compiledQuery.query), startMs, endMs, {
        color: isSelect ? "primary" : "tertiary",
        // The parameters are user data, so they stay out of it the same way they stay out of the logs.
        properties: [
            ["SQL", compiledQuery.sql],
            isSelect ? ["Rows", String(result.rows.length)] : ["Rows affected", String(result.numAffectedRows)]
        ]
    });
};

/**
 * Records a database subscriber notification on the devtools performance track. The duration covers only the
 * notification, not the render, which React schedules for later.
 */
export const measureTableChange = (tables: string[], startMs: number, endMs: number) => {
    trackEntry(trackName, `changed ${tables.join(", ")}`, startMs, endMs, {color: "warning"});
};
