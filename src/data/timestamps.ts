import {format} from "date-fns";
import {sql} from "kysely";

/** The current time as SQLite writes timestamp columns, for setting e.g. completedAt in a query. */
export const dbNow = sql<string>`datetime('subsec')`;

/** Parses a timestamp column value, which SQLite's datetime() writes as UTC without a zone marker. */
export const parseDbTimestamp = (value: string): Date => new Date(`${value.replace(" ", "T")}Z`);

/** A timestamp column value as a local date and time, e.g. "2026-09-03 14:30". */
export const formatDbTimestamp = (value: string): string => format(parseDbTimestamp(value), "yyyy-MM-dd HH:mm");
