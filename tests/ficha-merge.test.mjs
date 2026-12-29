import assert from "node:assert/strict";
import test from "node:test";
import { combinarFicha } from "../lib/ficha-merge.ts";

const trabajo = (id, descripcion, extra = {}) => ({
  id, descripcion, precioUnitario: 100, descuento: 0, descuentoPorcentaje: 0, monedaOrigen: "ARS",
  precioOrigen: 100, descuentoOrigen: 0, estadoTrabajo: "Pendiente", ...extra,
});
const ficha = (trabajos, extra = {}) => ({ clienteId: "c", motoId: "m", descuentoGlobal: 0, iva: false, revision: "r1", trabajos, ...extra });

test("conserva lo que cambió cada persona sin preguntar", () => {
  const base = ficha([trabajo("1", "Frenos")]);
  const mia = ficha([trabajo("1", "Frenos", { precioOrigen: 150, precioUnitario: 150 }), trabajo(undefined, "Cadena")]);
  const guardada = ficha([trabajo("1", "Frenos", { estadoTrabajo: "Realizado" }), trabajo("2", "Aceite")], { revision: "r2", observaciones: "Pierde aceite" });

  const { request, conflictos } = combinarFicha(base, mia, guardada);

  assert.equal(conflictos.length, 0);
  assert.equal(request.revision, "r2");
  assert.equal(request.observaciones, "Pierde aceite");
  assert.deepEqual(request.trabajos.map((t) => [t.descripcion, t.precioOrigen, t.estadoTrabajo]), [["Frenos", 150, "Realizado"], ["Aceite", 100, "Pendiente"], ["Cadena", 100, "Pendiente"]]);
});

test("si las dos personas cambiaron lo mismo, queda lo guardado hasta que se elija", () => {
  const base = ficha([trabajo("1", "Frenos")]);
  const mia = ficha([trabajo("1", "Frenos", { precioOrigen: 150 })], { observaciones: "Mía" });
  const guardada = ficha([trabajo("1", "Frenos", { precioOrigen: 200 })], { observaciones: "Suya" });

  const sinElegir = combinarFicha(base, mia, guardada);
  assert.deepEqual(sinElegir.conflictos.map((c) => c.id), ["observaciones", "1:precio"]);
  assert.equal(sinElegir.request.trabajos[0].precioOrigen, 200);
  assert.equal(sinElegir.request.observaciones, "Suya");

  const eligiendo = combinarFicha(base, mia, guardada, { observaciones: "mia", "1:precio": "mia" });
  assert.equal(eligiendo.request.trabajos[0].precioOrigen, 150);
  assert.equal(eligiendo.request.observaciones, "Mía");
});

test("quitar un trabajo que la otra persona cambió se pregunta", () => {
  const base = ficha([trabajo("1", "Frenos"), trabajo("2", "Aceite")]);
  const mia = ficha([trabajo("2", "Aceite")]);
  const guardada = ficha([trabajo("1", "Frenos", { estadoTrabajo: "Realizado" }), trabajo("2", "Aceite")]);

  assert.equal(combinarFicha(base, mia, guardada).request.trabajos[0].estadoTrabajo, "Realizado");
  assert.deepEqual(combinarFicha(base, mia, guardada, { "1:quitado": "mia" }).request.trabajos.map((t) => t.id), ["2"]);
});

test("un trabajo que la otra persona quitó solo vuelve como uno nuevo si se elige", () => {
  const base = ficha([trabajo("1", "Frenos")]);
  const mia = ficha([trabajo("1", "Frenos", { precioOrigen: 150 })]);
  const guardada = ficha([]);

  assert.equal(combinarFicha(base, mia, guardada).request.trabajos.length, 0);
  const { request } = combinarFicha(base, mia, guardada, { "1:cancelado": "mia" });
  assert.deepEqual(request.trabajos.map((t) => [t.id, t.estadoTrabajo]), [[undefined, "Pendiente"]]);
});

test("un trabajo que la otra persona quitó y yo no toqué no vuelve", () => {
  const base = ficha([trabajo("1", "Frenos"), trabajo("2", "Aceite")]);
  const { request, conflictos, suyos } = combinarFicha(base, base, ficha([trabajo("2", "Aceite")]));

  assert.equal(conflictos.length, 0);
  assert.deepEqual(request.trabajos.map((t) => t.id), ["2"]);
  assert.deepEqual(suyos, ["Quitó «Frenos»"]);
});
