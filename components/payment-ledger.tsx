"use client";

import { useEffect, useState } from "react";
import { usePermission } from "./permissions-context";
import { CircleDollarSign, Plus, X } from "lucide-react";
import { api } from "../lib/api";
import { foreignMoney, parsePrice, paymentAmount, priceInput } from "../lib/format";
import { formatDateInAr, formatDateShortInAr, formatDateTimeInAr, todayInAr } from "../lib/dates";
import type { PagoResponse, PaymentMethod } from "../lib/types";
import { ActionNoticeDialog, ConfirmModal, Dialog, SelectField, StatusBadge, type ActionNotice, type Notify } from "./ui";
import { AviantoPanel, AviantoPanelHeader } from "./avianto-layout";
import { nuevoId } from "../lib/id";

const paymentMethods: PaymentMethod[] = ["Efectivo", "Transferencia", "Débito", "Crédito", "Mercado Pago", "Otro"];
type Currency = "ARS" | "USD";
const amountIn = (value: number, currency?: Currency) => currency === "USD" ? foreignMoney(value) : paymentAmount(value);
const errorMessage = (reason: unknown) => reason instanceof Error ? reason.message : "No fue posible actualizar los pagos.";

export function PaymentLedger({
  resource,
  documentId,
  documentState,
  estadoPago,
  total,
  montoCobrado,
  saldoPendiente,
  totalUsd = 0,
  montoCobradoUsd = 0,
  saldoPendienteUsd = 0,
  onDocumentChange,
  notify,
  presentation = "default",
}: {
  resource: "fichas" | "repuestos";
  documentId: string;
  documentState: string;
  estadoPago: string;
  total: number;
  montoCobrado: number;
  saldoPendiente: number;
  totalUsd?: number;
  montoCobradoUsd?: number;
  saldoPendienteUsd?: number;
  onDocumentChange: () => Promise<void>;
  notify: Notify;
  presentation?: "default" | "ficha";
}) {
  const can = usePermission();
  const [payments, setPayments] = useState<PagoResponse[] | null>(null);
  const [historyError, setHistoryError] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [paymentDate, setPaymentDate] = useState(todayInAr());
  const [paymentMethod, setPaymentMethod] = useState<"" | PaymentMethod>("");
  const [idempotencyKey, setIdempotencyKey] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [paymentToAnnul, setPaymentToAnnul] = useState<PagoResponse | null>(null);
  const [annulPickerOpen, setAnnulPickerOpen] = useState(false);
  const [actionNotice, setActionNotice] = useState<ActionNotice | null>(null);
  const endpoint = `/${resource}/${documentId}/pagos`;
  const cancelled = documentState === "Cancelada" || documentState === "Cancelado";
  const dual = totalUsd > 0 || montoCobradoUsd > 0;
  const settled = !cancelled && saldoPendiente <= 0 && saldoPendienteUsd <= 0;
  const [chosenCurrency, setChosenCurrency] = useState<Currency | null>(null);
  const pendingCurrencies: Currency[] = [...(saldoPendiente > 0 ? ["ARS" as const] : []), ...(saldoPendienteUsd > 0 ? ["USD" as const] : [])];
  const currency: Currency = chosenCurrency && pendingCurrencies.includes(chosenCurrency) ? chosenCurrency : pendingCurrencies[0] ?? "ARS";
  const canRegister = !cancelled && !settled;
  const registerLabel = cancelled ? "Documento cancelado" : settled ? "Saldo cubierto" : "Registrar pago";
  const activePayments = (payments ?? []).filter((payment) => !payment.anulado);
  const openRegister = () => {
    if (presentation === "ficha" && !canRegister) {
      setActionNotice({
        title: "Registrar pago",
        reason: cancelled ? "La ficha está cancelada y no admite nuevos pagos." : "El saldo de la ficha ya está cubierto.",
        nextStep: cancelled ? "Consultá el historial de pagos. Para corregir un movimiento, usá la acción de anulación si tu perfil tiene permiso." : "No hace falta registrar otro pago. Si necesitás corregir un movimiento, revisá el historial y anulalo si corresponde.",
      });
      return;
    }
    setIdempotencyKey(nuevoId());
    setFormOpen(true);
  };
  const openAnnulPicker = () => {
    if (presentation === "ficha" && !activePayments.length) {
      setActionNotice({ title: "Anular pago", reason: "No hay pagos vigentes para anular en esta ficha.", nextStep: "Cuando exista un pago vigente, vas a poder seleccionarlo desde el historial." });
      return;
    }
    setAnnulPickerOpen(true);
  };
  const registerAction = (can("pagos.registrar") ? (presentation === "ficha" ? <button type="button" className={`ficha-icon-button is-primary payment-register${!canRegister ? " action-unavailable" : ""}`} aria-label={registerLabel} title={registerLabel} onClick={openRegister}><Plus size={20} aria-hidden="true" /></button> : <button type="button" className="button primary payment-register" disabled={!canRegister} onClick={openRegister}><CircleDollarSign size={18} />{registerLabel}</button>) : null);
  const annulAction = (can("pagos.anular") ? (presentation === "ficha" ? <button type="button" className={`ficha-icon-button is-danger payment-annul-open${!activePayments.length ? " action-unavailable" : ""}`} aria-label="Anular pago" title="Anular pago" onClick={openAnnulPicker}><X size={18} aria-hidden="true" /></button> : <button type="button" className="button secondary payment-annul-open" disabled={!activePayments.length} onClick={openAnnulPicker}><X size={18} aria-hidden="true" />Anular pago</button>) : null);

  const loadPayments = async () => {
    try {
      setPayments(await api<PagoResponse[]>(endpoint));
      setHistoryError(false);
    } catch (reason) {
      setHistoryError(true);
      notify(errorMessage(reason), "error");
    }
  };

  useEffect(() => {
    let active = true;
    void api<PagoResponse[]>(endpoint)
      .then((next) => { if (active) { setPayments(next); setHistoryError(false); } })
      .catch((reason) => { if (active) { setHistoryError(true); notify(errorMessage(reason), "error"); } });
    return () => { active = false; };
  }, [endpoint, notify]);

  const resetForm = () => {
    setFormOpen(false);
    setAmount("");
    setPaymentDate(todayInAr());
    setPaymentMethod("");
    setChosenCurrency(null);
    setIdempotencyKey(null);
  };
  const closeForm = () => {
    if (!saving) resetForm();
  };
  const registerPayment = async () => {
    if (cancelled) {
      notify("El documento está cancelado y no admite nuevos pagos.", "error");
      resetForm();
      return;
    }
    const monto = parsePrice(amount);
    if (monto <= 0) {
      notify("Ingresá un monto mayor a cero.", "error");
      return;
    }
    setSaving(true);
    try {
      await api<PagoResponse>(endpoint, {
        method: "POST",
        body: JSON.stringify({ monto, moneda: currency, fecha: paymentDate || undefined, medioPago: paymentMethod || undefined, idempotencyKey: idempotencyKey ?? nuevoId() }),
      });
      await Promise.all([loadPayments(), onDocumentChange()]);
      resetForm();
      notify(`Pago de ${amountIn(monto, currency)} registrado.`);
    } catch (reason) {
      notify(errorMessage(reason), "error");
    } finally {
      setSaving(false);
    }
  };
  const annulPayment = async () => {
    if (!paymentToAnnul) return;
    try {
      await api(`${endpoint}/${paymentToAnnul.id}/anular`, { method: "POST" });
      await Promise.all([loadPayments(), onDocumentChange()]);
      notify("Pago anulado.");
      setPaymentToAnnul(null);
    } catch (reason) {
      notify(errorMessage(reason), "error");
      throw reason;
    }
  };

  const headingId = `${resource}-${documentId}-payments`;
  const header = <AviantoPanelHeader headingId={headingId} title={presentation === "ficha" ? "Pagos" : <>Pagos<StatusBadge status={estadoPago} /></>} actions={presentation === "ficha" ? <span className="payment-state-note">Estado: <StatusBadge status={estadoPago} /></span> : registerAction} />;
  const body = (
      <div className="avianto-panel-body">
      {(dual ? [
        { code: "ARS" as const, title: "Saldo en pesos", total, paid: montoCobrado, pending: saldoPendiente },
        { code: "USD" as const, title: "Saldo en dólares", total: totalUsd, paid: montoCobradoUsd, pending: saldoPendienteUsd },
      ].filter((account) => account.total > 0 || account.paid > 0) : [{ code: "ARS" as const, title: "", total, paid: montoCobrado, pending: saldoPendiente }]).map((account) => <div key={account.code} className="payment-account">
        {account.title && <h3>{account.title}</h3>}
        <div className={`payment-balance${account.pending <= 0 ? " is-settled" : ""}`} aria-label={account.title || "Balance de pagos del documento"}>
          <div><span>{presentation === "ficha" ? "Presupuesto total" : "Total"}</span><strong>{amountIn(account.total, account.code)}</strong></div>
          <div><span>{presentation === "ficha" ? "Pagado" : "Cobrado"}</span><strong>{amountIn(account.paid, account.code)}</strong></div>
          <div><span>{presentation === "ficha" ? "Pendiente" : "Saldo pendiente"}</span><strong>{amountIn(account.pending, account.code)}</strong></div>
        </div>
      </div>)}
      {cancelled ? <p className="payment-notice">Documento cancelado: no admite nuevos pagos.</p> : settled && <p className="payment-notice payment-settled">Saldo cubierto: no admite nuevos pagos.</p>}
      <div className="payment-history-head"><h3>Historial de pagos</h3><span>{payments ? `${payments.length} registro${payments.length === 1 ? "" : "s"}` : "Cargando..."}</span></div>
      {historyError ? <div className="payment-history-error" role="alert"><span>No se pudo cargar el historial.</span><button type="button" className="button secondary" onClick={() => void loadPayments()}>Reintentar</button></div> : payments === null ? <p className="payment-history-loading" role="status">Cargando pagos...</p> : payments.length ? (
        <ol className="payment-history">
          {payments.map((payment) => (
            <li key={payment.id} className={payment.anulado ? "is-annulled" : ""}>
              <div className="payment-history-copy">
                <strong>{amountIn(payment.monto, payment.moneda)}</strong>
                <span>{presentation === "ficha" ? `${formatDateShortInAr(payment.fecha)} · ${payment.medioPago ?? "Sin medio"}` : `${formatDateInAr(payment.fecha)} · ${payment.medioPago ?? "Medio no informado"}`}</span>
                {payment.anulado && <small>Anulado{payment.anuladoAt ? ` el ${formatDateTimeInAr(payment.anuladoAt)}` : ""}</small>}
              </div>
              {payment.anulado ? <span className="payment-annulled">Anulado</span> : presentation !== "ficha" && (can("pagos.anular") ? <button type="button" className="button danger-outline payment-annul" onClick={() => setPaymentToAnnul(payment)}>Anular</button> : null)}
            </li>
          ))}
        </ol>
      ) : <p className="payment-history-empty">Todavía no hay pagos registrados.</p>}
      {presentation === "ficha" && <div className="ficha-payment-actions">{registerAction}{annulAction}</div>}
      <Dialog open={annulPickerOpen} title="Anular pago" onClose={() => setAnnulPickerOpen(false)}>
        <div className="payment-annul-picker">
          <p>Elegí el pago que querés anular. Seguirá visible en el historial y se recalculará el saldo.</p>
          <ul>
            {activePayments.map((payment) => <li key={payment.id}>
              <span>{formatDateShortInAr(payment.fecha)} · {payment.medioPago ?? "Sin medio"}<strong>{amountIn(payment.monto, payment.moneda)}</strong></span>
              {can("pagos.anular") && <button type="button" className="button danger-outline" onClick={() => { setAnnulPickerOpen(false); setPaymentToAnnul(payment); }}>Anular</button>}
            </li>)}
          </ul>
          <div className="modal-actions"><button type="button" className="button secondary" onClick={() => setAnnulPickerOpen(false)}>Cancelar</button></div>
        </div>
      </Dialog>
      <Dialog open={formOpen && !cancelled} title="Registrar pago" onClose={closeForm} dirty={Boolean(amount || paymentDate !== todayInAr() || paymentMethod)}>
        <form className="record-form payment-form" onSubmit={(event) => { event.preventDefault(); void registerPayment(); }}>
          <p>El importe se agregará al historial de este documento.</p>
          <div className="payment-form-grid">
            {pendingCurrencies.length > 1 && <SelectField label="Moneda del pago" value={currency} onChange={(value) => setChosenCurrency(value as Currency)} options={[{ value: "ARS", label: "Pesos" }, { value: "USD", label: "Dólares" }]} />}
            <label>{dual ? (currency === "USD" ? "Monto en dólares" : "Monto en pesos") : "Monto"}<input inputMode="decimal" value={priceInput(amount)} onChange={(event) => setAmount(event.target.value)} placeholder="0,00" autoComplete="off" required /></label>
            <label>Fecha<input type="date" value={paymentDate} onChange={(event) => setPaymentDate(event.target.value)} /></label>
            <SelectField label="Medio de pago (opcional)" value={paymentMethod} onChange={(value) => setPaymentMethod(value as "" | PaymentMethod)} placeholder="No especificado" options={paymentMethods.map((method) => ({ value: method, label: method }))} />
          </div>
          <div className="modal-actions"><button type="button" className="button secondary" disabled={saving} onClick={closeForm}>Cancelar</button>{can("pagos.registrar") && <button className="button primary" disabled={saving}>{saving ? "Registrando..." : "Registrar pago"}</button>}</div>
        </form>
      </Dialog>
      <ConfirmModal open={paymentToAnnul !== null} title="Anular pago" body={`Vas a anular el pago de ${amountIn(paymentToAnnul?.monto ?? 0, paymentToAnnul?.moneda)}. El movimiento permanecerá visible en el historial y se recalculará el saldo.`} confirmLabel="Anular pago" onClose={() => setPaymentToAnnul(null)} onConfirm={annulPayment} />
      {presentation === "ficha" && <ActionNoticeDialog notice={actionNotice} onClose={() => setActionNotice(null)} />}
      </div>
  );
  // En Ficha el encabezado "04 PAGOS" va fuera del marco, igual que Presupuesto: solo el cuerpo tiene borde.
  return presentation === "ficha"
    ? <section className="ficha-design-section payment-ledger ficha-payment-ledger" aria-labelledby={headingId}>{header}<AviantoPanel className="ficha-design-card ficha-payment-card">{body}</AviantoPanel></section>
    : <AviantoPanel variant="section" className="payment-ledger" aria-labelledby={headingId}>{header}{body}</AviantoPanel>;
}
