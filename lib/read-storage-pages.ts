import type Dexie from "dexie";

/**
 * Fetch a complete primary-key snapshot without asking the browser to deserialize
 * the whole store in one task. Each bounded getAll returns via a new IDB event.
 * Keep a single read transaction: no offset scans, mixed versions, timers inside
 * the transaction, or partial cache if a later request fails.
 */
export function readStoragePages<T>(
  table: Dexie.Table<T, string>,
  keyOf: (row: T) => string,
  size: number,
): Promise<T[]> {
  if (!Number.isSafeInteger(size) || size < 1) throw new RangeError("Invalid page size");
  return table.db.transaction("r", table, async () => {
    const rows: T[] = [];
    let after: string | undefined;
    for (;;) {
      const page: T[] = await (after === undefined
        ? table.toCollection()
        : table.where(":id").above(after)
      ).limit(size).toArray();
      for (const row of page) rows.push(row);
      if (page.length < size) return rows;
      const key = keyOf(page[page.length - 1]);
      if (typeof key !== "string" || (after !== undefined && key <= after)) {
        throw new Error("Invalid primary key while reading " + table.name);
      }
      after = key;
    }
  });
}
