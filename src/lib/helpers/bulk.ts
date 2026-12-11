import { BulkEntries } from "../types";
import { MAX_BULK } from "./security";

export function normalizeEntries(
  input: BulkEntries
): Array<{ key: string; value: unknown }> {
  if (Array.isArray(input)) {
    if (input.length > MAX_BULK) {
      throw new Error(`Bulk operations are limited to ${MAX_BULK} entries.`);
    }
    return input.map((entry, index) => {
      if (Array.isArray(entry) && entry.length >= 2 && typeof entry[0] === "string") {
        return { key: entry[0], value: entry[1] };
      }
      if (
        entry &&
        typeof entry === "object" &&
        "key" in entry &&
        typeof (entry as { key: unknown }).key === "string"
      ) {
        return {
          key: (entry as { key: string }).key,
          value: (entry as { value?: unknown }).value,
        };
      }
      throw new Error(`Invalid bulk entry at index ${index}.`);
    });
  }

  if (input && typeof input === "object") {
    const keys = Object.keys(input);
    if (keys.length > MAX_BULK) {
      throw new Error(`Bulk operations are limited to ${MAX_BULK} entries.`);
    }
    return keys.map((key) => ({ key, value: (input as Record<string, unknown>)[key] }));
  }

  throw new Error("Bulk entries must be an object or an array.");
}

export function assertBulkCount(count: number): void {
  if (count > MAX_BULK) {
    throw new Error(`Bulk operations are limited to ${MAX_BULK} entries.`);
  }
}
