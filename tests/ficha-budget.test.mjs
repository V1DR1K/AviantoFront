import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateFichaBudget,
  calculateUnitDiscount,
  normalizeDiscountPercentage,
  percentageFromDiscount,
} from "../lib/ficha-budget.ts";
import { roundMoney } from "../lib/format.ts";

test("unit discounts keep percentage and round their source and ARS amounts consistently", () => {
  const discount = calculateUnitDiscount(85, 12.5, 1350);

  assert.deepEqual(discount, { descuentoOrigen: 10.63, descuento: 14350.5 });
  assert.equal(percentageFromDiscount(85, discount.descuentoOrigen), 12.51);
  assert.equal(normalizeDiscountPercentage(120), 100);
  assert.equal(normalizeDiscountPercentage(-2), 0);
});

test("global discount is applied after line discounts and IVA is calculated over the remaining work subtotal", () => {
  const usdDiscount = calculateUnitDiscount(85, 12.5, 1350);
  const budget = calculateFichaBudget({
    trabajos: [
      { precioUnitario: 100000, descuento: 10000, estadoTrabajo: "Pendiente" },
      { precioUnitario: 114750, descuento: usdDiscount.descuento, estadoTrabajo: "Realizado" },
      { precioUnitario: 50000, descuento: 0, estadoTrabajo: "Cancelado" },
    ],
    descuentoGlobal: 5000,
    iva: true,
    totalRepuestos: 12000,
  });

  assert.deepEqual(budget, {
    subtotalTrabajos: 190399.5,
    baseImponibleTrabajos: 185399.5,
    ivaTotal: 38933.9,
    totalFicha: 224333.4,
    totalPresupuesto: 236333.4,
    descuentoGlobalValido: true,
  });
  assert.equal(roundMoney(185399.5 * 0.21), budget.ivaTotal);
});

test("global discount cannot exceed active work subtotal", () => {
  const budget = calculateFichaBudget({
    trabajos: [
      { precioUnitario: 1000, descuento: 0, estadoTrabajo: "Pendiente" },
      { precioUnitario: 900, descuento: 0, estadoTrabajo: "Cancelado" },
    ],
    descuentoGlobal: 1000.01,
    iva: false,
    totalRepuestos: 0,
  });

  assert.equal(budget.subtotalTrabajos, 1000);
  assert.equal(budget.descuentoGlobalValido, false);
  assert.equal(budget.totalFicha, 0);
});
