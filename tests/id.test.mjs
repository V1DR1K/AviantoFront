import assert from "node:assert/strict";
import test from "node:test";
import { nuevoId } from "../lib/id.ts";

test("genera un UUID v4 válido aunque no exista crypto.randomUUID (HTTP por IP local)", (t) => {
  const original = crypto.randomUUID;
  Object.defineProperty(crypto, "randomUUID", { value: undefined, configurable: true });
  t.after(() => Object.defineProperty(crypto, "randomUUID", { value: original, configurable: true }));
  const ids = new Set(Array.from({ length: 100 }, nuevoId));
  assert.equal(ids.size, 100);
  for (const id of ids) assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});
