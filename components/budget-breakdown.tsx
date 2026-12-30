"use client";

import type { ReactNode } from "react";
import { calculateCurrencyTotals, type FichaBudgetCurrencyLine, type FichaCurrencyTotals } from "../lib/ficha-budget";
import { foreignMoney, money, paymentAmount } from "../lib/format";

/** Importes de un renglón en la moneda en la que se anotó. */
export function lineAmounts(trabajo: FichaBudgetCurrencyLine) {
  const usd = trabajo.monedaOrigen === "USD";
  const precio = Number(usd ? trabajo.precioOrigen ?? 0 : trabajo.precioUnitario);
  const descuento = Number(usd ? trabajo.descuentoOrigen ?? 0 : trabajo.descuento);
  return { precio, descuento, neto: Math.max(0, precio - descuento), format: usd ? foreignMoney : paymentAmount };
}

/** Total de una ficha sin repuestos; con trabajos en dólares, los dos importes por separado. */
export function fichaTotalText(ficha: { total: number; totalUsd?: number; cobroEnPesos?: boolean; trabajos?: FichaBudgetCurrencyLine[]; descuentoGlobal?: number; iva?: boolean }) {
  // Se muestran los importes guardados, que son los que se cobran.
  if (!ficha.cobroEnPesos && (ficha.totalUsd ?? 0) > 0) return `${money(ficha.total)} + ${foreignMoney(ficha.totalUsd ?? 0)}`;
  const totales = calculateCurrencyTotals({ trabajos: ficha.trabajos ?? [], descuentoGlobal: ficha.descuentoGlobal ?? 0, iva: Boolean(ficha.iva), totalRepuestos: 0 });
  return totales ? `${money(totales.pesos)} + ${foreignMoney(totales.dolares)}` : money(ficha.total);
}

export function BudgetTotals({ totalPresupuesto, totalesPorMoneda, className }: {
  totalPresupuesto: number;
  totalesPorMoneda?: FichaCurrencyTotals;
  className: string;
}) {
  if (!totalesPorMoneda) return <div className={className}><span>Total presupuesto</span><strong>{paymentAmount(totalPresupuesto)}</strong></div>;
  return (
    <div className="budget-currency-totals">
      <div className={className}><span>Total en pesos</span><strong>{paymentAmount(totalesPorMoneda.pesos)}</strong></div>
      <div className={className}><span>Total en dólares</span><strong>{foreignMoney(totalesPorMoneda.dolares)}</strong></div>
    </div>
  );
}

export function BudgetBreakdown({
  subtotalTrabajos,
  totalRepuestos,
  descuentoGlobal,
  baseImponibleTrabajos,
  iva,
  totalPresupuesto,
  totalesPorMoneda,
  descuentoControl,
  descuentoGlobalError,
  montoCobradoPresupuesto,
  saldoPendientePresupuesto,
  showTotal = true,
  showPaymentBalance = true,
}: {
  subtotalTrabajos: number;
  totalRepuestos: number;
  descuentoGlobal: number;
  baseImponibleTrabajos?: number;
  iva: number;
  totalPresupuesto: number;
  totalesPorMoneda?: FichaCurrencyTotals;
  descuentoControl?: ReactNode;
  descuentoGlobalError?: string;
  montoCobradoPresupuesto?: number;
  saldoPendientePresupuesto?: number;
  showTotal?: boolean;
  showPaymentBalance?: boolean;
}) {
  const subtotal = Math.max(0, subtotalTrabajos - descuentoGlobal) + totalRepuestos;
  return (
    <section className="budget-breakdown" aria-label="Totales del presupuesto">
      {totalesPorMoneda ? <div className="budget-breakdown-lines">
        {descuentoControl && <label className="budget-breakdown-row budget-discount"><span>Descuento global (en pesos)</span>{descuentoControl}</label>}
        {descuentoGlobalError && <p className="budget-breakdown-error" id="budget-global-discount-error" role="alert">{descuentoGlobalError}</p>}
        {(["pesos", "dolares"] as const).map((moneda) => {
          const cuenta = totalesPorMoneda.detalle[moneda];
          const format = moneda === "dolares" ? foreignMoney : paymentAmount;
          return <div className="budget-currency-account" key={moneda}>
            <h4>{moneda === "pesos" ? "En pesos" : "En dólares"}</h4>
            <div className="budget-breakdown-row"><span>Trabajos y servicios</span><strong>{format(cuenta.trabajos)}</strong></div>
            <div className="budget-breakdown-row"><span>Repuestos y accesorios</span><strong>{format(moneda === "pesos" ? totalesPorMoneda.detalle.repuestos : totalesPorMoneda.detalle.repuestosUsd)}</strong></div>
            {cuenta.descuento > 0 && <div className="budget-breakdown-row budget-discount"><span>Descuento global</span><strong>-{format(cuenta.descuento)}</strong></div>}
            {cuenta.iva > 0 && <div className="budget-breakdown-row"><span>IVA 21%</span><strong>{format(cuenta.iva)}</strong></div>}
          </div>;
        })}
      </div> : <div className="budget-breakdown-lines">
        <div className="budget-breakdown-row"><span>Trabajos y servicios</span><strong>{paymentAmount(subtotalTrabajos)}</strong></div>
        <div className="budget-breakdown-row"><span>Repuestos y accesorios</span><strong>{paymentAmount(totalRepuestos)}</strong></div>
        {descuentoControl ? <label className="budget-breakdown-row budget-discount"><span>Descuento global</span>{descuentoControl}</label> : descuentoGlobal > 0 && <div className="budget-breakdown-row budget-discount"><span>Descuento global</span><strong>-{paymentAmount(descuentoGlobal)}</strong></div>}
        {descuentoGlobalError && <p className="budget-breakdown-error" id="budget-global-discount-error" role="alert">{descuentoGlobalError}</p>}
        {baseImponibleTrabajos !== undefined && <div className="budget-breakdown-row budget-tax-base"><span>Base IVA (trabajos)</span><strong>{paymentAmount(baseImponibleTrabajos)}</strong></div>}
        <div className="budget-breakdown-row budget-subtotal"><span>Subtotal</span><strong>{paymentAmount(subtotal)}</strong></div>
        {iva > 0 && <div className="budget-breakdown-row"><span>IVA 21%</span><strong>{paymentAmount(iva)}</strong></div>}
      </div>}
      {showTotal && <BudgetTotals className="budget-total total" totalPresupuesto={totalPresupuesto} totalesPorMoneda={totalesPorMoneda} />}
      {showPaymentBalance && montoCobradoPresupuesto !== undefined && saldoPendientePresupuesto !== undefined && (
        <div className="budget-payment-balance" aria-label="Saldo combinado de ficha y repuestos">
          <div><span>Cobrado (ficha + repuestos)</span><strong>{paymentAmount(montoCobradoPresupuesto)}</strong></div>
          <div><span>Saldo pendiente (ficha + repuestos)</span><strong>{paymentAmount(saldoPendientePresupuesto)}</strong></div>
        </div>
      )}
    </section>
  );
}
