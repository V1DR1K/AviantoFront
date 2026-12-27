"use client";

import type { ReactNode } from "react";
import type { FichaCurrencyTotals } from "../lib/ficha-budget";
import { foreignMoney, paymentAmount } from "../lib/format";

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
      <p className="budget-currency-converted">Todo convertido a pesos: <strong>{paymentAmount(totalPresupuesto)}</strong></p>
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
      <div className="budget-breakdown-lines">
        <div className="budget-breakdown-row"><span>Trabajos y servicios</span><strong>{paymentAmount(subtotalTrabajos)}</strong></div>
        <div className="budget-breakdown-row"><span>Repuestos y accesorios</span><strong>{paymentAmount(totalRepuestos)}</strong></div>
        {descuentoControl ? <label className="budget-breakdown-row budget-discount"><span>Descuento global</span>{descuentoControl}</label> : descuentoGlobal > 0 && <div className="budget-breakdown-row budget-discount"><span>Descuento global</span><strong>-{paymentAmount(descuentoGlobal)}</strong></div>}
        {descuentoGlobalError && <p className="budget-breakdown-error" id="budget-global-discount-error" role="alert">{descuentoGlobalError}</p>}
        {baseImponibleTrabajos !== undefined && <div className="budget-breakdown-row budget-tax-base"><span>Base IVA (trabajos)</span><strong>{paymentAmount(baseImponibleTrabajos)}</strong></div>}
        <div className="budget-breakdown-row budget-subtotal"><span>Subtotal</span><strong>{paymentAmount(subtotal)}</strong></div>
        {iva > 0 && <div className="budget-breakdown-row"><span>IVA 21%</span><strong>{paymentAmount(iva)}</strong></div>}
      </div>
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
