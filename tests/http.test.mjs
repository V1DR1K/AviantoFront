import assert from "node:assert/strict";
import test from "node:test";
import { fetchConLimite, SinRespuestaError } from "../lib/http.ts";

// Un servidor que no contesta nunca; solo termina si se corta el pedido.
const colgado = (_input, init) => new Promise((_resolve, reject) => {
  init.signal.addEventListener("abort", () => reject(init.signal.reason), { once: true });
});

function conFetch(t, implementacion) {
  const original = globalThis.fetch;
  const llamadas = [];
  globalThis.fetch = (input, init) => { llamadas.push(init); return implementacion(input, init, llamadas.length); };
  t.after(() => { globalThis.fetch = original; });
  return llamadas;
}

test("una lectura colgada se reintenta una vez y después avisa", async (t) => {
  const llamadas = conFetch(t, colgado);
  await assert.rejects(fetchConLimite("/api/clientes", {}, { timeoutMs: 10 }), SinRespuestaError);
  assert.equal(llamadas.length, 2);
});

test("si el segundo intento responde, no se ve ningún error", async (t) => {
  conFetch(t, (input, init, numero) => numero === 1 ? colgado(input, init) : Promise.resolve(new Response("ok")));
  const respuesta = await fetchConLimite("/api/clientes", {}, { timeoutMs: 10 });
  assert.equal(await respuesta.text(), "ok");
});

test("una escritura nunca se reenvía sola", async (t) => {
  const llamadas = conFetch(t, colgado);
  await assert.rejects(fetchConLimite("/api/perfiles", { method: "POST", body: "{}" }, { timeoutMs: 10 }), /se guardó/);
  assert.equal(llamadas.length, 1);
});

test("cancelar la búsqueda corta el pedido sin reintentar ni mostrar aviso", async (t) => {
  const llamadas = conFetch(t, colgado);
  const control = new AbortController();
  const pedido = fetchConLimite("/api/clientes", { signal: control.signal }, { timeoutMs: 1000 });
  control.abort();
  await assert.rejects(pedido, { name: "AbortError" });
  assert.equal(llamadas.length, 1);
});
