import { CookieDriver, LionXStorageOptions, StorageDriver, StorageType } from "../types";
import { createCacheDriver } from "./cache";
import { createCookieDriver } from "./cookies";
import { createFileDriver } from "./file";
import { createMemoryDriver } from "./memory";
import { createOpfsDriver } from "./opfs";
import { createWebStorageDriver } from "./web-storage";

export function createDriver(
  type: StorageType,
  options: LionXStorageOptions,
  name: string
): StorageDriver {
  switch (type) {
    case "localStorage":
    case "sessionStorage":
      return createWebStorageDriver(type);
    case "cookies":
      return createCookieDriver(options.cookieHeader);
    case "memory":
      return createMemoryDriver();
    case "cache":
      return createCacheDriver(name);
    case "opfs":
      return createOpfsDriver(name);
    case "file":
      return createFileDriver(name, options.directory);
    default:
      throw new Error(`Store type '${type}' is not supported.`);
  }
}

export function asCookieDriver(driver: StorageDriver | null): CookieDriver | null {
  if (driver && "getSetCookieHeaders" in driver) return driver as CookieDriver;
  return null;
}
