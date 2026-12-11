import { StorageDriver } from "../types";

function cacheUrl(key: string): string {
  return `https://lionx.local/${encodeURIComponent(key)}`;
}

function keyFromRequest(request: Request): string | null {
  try {
    const url = new URL(request.url);
    if (url.hostname !== "lionx.local") return null;
    return decodeURIComponent(url.pathname.replace(/^\//, ""));
  } catch (_error) {
    return null;
  }
}

export function createCacheDriver(cacheName: string): StorageDriver {
  const open = (): Promise<Cache> => {
    if (typeof caches === "undefined" || typeof caches.open !== "function") {
      return Promise.reject(new Error("Cache Storage is not available in this environment."));
    }
    return caches.open(cacheName);
  };

  return {
    async: true,
    async get(key) {
      const cache = await open();
      const response = await cache.match(cacheUrl(key));
      if (!response) return null;
      return response.text();
    },
    async set(key, raw) {
      const cache = await open();
      await cache.put(
        cacheUrl(key),
        new Response(raw, {
          headers: { "Content-Type": "text/plain;charset=UTF-8" },
        })
      );
    },
    async remove(key) {
      const cache = await open();
      await cache.delete(cacheUrl(key));
    },
    async keys() {
      const cache = await open();
      const requests = await cache.keys();
      const result: string[] = [];
      for (let index = 0; index < requests.length; index += 1) {
        const key = keyFromRequest(requests[index]);
        if (key) result.push(key);
      }
      return result;
    },
    destroy() {
      return undefined;
    },
  };
}
