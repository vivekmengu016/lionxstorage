# lionxStorage
[![npm version](https://img.shields.io/npm/v/lionxstorage.svg?color=blue)](https://www.npmjs.com/package/lionxstorage)
[![downloads](https://img.shields.io/npm/dt/lionxstorage?color=blue)](https://npm-stat.com/charts.html?package=lionxstorage)
[![code style](https://img.shields.io/badge/code_style-prettier-ff69b4.svg?color=green)](https://github.com/prettier/prettier)
[![jsDelivr hits (npm)](https://img.shields.io/jsdelivr/npm/hm/lionxstorage?color=orange)](https://cdn.jsdelivr.net/npm/lionxstorage@latest/dist/lionxstorage.js)
![maintained](https://img.shields.io/badge/maintained-yes-blueviolet)
[![license](https://img.shields.io/badge/license-MIT-yellow.svg)](https://opensource.org/licenses/MIT)


lionxStorage is a zero-dependency JavaScript and TypeScript library that provides a unified, secure interface for storing and retrieving data across browser and server (Node.js) environments — including `localStorage`, `sessionStorage`, `cookies`, `indexedDB`, `cache`, `opfs`, `memory`, and `file`. It is designed to work seamlessly in React, plain HTML, Node.js, and any modern frontend framework.

See the [examples folder](https://github.com/vivekmengu016/lionxstorage/tree/main/src/examples) for more examples.

<br/>

## Installation

You can install lionxStorage via npm:

```bash
npm install lionxstorage --save
```

### React

```jsx
import React, { useEffect, useState } from "react";
import lionxStorage from "lionxstorage";

const ProfileCard = () => {
  const [shopper, setShopper] = useState(null);

  useEffect(() => {
    const profileStore = new lionxStorage({
      type: "localStorage",
      name: "profile",
    });

    profileStore.set("shopper", { name: "Ada", city: "Hyderabad" });
    setShopper(profileStore.get("shopper"));

    return () => profileStore.destroy();
  }, []);

  return (
    <div>
      <p>{shopper ? `${shopper.name} — ${shopper.city}` : "Loading..."}</p>
    </div>
  );
};
```

### HTML (jsDelivr CDN)

Or to use lionxStorage in plain HTML, drop a single JavaScript file into your page:

```html
<script src="https://cdn.jsdelivr.net/npm/lionxstorage@latest/dist/lionxstorage.js"></script>
<script>
  const preferenceStore = new lionxStorage({
    type: "localStorage",
    name: "preference",
  });

  preferenceStore.set("theme", "dark");
  preferenceStore.set("city", "Hyderabad");

  console.log(preferenceStore.get("theme")); // Output: 'dark'
  console.log(preferenceStore.getMany(["theme", "city"]));
</script>
```

<br/>

## 🌱 API

lionxStorage simplifies data management with a consistent API across all storage types. Create an instance with an options object (or the shorthand `new lionxStorage("localStorage")`). Each instance can be named — by default the name is `"lionxstorage"`, and keys are automatically namespaced (`name::key`) so multiple instances stay isolated.

```javascript
import lionxStorage from "lionxstorage";

const profileStore = new lionxStorage({
  type: "localStorage",   // Storage type (default: "localStorage")
  name: "profile",        // Optional instance name (default: "lionxstorage")
  debug: false,           // Print operations with console.table when true
  secret: undefined,      // Optional AES-256-GCM encryption secret
  namespace: true,        // Prefix keys with instance name (default: true)
  onInit({ get, set }) {  // Optional hook called once on initialization
    // Hydrate from remote or set defaults (does not trigger onWrite)
  },
  onWrite({ key, value, action, entries }) { // Optional hook called after writes
    // Send changes to your own backend
  },
});

await profileStore.ready;
```

> **Note:** `localStorage`, `sessionStorage`, `cookies`, and `memory` return values synchronously. `indexedDB`, `cache`, `opfs`, `file`, and any store with `secret` encryption return Promises. Using `await` works safely for both.

Here is a list of lionxStorage API methods along with their arguments and explanations.

### 🔸 `store.set(key, value, options)`
  - Sets a key-value pair in the storage.
    1. `key: string` **[Required]** The unique identifier under which the value will be stored.
    2. `value: string | number | boolean | object | null` **[Required]** Any JSON-serializable data.
    3. `options: Object` **[Optional]** Additional options: `ttl` (milliseconds), `expires` (`Date`), `silent` (`boolean` to skip `onWrite`), and cookie attributes (`path`, `domain`, `sameSite`, `secure`, `httpOnly`, `maxAge`).

### 🔸 `store.get(key, id?)`
  - Retrieves the value associated with the specified key (returns `null` if missing or expired).
    1. `key: string` **[Required]** The key (or object store name for `indexedDB`).
    2. `id?: any` **[Optional]** Record ID when reading a single record from `indexedDB`.

### 🔸 `store.update(key, value, options?)`
  - Updates the value associated with the specified key if it exists. For `indexedDB`, merges fields onto the existing record matching `value.id`.
    1. `key: string` **[Required]** The key to update.
    2. `value: any` **[Required]** The new data.

### 🔸 `store.remove(key, id?)`
  - Removes the data associated with the specified key.
    1. `key: string` **[Required]** The key (or object store name for `indexedDB`).
    2. `id?: any` **[Optional]** Record ID when deleting from `indexedDB`.

### 🔸 `store.setMany(entries, options?)`
  - Writes multiple key-value pairs in a single call. For `indexedDB`, pass `(objectStoreName, records, options?)`.
    1. `entries: Record<string, any> | Array<[string, any]> | Array<{ key: string, value: any }>` **[Required]** The entries to store (up to 5,000 per call). For `indexedDB`, the first argument is `objectStoreName: string` and the second is `records: Array<object>`.
    2. `options?: Object` **[Optional]** Same options as `set` (`ttl`, `expires`, `silent`, and cookie attributes).

### 🔸 `store.getMany(keys)`
  - Reads multiple keys in a single call and returns an object mapping each key to its value (or `null` if missing/expired). For `indexedDB`, pass `(objectStoreName, ids)` to receive an array of records.
    1. `keys: string[]` **[Required]** The list of keys to retrieve (up to 5,000 per call). For `indexedDB`, pass `objectStoreName: string` followed by `ids: any[]`.

### 🔸 `store.removeMany(keys)`
  - Removes multiple keys in a single call. For `indexedDB`, pass `(objectStoreName, ids)`.
    1. `keys: string[]` **[Required]** The list of keys to delete (up to 5,000 per call). For `indexedDB`, pass `objectStoreName: string` followed by `ids: any[]`.

### 🔸 `store.getAll(storeName?)`
  - Returns an object containing all key-value pairs belonging to this instance's namespace. For `indexedDB`, returns all records in the specified object store.
    1. `storeName?: string` **[Optional / Required for `indexedDB`]** The object store name when using `indexedDB`.

### 🔸 `store.keys()`
  - Returns an array of all keys belonging to this instance's namespace (not used for `indexedDB`; use `get(storeName)` instead).

### 🔸 `store.has(key, id?)`
  - Checks whether a key exists and is not expired, returning `true` or `false`.
    1. `key: string` **[Required]** The key (or object store name for `indexedDB`).
    2. `id?: any` **[Optional / Required for `indexedDB`]** Record ID when checking `indexedDB`.

### 🔸 `store.clear(storeName?)`
  - Removes all keys belonging to this instance's namespace without touching other instances or unrelated keys.
    1. `storeName?: string` **[Optional / Required for `indexedDB`]** The object store name to clear when using `indexedDB`.

#### Bulk Operations Example

```javascript
const preferenceStore = new lionxStorage({
  type: "localStorage",
  name: "preference",
});

// Bulk write
preferenceStore.setMany({
  theme: "dark",
  city: "Hyderabad",
  currency: "INR",
});

// Bulk read
const settings = preferenceStore.getMany(["theme", "city", "currency", "missing"]);
// { theme: "dark", city: "Hyderabad", currency: "INR", missing: null }

// Bulk remove & inspect
preferenceStore.removeMany(["currency"]);
preferenceStore.keys();       // ["theme", "city"]
preferenceStore.getAll();     // { theme: "dark", city: "Hyderabad" }
preferenceStore.has("theme"); // true
preferenceStore.clear();
```

### 🔸 `store.destroy()`
  - Releases the instance cleanly without memory leaks: closes `indexedDB` connections, clears `memory` storage, drops hook references, and wipes in-memory encryption key handles. Persistent browser and file data stays intact until you call `clear()`.

### 🔸 `lionxStorage.supported()`
  - Static helper that returns an array of storage types supported in the current runtime environment (e.g., `["localStorage", "sessionStorage", "cookies", "indexedDB", "cache", "opfs", "memory"]` in the browser, or `["cookies", "memory", "file"]` in Node.js).

### 🔸 `lionxStorage.environment()`
  - Static helper that detects the current runtime and returns `"browser"` or `"server"`.

<br/>

## 🪝 Remote Sync Hooks (`onInit` & `onWrite`)

Use `onInit` to hydrate initial state from your backend and `onWrite` to push local changes to your remote API with your own HTTP client (`fetch`, `axios`, etc.).

- Writes made inside `onInit` (before `store.ready` resolves) do **not** trigger `onWrite`, preventing infinite sync loops.
- `onWrite` receives `{ name, type, environment, action, key, value, entries, timestamp }`.
- Errors thrown or rejected in `onWrite` do not roll back the local write.
- Pass `{ silent: true }` to `set` / `update` / `setMany` to skip `onWrite` for a specific call.

```javascript
const cartStore = new lionxStorage({
  type: "localStorage",
  name: "cart",
  async onInit({ get, set }) {
    if (get("items")) return;
    const response = await fetch("/api/cart");
    const items = await response.json();
    set("items", items);
  },
  onWrite({ key, value, action, entries }) {
    fetch("/api/cart", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key, value, action, entries }),
    });
  },
});

await cartStore.ready;
cartStore.set("items", [{ sku: "notebook", quantity: 1 }]);
```

<br/>

## 🐞 Debug Mode

Set `debug: true` to log every storage operation as a structured table using `console.table` (showing `instance`, `storage`, `action`, `key`, `value`, and `at`).

```javascript
const profileStore = new lionxStorage({
  type: "localStorage",
  name: "profile",
  debug: true,
});
```

> **Tip:** Keep `debug: false` in production so stored values are not printed to the browser console.

<br/>

## 🔒 Security & Memory Safety

- **Namespace Isolation:** Each named instance prefixes its keys (`name::key`), so `clear()` and `keys()` only touch that instance's data.
- **AES-256-GCM Encryption:** Pass `secret` to encrypt stored values using Web Crypto (PBKDF2 key derivation bound to the instance name + random 96-bit IV per write).
- **TTL / Expiration:** Pass `{ ttl: 15 * 60 * 1000 }` or `{ expires: new Date(...) }`. Expired items return `null` and are automatically removed on read.
- **Prototype Pollution Protection:** Keys named `__proto__`, `constructor`, and `prototype` are rejected, and JSON parsing strips them.
- **Hardened Cookies:** Defaults to `Path=/` and `SameSite=Lax`, auto-adds `Secure` on HTTPS, enforces `Secure` when `SameSite=None`, blocks header injection (`\r\n`, `;`), and enforces the 4096-byte cookie limit.
- **Safe File Storage:** Writes only inside `directory/instance-name` with `0600` file permissions and atomic temp-file renames.
- **No Memory Leaks:** Call `store.destroy()` when unmounting components or finishing a request to close `indexedDB` handles and release hooks and key material.

```javascript
const sessionStore = new lionxStorage({
  type: "sessionStorage",
  name: "session",
  secret: "your-strong-secret-key",
});

await sessionStore.set(
  "checkout",
  { token: "checkout-token", cartId: "cart_19" },
  { ttl: 15 * 60 * 1000 }
);
```

<br/>

## 🔥 Usage in React Environment

```jsx
import React, { useEffect, useState } from "react";
import lionxStorage from "lionxstorage";

const ExampleComponent = () => {
  const [user, setUser] = useState(null);

  useEffect(() => {
    const profileStore = new lionxStorage({
      type: "localStorage",
      name: "profile",
    });

    // Set data
    profileStore.set("user", { name: "John" });

    // Get data
    setUser(profileStore.get("user"));

    // Clean up on unmount
    return () => profileStore.destroy();
  }, []);

  return (
    <div>
      <p>Stored Value: {user?.name}</p>
    </div>
  );
};
```

<br/>

## 🌟 Supported Storage Types

Each storage type serves specific purposes, and choosing the right one depends on factors like data size, persistence requirements, environment (browser vs. server), and querying capabilities.

| Storage | Browser | Server (Node.js) |
| --- | --- | --- |
| [localStorage](#localstorage) | Yes | No |
| [sessionStorage](#sessionstorage) | Yes | No |
| [cookies](#cookies) | `document.cookie` | Cookie jar + `Cookie` / `Set-Cookie` headers |
| [indexedDB](#indexeddb) | Yes | No |
| [cache](#cache) | Cache Storage API | No |
| [opfs](#opfs) | Origin Private File System | No |
| [memory](#memory) | Yes | Yes |
| [file](#file) | No | Yes (Node.js filesystem) |

### <a id="localstorage"> localStorage: </a>

**Description :** Provides persistent storage with a capacity of approximately 5 MB, allowing data to persist across browser sessions.

**Use Case :** Ideal for storing user preferences, settings, or cached data that needs to survive browser closures.

#### Example Usage

```javascript
const profileStore = new lionxStorage({ type: "localStorage", name: "profile" });

profileStore.set("user", { id: 1, name: "John" });
console.log(profileStore.get("user"));

profileStore.update("user", { id: 1, name: "John Doe" });
console.log(profileStore.get("user"));

profileStore.remove("user");
console.log(profileStore.get("user"));
```
<br/>

---

### <a id="sessionstorage"> sessionStorage: </a>

**Description :** Similar to `localStorage`, but data is cleared when the browser tab or session ends.

**Use Case :** Suitable for temporary session-specific information such as multi-step forms or checkout drafts.

#### Example Usage

```javascript
const sessionStore = new lionxStorage({ type: "sessionStorage", name: "session" });

sessionStore.set("draftOrder", { sku: "notebook", quantity: 2 });
console.log(sessionStore.get("draftOrder"));

sessionStore.update("draftOrder", { sku: "notebook", quantity: 3 });
console.log(sessionStore.get("draftOrder"));

sessionStore.remove("draftOrder");
```
<br/>

---

### <a id="cookies"> cookies: </a>

**Description :** Stores data in browser cookies (`document.cookie`) on the client, or in an isolated cookie jar on Node.js with `getCookieHeader()` and `getSetCookieHeaders()`.

**Use Case :** Managing authentication tokens, consent preferences, or small pieces of state shared between client and server.

#### Browser Example

```javascript
const consentStore = new lionxStorage({ type: "cookies", name: "consent" });

consentStore.set(
  "choice",
  { analytics: true },
  { expires: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), path: "/" }
);
console.log(consentStore.get("choice"));

consentStore.remove("choice");
```

#### Server (Node.js) Example

```javascript
const sessionStore = new lionxStorage({
  type: "cookies",
  name: "session",
  cookieHeader: request.headers.cookie,
});

sessionStore.set(
  "shopper",
  { id: 7, name: "Ada" },
  { httpOnly: true, sameSite: "Lax", path: "/" }
);
response.setHeader("Set-Cookie", sessionStore.getSetCookieHeaders());
sessionStore.destroy();
```
<br/>

---

### <a id="indexeddb"> indexedDB: </a>

**Description :** Asynchronous browser database with larger capacity for structured records.

**Use Case :** Offline data storage, catalogs, and data-intensive web applications.

#### Example Usage

```javascript
const catalogStore = new lionxStorage({
  type: "indexedDB",
  name: "catalog",
  databaseName: "userData",
  version: 1,
});

async function runCatalog() {
  try {
    await catalogStore.init(["user", "fruits"]);

    // Single operations
    await catalogStore.set("user", { id: 1, name: "John" });
    console.log(await catalogStore.get("user"));

    await catalogStore.update("user", { id: 1, name: "John Doe" });
    await catalogStore.remove("user", 1);

    // Bulk operations
    await catalogStore.setMany("fruits", [
      { id: 123, name: "Apple", price: 200 },
      { id: 124, name: "Banana", price: 100 },
      { id: 125, name: "Cherry", price: 150 },
    ]);

    console.log(await catalogStore.getMany("fruits", [123, 124]));
    await catalogStore.removeMany("fruits", [123]);
  } catch (error) {
    console.log("IndexedDB caught error:", error);
  } finally {
    catalogStore.destroy();
  }
}

runCatalog();
```

- **NOTE:** For `indexedDB`, always provide a unique `id` when creating records (e.g., `{ id: 123, ... }`).

<br/>

---

### <a id="cache"> cache (Cache Storage): </a>

**Description :** Asynchronous browser Cache Storage API, ideal for caching API payloads or UI assets.

```javascript
const previewStore = new lionxStorage({ type: "cache", name: "preview" });

await previewStore.set("banner", { title: "Winter Sale" });
console.log(await previewStore.get("banner"));
```
<br/>

---

### <a id="opfs"> opfs (Origin Private File System): </a>

**Description :** High-performance, origin-private browser file storage for larger structured payloads.

```javascript
const draftStore = new lionxStorage({ type: "opfs", name: "draft" });

await draftStore.set("note", { body: "Ship the notebook first." });
console.log(await draftStore.get("note"));
```
<br/>

---

### <a id="memory"> memory: </a>

**Description :** Fast, private in-memory storage that works in both browser and Node.js environments. Data is cleared when `destroy()` is called.

```javascript
const requestStore = new lionxStorage({ type: "memory", name: "request" });

requestStore.set("traceId", "req_2048");
console.log(requestStore.get("traceId"));
requestStore.destroy();
```
<br/>

---

### <a id="file"> file (Node.js): </a>

**Description :** Persistent, encrypted-capable JSON file storage on the Node.js filesystem. Files are stored inside `directory/instance-name` with `0600` permissions.

```javascript
const catalogFileStore = new lionxStorage({
  type: "file",
  name: "catalog",
  directory: "/var/lib/lionxstorage",
});

await catalogFileStore.setMany({
  lastImport: "2026-12-11T00:00:00.000Z",
  productCount: 128,
});
console.log(await catalogFileStore.getAll());
catalogFileStore.destroy();
```

<br/>

### Screenshot

<img src="screenshot.png">

## Need Assistance?

Lost? Need help? Try the lionxStorage API documentation.

If you're facing challenges or wish to contribute to lionxStorage, check the [existing issues](https://github.com/vivekmengu016/lionxstorage/issues) to see if your concern has been addressed. If not, [please open a new issue](https://github.com/vivekmengu016/lionxstorage/issues/new) to seek help or share your insights. Your contributions and feedback are valued!

## Framework Support

lionxStorage is designed to be framework-agnostic, making it suitable for integration with various frontend and backend frameworks. Whether you are working with React, Angular, Vue, Next.js, Nuxt, Svelte, Remix, Express, Fastify, or plain HTML/Node.js, lionxStorage provides a consistent and easy-to-use interface for data storage.

## License

lionxStorage is licensed under the MIT License - see the [LICENSE](https://github.com/vivekmengu016/lionxstorage/blob/main/LICENSE) file for details.

---

Copyright (c) 2024 [Vivek Mengu](https://github.com/vivekmengu016)
([Contributors](https://github.com/vivekmengu016/lionxstorage/graphs/contributors)).
