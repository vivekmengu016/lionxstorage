export function previewValue(value: unknown): string | number | boolean | null {
  if (value === null || typeof value === "undefined") return null;
  if (typeof value === "string") {
    return value.length > 500 ? `${value.slice(0, 500)}…` : value;
  }
  if (typeof value === "number" || typeof value === "boolean") return value;
  try {
    const text = JSON.stringify(value);
    return text.length > 500 ? `${text.slice(0, 500)}…` : text;
  } catch (_error) {
    return String(value);
  }
}

export function debugTable(rows: Array<Record<string, unknown>>): void {
  if (typeof console === "undefined" || typeof console.table !== "function") return;
  console.table(rows);
}
