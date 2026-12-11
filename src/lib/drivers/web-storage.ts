import { StorageDriver } from "../types";
import { errorMessage } from "../helpers/async";

export function createWebStorageDriver(
  kind: "localStorage" | "sessionStorage"
): StorageDriver {
  const area = (): Storage => {
    if (typeof window === "undefined" || !window[kind]) {
      throw new Error(`${kind} is not available in this environment.`);
    }
    return window[kind];
  };

  return {
    async: false,
    get(key) {
      return area().getItem(key);
    },
    set(key, raw) {
      try {
        area().setItem(key, raw);
      } catch (error) {
        throw new Error(`Failed to write to ${kind}: ${errorMessage(error)}`);
      }
    },
    remove(key) {
      area().removeItem(key);
    },
    keys() {
      const storage = area();
      const result: string[] = [];
      for (let index = 0; index < storage.length; index += 1) {
        const key = storage.key(index);
        if (key !== null) result.push(key);
      }
      return result;
    },
    destroy() {
      return undefined;
    },
  };
}
