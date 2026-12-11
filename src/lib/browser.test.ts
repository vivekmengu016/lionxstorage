import { webcrypto } from "crypto";
import { TextDecoder, TextEncoder } from "util";
import { beforeEach, describe, expect, test, vi } from "vitest";
import LionXStorage from "./index";

const globals = globalThis as unknown as {
  TextEncoder?: unknown;
  TextDecoder?: unknown;
};
if (typeof globals.TextEncoder !== "function") globals.TextEncoder = TextEncoder;
if (typeof globals.TextDecoder !== "function") globals.TextDecoder = TextDecoder;
if (typeof globalThis.crypto === "undefined" || !globalThis.crypto.subtle) {
  Object.defineProperty(globalThis, "crypto", { value: webcrypto, configurable: true });
}

function clearCookies(): void {
  if (!document.cookie) return;
  document.cookie.split(";").forEach((part) => {
    const name = part.split("=")[0].trim();
    if (name) {
      document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
    }
  });
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  clearCookies();
});

describe("lionxstorage in the browser", () => {
  test("names an instance lionxstorage unless a name is provided", () => {
    const named = new LionXStorage({ type: "memory", name: "cart" });
    const fallback = new LionXStorage({ type: "memory" });
    expect(named.name).toBe("cart");
    expect(fallback.name).toBe("lionxstorage");
    expect(fallback.type).toBe("memory");
    named.destroy();
    fallback.destroy();
  });

  test("rejects unsafe instance names and keys", () => {
    expect(() => new LionXStorage({ type: "memory", name: "" })).toThrow(/Instance name/);
    expect(() => new LionXStorage({ type: "memory", name: "." })).toThrow(/Instance name/);
    expect(() => new LionXStorage({ type: "memory", name: ".." })).toThrow(/Instance name/);
    expect(() => new LionXStorage({ type: "memory", name: "../vault" })).toThrow(/Instance name/);
    const store = new LionXStorage({ type: "memory", name: "safe" });
    expect(() => store.set("__proto__", { admin: true })).toThrow("Invalid key provided.");
    expect(() => store.set("constructor", 1)).toThrow("Invalid key provided.");
    expect(() => store.set("fn", () => undefined)).toThrow(/JSON-serializable/);
    store.destroy();
  });

  test("keeps the positional localStorage API and migrates old keys", () => {
    localStorage.setItem("user", JSON.stringify({ name: "john" }));
    const store = new LionXStorage("localStorage");
    expect(store.name).toBe("lionxstorage");
    expect(store.get("user")).toEqual({ name: "john" });
    expect(localStorage.getItem("user")).toBeNull();
    expect(localStorage.getItem("lionxstorage::user")).toBe(JSON.stringify({ name: "john" }));

    store.update("user", { name: "jane" });
    expect(store.get("user")).toEqual({ name: "jane" });
    store.update("missing", { name: "nope" });
    expect(store.get("missing")).toBeNull();
    store.remove("user");
    expect(store.get("user")).toBeNull();
    store.destroy();
    expect(localStorage.getItem("lionxstorage::user")).toBeNull();
    expect(() => store.get("user")).toThrow(/destroyed/);
  });

  test("destroy releases the instance without deleting persistent data", () => {
    const store = new LionXStorage("localStorage");
    store.set("user", "keep");
    store.destroy();
    expect(localStorage.getItem("lionxstorage::user")).toBe(JSON.stringify("keep"));
  });

  test("isolates named instances and clears only their keys", () => {
    localStorage.setItem("foreign", "leave-me");
    const alpha = new LionXStorage({ type: "localStorage", name: "alpha" });
    const beta = new LionXStorage({ type: "localStorage", name: "beta" });
    alpha.set("user", "a");
    beta.set("user", "b");
    expect(alpha.get("user")).toBe("a");
    expect(beta.get("user")).toBe("b");
    expect(localStorage.getItem("user")).toBeNull();
    alpha.clear();
    expect(alpha.get("user")).toBeNull();
    expect(beta.get("user")).toBe("b");
    expect(localStorage.getItem("foreign")).toBe("leave-me");
    alpha.destroy();
    beta.destroy();
  });

  test("can opt out of namespacing", () => {
    const store = new LionXStorage({ type: "localStorage", name: "raw", namespace: false });
    store.set("user", "x");
    expect(localStorage.getItem("user")).toBe(JSON.stringify("x"));
    store.destroy();
  });

  test("round-trips sessionStorage and cookies", () => {
    const session = new LionXStorage("sessionStorage");
    session.set("token", "abc");
    expect(session.get("token")).toBe("abc");
    session.destroy();

    const cookies = new LionXStorage("cookies");
    cookies.set("user", { name: "john" }, { path: "/" });
    expect(cookies.get("user")).toEqual({ name: "john" });
    cookies.remove("user");
    expect(cookies.get("user")).toBeNull();
    cookies.destroy();
  });

  test("reads and writes in bulk", () => {
    const store = new LionXStorage({ type: "memory", name: "bulk" });
    store.setMany({ a: 1, b: { n: 2 }, c: false });
    store.setMany([
      ["d", "delta"],
      { key: "e", value: null },
    ]);
    expect(store.getMany(["a", "b", "c", "d", "e", "missing"])).toEqual({
      a: 1,
      b: { n: 2 },
      c: false,
      d: "delta",
      e: null,
      missing: null,
    });
    expect(store.has("c")).toBe(true);
    expect(store.has("missing")).toBe(false);
    store.removeMany(["a", "c"]);
    expect(store.get("a")).toBeNull();
    expect(store.get("b")).toEqual({ n: 2 });
    expect(store.keys().sort()).toEqual(["b", "d", "e"]);
    store.clear();
    expect(store.getAll()).toEqual({});
    store.destroy();
  });

  test("runs onInit before the constructor returns and onWrite after later writes", () => {
    const writes: Array<Record<string, unknown>> = [];
    let seenDuringInit: unknown = null;
    const store = new LionXStorage({
      type: "memory",
      name: "hooks",
      onInit({ set, get }) {
        set("seed", 1);
        seenDuringInit = get("seed");
      },
      onWrite(event) {
        writes.push({ action: event.action, key: event.key, value: event.value, entries: event.entries });
      },
    });

    expect(seenDuringInit).toBe(1);
    expect(writes).toHaveLength(0);
    const original = { n: 1 };
    store.set("profile", original);
    original.n = 9;
    expect(writes).toEqual([{ action: "set", key: "profile", value: { n: 1 }, entries: undefined }]);
    store.setMany({ left: "L", right: "R" });
    expect(writes.map((event) => event.action)).toEqual(["set", "setMany"]);
    expect(writes[1].entries).toEqual([
      { key: "left", value: "L" },
      { key: "right", value: "R" },
    ]);
    store.set("silent", true, { silent: true });
    expect(writes).toHaveLength(2);
    store.destroy();
  });

  test("does not recurse when onWrite writes again", () => {
    let calls = 0;
    const store = new LionXStorage({
      type: "memory",
      name: "guard",
      onWrite() {
        calls += 1;
        if (calls < 5) store.set("loop", calls);
      },
    });
    store.set("loop", 0);
    expect(calls).toBe(1);
    expect(store.get("loop")).toBe(1);
    store.destroy();
  });

  test("keeps the write when the remote hook fails", async () => {
    const store = new LionXStorage({
      type: "memory",
      name: "remote",
      onWrite() {
        return Promise.reject(new Error("offline"));
      },
    });
    expect(() => store.set("a", 1)).not.toThrow();
    await Promise.resolve();
    expect(store.get("a")).toBe(1);
    store.destroy();
  });

  test("prints a console table only when debug is true", () => {
    const quiet = new LionXStorage({ type: "memory", name: "quiet" });
    const table = vi.spyOn(console, "table").mockImplementation(() => undefined);
    quiet.set("a", 1);
    expect(table).not.toHaveBeenCalled();
    quiet.destroy();

    const store = new LionXStorage({ type: "memory", name: "dbg", debug: true });
    store.set("a", { hello: "world" });
    expect(table).toHaveBeenCalled();
    const rows = table.mock.calls[0][0] as Array<Record<string, unknown>>;
    expect(rows[0]).toMatchObject({
      instance: "dbg",
      storage: "memory",
      action: "set",
      key: "a",
    });
    expect(String(rows[0].value)).toContain("hello");
    table.mockRestore();
    store.destroy();
  });

  test("drops expired values without leaving them readable", async () => {
    const store = new LionXStorage({ type: "memory", name: "ttl" });
    store.set("otp", "123456", { ttl: 30 });
    expect(store.get("otp")).toBe("123456");
    await new Promise((resolve) => setTimeout(resolve, 45));
    expect(store.get("otp")).toBeNull();
    store.destroy();
  });

  test("does not revive polluted prototypes from stored JSON", () => {
    localStorage.setItem(
      "lionxstorage::bag",
      '{"__proto__":{"polluted":true},"ok":1}'
    );
    const store = new LionXStorage("localStorage");
    const bag = store.get("bag") as { ok?: number; polluted?: boolean };
    expect(bag.ok).toBe(1);
    expect(bag.polluted).toBeUndefined();
    expect(({} as { polluted?: boolean }).polluted).toBeUndefined();
    store.destroy();
  });

  test("encrypts values with a secret bound to the instance name", async () => {
    const store = new LionXStorage({
      type: "localStorage",
      name: "vault",
      secret: "correct horse",
    });
    await store.ready;
    await store.set("password", "hunter2");
    const raw = localStorage.getItem("vault::password") || "";
    expect(raw.startsWith("lxenc1:")).toBe(true);
    expect(raw).not.toContain("hunter2");
    expect(raw).not.toContain("correct horse");
    expect(await store.get("password")).toBe("hunter2");

    const renamed = new LionXStorage({
      type: "localStorage",
      name: "other-vault",
      secret: "correct horse",
    });
    localStorage.setItem("other-vault::password", raw);
    await expect(renamed.get("password")).rejects.toThrow(/decrypt/i);

    const wrong = new LionXStorage({
      type: "localStorage",
      name: "vault",
      secret: "nope",
    });
    await expect(wrong.get("password")).rejects.toThrow(/decrypt/i);
    store.destroy();
    renamed.destroy();
    wrong.destroy();
  });
});
