import assert from "node:assert/strict";
import test from "node:test";
import { plazoFicha } from "../lib/ficha-plazo.ts";

test("el límite es exclusivo y usa el instante de entrega con zona horaria", () => {
  const ficha = { estado: "Entregada", fechaCierre: "2026-11-16T15:00:00-03:00" };
  const cierre = Date.parse("2026-11-16T18:00:00Z");
  assert.equal(plazoFicha(ficha, false, cierre - 1), null);
  assert.ok(plazoFicha(ficha, false, cierre));
  assert.ok(plazoFicha(ficha, false, cierre + 1));
  assert.equal(plazoFicha(ficha, true, cierre + 1), null);
});

test("sin entrega no vence y las entregas sin fecha verificable requieren administración", () => {
  for (const fechaCierre of [null, "inválida"]) {
    assert.equal(plazoFicha({ estado: "Pendiente", fechaCierre }, false), null);
    assert.ok(plazoFicha({ estado: "Entregada", fechaCierre }, false));
    assert.equal(plazoFicha({ estado: "Entregada", fechaCierre }, true), null);
  }
});
