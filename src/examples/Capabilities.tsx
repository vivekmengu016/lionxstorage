import React, { FormEvent, useEffect, useRef, useState } from "react";
import lionxStorage from "../lib";
import type { LionXStorage, WriteHookEvent } from "../lib";

const Capabilities = () => {
  const storeRef = useRef<LionXStorage | null>(null);
  const mounted = useRef(true);
  const [keyName, setKeyName] = useState("note");
  const [value, setValue] = useState("hello");
  const [stored, setStored] = useState<Record<string, unknown>>({});
  const [events, setEvents] = useState<WriteHookEvent[]>([]);
  const [probe, setProbe] = useState<Array<{ type: string; ok: boolean; detail: string }>>([]);
  const [supported] = useState(() => lionxStorage.supported().join(", "));

  useEffect(() => {
    mounted.current = true;
    const store = new lionxStorage({
      type: "localStorage",
      name: "lionx-demo",
      debug: true,
      onInit({ set }) {
        set("status", "ready");
      },
      onWrite(event) {
        if (!mounted.current) return;
        setEvents((current) => [...current.slice(-11), event]);
      },
    });
    storeRef.current = store;

    Promise.resolve(store.ready)
      .then(() => store.setMany({ city: "Hyderabad", plan: "bulk" }))
      .then(() => store.getAll())
      .then((all) => {
        if (mounted.current) setStored(all || {});
      })
      .catch((error) => {
        console.error("[lionxstorage] demo failed", error);
      });

    return () => {
      mounted.current = false;
      store.destroy();
      storeRef.current = null;
    };
  }, []);

  const refresh = async () => {
    const store = storeRef.current;
    if (!store) return;
    const all = await store.getAll();
    if (mounted.current) setStored(all || {});
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const store = storeRef.current;
    if (!store || keyName.trim() === "") return;
    await store.set(keyName.trim(), value);
    await refresh();
  };

  const bulkWrite = async () => {
    const store = storeRef.current;
    if (!store) return;
    await store.setMany({
      alpha: "A",
      beta: "B",
      gamma: "C",
    });
    await refresh();
  };

  const runProbe = async () => {
    const results: Array<{ type: string; ok: boolean; detail: string }> = [];
    const types = lionxStorage.supported().filter((type) => type !== "file");
    for (let index = 0; index < types.length; index += 1) {
      const type = types[index];
      const store = new lionxStorage({ type, name: "lionx-probe", debug: false });
      try {
        if (type === "indexedDB") {
          await store.init(["items"]);
          await store.set("items", { id: "p1", name: "probe" });
          const record = await store.get("items", "p1");
          await store.remove("items", "p1");
          results.push({
            type,
            ok: record?.name === "probe",
            detail: record?.name === "probe" ? "write and read" : "unexpected value",
          });
        } else {
          await store.setMany({ probe: { ok: true } });
          const many = await store.getMany(["probe"]);
          await store.remove("probe");
          results.push({
            type,
            ok: many?.probe?.ok === true,
            detail: many?.probe?.ok === true ? "bulk write and read" : "unexpected value",
          });
        }
      } catch (error) {
        results.push({
          type,
          ok: false,
          detail: error instanceof Error ? error.message : String(error),
        });
      } finally {
        store.destroy();
      }
    }
    if (mounted.current) setProbe(results);
  };

  return (
    <section>
      <h2>Named instance, hooks, and bulk</h2>
      <p>Instance name: lionx-demo. Available here: {supported}.</p>
      <form onSubmit={save}>
        <label>
          Key{" "}
          <input
            aria-label="Storage key"
            value={keyName}
            onChange={(event) => setKeyName(event.target.value)}
          />
        </label>{" "}
        <label>
          Value{" "}
          <input
            aria-label="Storage value"
            value={value}
            onChange={(event) => setValue(event.target.value)}
          />
        </label>{" "}
        <button type="submit">Save</button>
      </form>
      <p>
        <button type="button" onClick={bulkWrite}>
          Bulk write
        </button>{" "}
        <button type="button" onClick={runProbe}>
          Probe browser stores
        </button>
      </p>
      <h3>Stored values</h3>
      <pre>{JSON.stringify(stored, null, 2)}</pre>
      <h3>onWrite events</h3>
      <ul>
        {events.map((event, index) => (
          <li key={`${event.timestamp}-${event.action}-${index}`}>
            {event.action}: {event.key || "(bulk)"} {JSON.stringify(event.value)}
            {event.entries ? ` ${JSON.stringify(event.entries)}` : ""}
          </li>
        ))}
      </ul>
      <h3>Probe</h3>
      <ul>
        {probe.map((item) => (
          <li key={item.type}>
            {item.type}: {item.ok ? "ok" : "failed"} — {item.detail}
          </li>
        ))}
      </ul>
    </section>
  );
};

export default Capabilities;
