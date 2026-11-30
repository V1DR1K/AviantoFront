const roundMoney = (value: number) => {
  if (!Number.isFinite(value)) return value;
  const sign = Math.sign(value);
  const amount = Math.abs(value);
  return sign * Math.round((amount + Number.EPSILON * Math.max(1, amount)) * 100) / 100;
};

export type FichaBudgetLine = {
  precioUnitario: number;
  descuento: number;
  estadoTrabajo?: string;
};

export function normalizeDiscountPercentage(value: string | number) {
  const percentage = typeof value === "string" && value.trim() === "" ? 0 : Number(value);
  if (!Number.isFinite(percentage)) return 0;
  return roundMoney(Math.min(100, Math.max(0, percentage)));
}

export function percentageFromDiscount(price: number, discount: number) {
  if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(discount) || discount <= 0) return 0;
  return normalizeDiscountPercentage((discount / price) * 100);
}

export function calculateUnitDiscount(priceOrigin: number, percentage: number, exchangeRate = 1) {
  const descuentoOrigen = roundMoney(Math.max(0, priceOrigin) * normalizeDiscountPercentage(percentage) / 100);
  return {
    descuentoOrigen,
    descuento: roundMoney(descuentoOrigen * Math.max(0, exchangeRate)),
  };
}

export function calculateFichaBudget({
  trabajos,
  descuentoGlobal,
  iva,
  totalRepuestos,
}: {
  trabajos: FichaBudgetLine[];
  descuentoGlobal: number;
  iva: boolean;
  totalRepuestos: number;
}) {
  const subtotalTrabajos = roundMoney(trabajos.reduce(
    (sum, trabajo) => trabajo.estadoTrabajo === "Cancelado"
      ? sum
      : sum + Number(trabajo.precioUnitario) - Number(trabajo.descuento),
    0,
  ));
  const descuentoGlobalRedondeado = roundMoney(Math.max(0, descuentoGlobal));
  const descuentoGlobalValido = descuentoGlobalRedondeado <= subtotalTrabajos;
  const baseImponibleTrabajos = roundMoney(Math.max(0, subtotalTrabajos - descuentoGlobalRedondeado));
  const ivaTotal = iva ? roundMoney(baseImponibleTrabajos * 0.21) : 0;
  const totalFicha = roundMoney(baseImponibleTrabajos + ivaTotal);
  const totalPresupuesto = roundMoney(totalFicha + totalRepuestos);

  return {
    subtotalTrabajos,
    baseImponibleTrabajos,
    ivaTotal,
    totalFicha,
    totalPresupuesto,
    descuentoGlobalValido,
  };
}
