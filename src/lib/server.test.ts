/**
 * @vitest-environment node
 */
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { webcrypto } from "crypto";
import { describe, expect, test } from "vitest";
import LionXStorage from "./index";

if (typeof globalThis.crypto === "undefined" || !globalThis.crypto.subtle) {
  Object.defineProperty(globalThis, "crypto", { value: webcrypto, configurable: true });
}

describe("lionxstorage on the server", () => {
  test("reports the stores that can run without a browser", () => {
    expect(LionXStorage.environment()).toBe("server");
    const supported = LionXStorage.supported();
    expect(supported).toEqual(expect.arrayContaining(["memory", "cookies", "file"]));
    expect(supported).not.toEqual(expect.arrayContaining(["localStorage", "indexedDB", "opfs"]));
    expect(() => new LionXStorage("localStorage")).toThrow(/not available/);
    expect(() => new LionXStorage("opfs")).toThrow(/opfs/i);
  });

  test("stores cookies in a jar and exposes request headers", () => {
    const incoming = `lionxstorage::token=${encodeURIComponent(JSON.stringify("abc"))}`;
    const store = new LionXStorage({
      type: "cookies",
      cookieHeader: incoming,
    });
    expect(store.get("token")).toBe("abc");
    store.set("token", "xyz", { path: "/", sameSite: "Strict", httpOnly: true });
    const headers = store.getSetCookieHeaders();
    expect(headers).toHaveLength(1);
    expect(headers[0]).toContain("SameSite=Strict");
    expect(headers[0]).toContain("HttpOnly");
    expect(headers[0]).toContain("Path=/");
    expect(headers[0]).not.toMatch(/[\r\n]/);
    expect(store.getCookieHeader()).toContain(encodeURIComponent("lionxstorage::token"));
    expect(() => store.set("a", "b", { domain: "evil.com\r\nSet-Cookie: x=1" })).toThrow(/domain/i);
    expect(() => store.set("a", "b", { sameSite: "None" })).toThrow(/Secure/);
    store.setMany({ left: 1, right: 2 });
    expect(store.getMany(["left", "right"])).toEqual({ left: 1, right: 2 });
    store.destroy();
    expect(() => store.get("token")).toThrow(/destroyed/);
  });

  test("persists file storage inside the instance directory only", async () => {
    const directory = mkdtempSync(join(tmpdir(), "lionxstorage-"));
    try {
      const first = new LionXStorage({ type: "file", name: "box", directory });
      await first.setMany({ a: 1, b: { ok: true } });
      await first.set("../outside", { pwned: true });
      expect(await first.getMany(["a", "b", "../outside"])).toEqual({
        a: 1,
        b: { ok: true },
        "../outside": { pwned: true },
      });
      const root = join(directory, "box");
      const files = readdirSync(root);
      expect(files.every((name) => /^[a-f0-9]{64}\.json$/.test(name))).toBe(true);
      expect(readdirSync(directory)).toEqual(["box"]);
      first.destroy();

      const second = new LionXStorage({ type: "file", name: "box", directory });
      expect(await second.get("a")).toBe(1);
      const other = new LionXStorage({ type: "file", name: "other", directory });
      expect(await other.get("a")).toBeNull();
      await Promise.all(
        Array.from({ length: 15 }, (_, index) => second.set("same", { index }))
      );
      const latest = await second.get("same");
      expect(typeof latest?.index).toBe("number");
      await second.clear();
      expect(await second.get("a")).toBeNull();
      second.destroy();
      other.destroy();
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  test("encrypts file bytes and releases memory storage on destroy", async () => {
    const directory = mkdtempSync(join(tmpdir(), "lionxstorage-secret-"));
    try {
      const vault = new LionXStorage({
        type: "file",
        name: "vault",
        directory,
        secret: "correct horse",
      });
      await vault.ready;
      await vault.set("password", "hunter2");
      const file = readdirSync(join(directory, "vault"))[0];
      const raw = readFileSync(join(directory, "vault", file), "utf8");
      expect(raw).toContain("lxenc1:");
      expect(raw).not.toContain("hunter2");
      expect(await vault.get("password")).toBe("hunter2");
      vault.destroy();
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }

    const memory = new LionXStorage({ type: "memory", name: "temp" });
    memory.set("secret", "value");
    memory.destroy();
    const replacement = new LionXStorage({ type: "memory", name: "temp" });
    expect(replacement.get("secret")).toBeNull();
    replacement.destroy();
  });

  test("awaits an async initial hook before ready resolves", async () => {
    const seen: string[] = [];
    const store = new LionXStorage({
      type: "memory",
      name: "boot",
      async onInit({ set }) {
        await Promise.resolve();
        set("loaded", true);
        seen.push("init");
      },
      onWrite(event) {
        seen.push(event.action);
      },
    });
    expect(store.get("loaded")).toBeNull();
    await store.ready;
    expect(store.get("loaded")).toBe(true);
    expect(seen).toEqual(["init"]);
    store.set("loaded", false);
    expect(seen).toEqual(["init", "set"]);
    store.destroy();
  });
});
