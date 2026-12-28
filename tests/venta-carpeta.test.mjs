import assert from "node:assert/strict";
import test from "node:test";
import { faltantesCarpeta, tipoRequisito } from "../lib/venta-carpeta.ts";

const item = (etiqueta, obligatorio, variable, estado = "Pendiente") => ({ etiqueta, obligatorio, variable, estado });

test("separa los faltantes obligatorios y variables", () => {
  const faltantes = faltantesCarpeta([
    item("Título", true, false),
    item("08 firmado", true, false, "Realizado"),
    item("Informe de dominio", false, true),
    item("Verificación", false, true, "No aplica"),
    item("Manual", false, false),
  ]);
  assert.deepEqual(faltantes.obligatorios.map((i) => i.etiqueta), ["Título"]);
  assert.deepEqual(faltantes.variables.map((i) => i.etiqueta), ["Informe de dominio"]);
});

test("nombra el tipo de cada requisito", () => {
  assert.equal(tipoRequisito(item("a", true, false)), "Obligatorio");
  assert.equal(tipoRequisito(item("b", false, true)), "Variable");
  assert.equal(tipoRequisito(item("c", false, false)), "Opcional");
});
