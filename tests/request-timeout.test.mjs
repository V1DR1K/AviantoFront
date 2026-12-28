import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { fetchWithTimeout } from "../lib/request-timeout.ts";

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

const hang = (_input, init) => new Promise((_resolve, reject) => {
  init.signal.addEventListener("abort", () => reject(new DOMException("abortado", "AbortError")));
});

test("corta una consulta colgada después de reintentar", async () => {
  let calls = 0;
  globalThis.fetch = (...args) => { calls += 1; return hang(...args); };
  await assert.rejects(fetchWithTimeout("/x", {}, { timeoutMs: 20, retries: 1 }), /tardó demasiado/);
  assert.equal(calls, 2);
});

test("el reintento recupera una consulta perdida", async () => {
  let calls = 0;
  globalThis.fetch = (...args) => (calls += 1) === 1 ? hang(...args) : Promise.resolve(new Response("ok"));
  const response = await fetchWithTimeout("/x", {}, { timeoutMs: 20, retries: 1 });
  assert.equal(await response.text(), "ok");
});

test("si la cancela la pantalla no reintenta ni cambia el error", async () => {
  let calls = 0;
  globalThis.fetch = (...args) => { calls += 1; return hang(...args); };
  const controller = new AbortController();
  const pending = fetchWithTimeout("/x", { signal: controller.signal }, { timeoutMs: 1000, retries: 1 });
  controller.abort();
  await assert.rejects(pending, { name: "AbortError" });
  assert.equal(calls, 1);
});

test("respeta respuestas sin cuerpo", async () => {
  globalThis.fetch = () => Promise.resolve(new Response(null, { status: 204 }));
  assert.equal((await fetchWithTimeout("/x", {}, { timeoutMs: 100 })).status, 204);
});
