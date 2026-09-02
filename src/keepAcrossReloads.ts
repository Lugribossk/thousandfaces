// bun --hot re-evaluates every module on reload, but globalThis survives, so it can carry state that must not be recreated,
// like the database connection. Keyed on a Map so the globals stay in one place.
const store = ((globalThis as {__keepAcrossReloads?: Map<string, unknown>}).__keepAcrossReloads ??= new Map());

/**
 * Creates the value once and returns the same one after every reload. Note that changes to the code creating the value need
 * a full restart to take effect. Works with an async create too by keeping the promise.
 */
export const keepAcrossReloads = <T>(key: string, create: () => T): T => {
    if (!store.has(key)) {
        store.set(key, create());
    }
    return store.get(key) as T;
};
