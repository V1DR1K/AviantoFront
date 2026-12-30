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

export type FichaBudgetCurrencyLine = FichaBudgetLine & {
  monedaOrigen?: "ARS" | "USD";
  precioOrigen?: number | null;
  descuentoOrigen?: number | null;
};

/**
 * Separa el presupuesto en dos cuentas, según la moneda en la que se anotó cada trabajo o repuesto,
 * sin convertir dólares a pesos. Devuelve null si no hay nada en dólares. El descuento global (en pesos) se reparte en proporción entre ambas
 * monedas y el IVA se aplica a cada una; los repuestos suman en su moneda, sin descuento ni IVA.
 */
export function calculateCurrencyTotals({
  trabajos,
  descuentoGlobal,
  iva,
  totalRepuestos,
  totalRepuestosUsd = 0,
}: {
  trabajos: FichaBudgetCurrencyLine[];
  descuentoGlobal: number;
  iva: boolean;
  totalRepuestos: number;
  totalRepuestosUsd?: number;
}) {
  const activos = trabajos.filter((trabajo) => trabajo.estadoTrabajo !== "Cancelado");
  if (totalRepuestosUsd <= 0 && !activos.some((trabajo) => trabajo.monedaOrigen === "USD")) return null;

  let trabajosArs = 0;
  let trabajosUsd = 0;
  let subtotalConvertido = 0;
  for (const trabajo of activos) {
    const neto = Number(trabajo.precioUnitario) - Number(trabajo.descuento);
    subtotalConvertido += neto;
    if (trabajo.monedaOrigen === "USD") trabajosUsd += Number(trabajo.precioOrigen ?? 0) - Number(trabajo.descuentoOrigen ?? 0);
    else trabajosArs += neto;
  }
  const proporcion = subtotalConvertido > 0
    ? Math.max(0, subtotalConvertido - Math.max(0, descuentoGlobal)) / subtotalConvertido
    : 1;
  const factor = proporcion * (iva ? 1.21 : 1);

  const cuenta = (trabajos: number) => ({
    trabajos: roundMoney(trabajos),
    descuento: roundMoney(trabajos * (1 - proporcion)),
    iva: iva ? roundMoney(trabajos * proporcion * 0.21) : 0,
  });

  return {
    pesos: roundMoney(trabajosArs * factor + totalRepuestos),
    dolares: roundMoney(trabajosUsd * factor + totalRepuestosUsd),
    detalle: { pesos: cuenta(trabajosArs), dolares: cuenta(trabajosUsd), repuestos: roundMoney(totalRepuestos), repuestosUsd: roundMoney(totalRepuestosUsd) },
  };
}

export type FichaCurrencyTotals = ReturnType<typeof calculateCurrencyTotals>;
