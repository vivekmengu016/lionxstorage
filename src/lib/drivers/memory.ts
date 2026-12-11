import { StorageDriver } from "../types";

export function createMemoryDriver(): StorageDriver {
  const data = new Map<string, string>();
  return {
    async: false,
    get(key) {
      return data.has(key) ? (data.get(key) as string) : null;
    },
    set(key, raw) {
      data.set(key, raw);
    },
    remove(key) {
      data.delete(key);
    },
    keys() {
      return Array.from(data.keys());
    },
    destroy() {
      data.clear();
    },
  };
}
