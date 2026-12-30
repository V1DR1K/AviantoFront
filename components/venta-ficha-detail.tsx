"use client";

import { useEffect, useState } from "react";
import { usePermission } from "./permissions-context";
import { VehicleImage, VehiclePhotoButton } from "./vehicle-image";
import { ArrowRightLeft, CalendarClock, Check, ClipboardCheck, UserRound } from "lucide-react";
import { tipoRequisito } from "../lib/venta-carpeta";
import { api } from "../lib/api";
import { formatDateInAr, todayInAr } from "../lib/dates";
import type { AutocompleteResponse, VentaChecklistItemState, VentaFichaResponse } from "../lib/types";
import { AutocompleteField, ConfirmModal, Dialog, EmptyState, SelectField, StatusBadge, type Notify } from "./ui";
import { AviantoPage, AviantoPageHeader, AviantoRecordHero } from "./avianto-layout";

const errorMessage = (reason: unknown) => reason instanceof Error ? reason.message : "No fue posible actualizar la ficha de venta.";
const checklistStates: VentaChecklistItemState[] = ["Pendiente", "Realizado", "No aplica"];

const appointmentDate = (value?: string | null) => value ? formatDateInAr(value) : "Sin fecha";
const appointmentTime = (value?: string | null) => value ? value.slice(0, 5) : "Sin horario";
const loadClientOptions = (query: string, signal: AbortSignal) => api<AutocompleteResponse[]>("/clientes/autocomplete", { signal }, { q: query });

export function VentaFichaDetail({
  fichaKey,
  onBack,
  backLabel = "Volver a ventas",
  onOpenMoto,
  notify,
}: {
  fichaKey: string;
  onBack: () => void;
  backLabel?: string;
  onOpenMoto: (id: string) => void;
  notify: Notify;
}) {
  const can = usePermission();
  const [ficha, setFicha] = useState<VentaFichaResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [buyerQuery, setBuyerQuery] = useState("");
  const [selectedBuyer, setSelectedBuyer] = useState<AutocompleteResponse | null>(null);
  const [appointmentOpen, setAppointmentOpen] = useState(false);
  const [appointmentDateValue, setAppointmentDateValue] = useState(todayInAr());
  const [appointmentTimeValue, setAppointmentTimeValue] = useState("");
  const [appointmentPlace, setAppointmentPlace] = useState("");
  const [confirmation, setConfirmation] = useState<{
    title: string;
    body: string;
    confirmLabel: string;
    action: () => Promise<void>;
  } | null>(null);

  const load = async () => {
    try {
      const next = await api<VentaFichaResponse>(`/ventas/${fichaKey}`);
      setFicha(next);
      setError(null);
    } catch (reason) {
      setError(errorMessage(reason));
      notify(errorMessage(reason), "error");
    }
  };

  useEffect(() => {
    let active = true;
    void api<VentaFichaResponse>(`/ventas/${fichaKey}/checklist/sincronizar`, { method: "POST" })
      .then((next) => {
        if (active) {
          setFicha(next);
          setError(null);
        }
      })
      .catch((reason) => {
        if (active) {
          setError(errorMessage(reason));
          notify(errorMessage(reason), "error");
        }
      });
    return () => { active = false; };
  }, [fichaKey, notify]);

  const updateFicha = async (key: string, path: string, init: RequestInit, message: string) => {
    if (pending) return;
    setPending(key);
    try {
      const next = await api<VentaFichaResponse>(path, init);
      setFicha(next);
      setError(null);
      notify(message);
    } catch (reason) {
      setError(errorMessage(reason));
      notify(errorMessage(reason), "error");
      throw reason;
    } finally {
      setPending(null);
    }
  };

  if (!ficha) {
    return <AviantoPage className="sale-detail-state-page"><AviantoPageHeader title="Ficha de venta" description="Seguimiento de comprador, requisitos y transferencia." actions={<button className="button secondary" onClick={onBack}>{backLabel}</button>} />{error ? <EmptyState title="No se pudo cargar la ficha de venta" body="Revisá la notificación y volvé a intentar." action={<button className="button secondary" onClick={() => void load()}>Reintentar</button>} /> : <div className="table-loading" role="status">Cargando ficha de venta...</div>}</AviantoPage>;
  }

  const sold = ficha.estado === "Vendida";
  const cancelled = ficha.estado === "Cancelada";
  const inTransfer = ficha.estado === "Transferencia en proceso";
  const requiredItems = ficha.items.filter((item) => item.obligatorio);
  const completedRequired = requiredItems.filter((item) => item.estado === "Realizado").length;
  const checklistReady = ficha.obligatoriosCompletos;
  const transfer = ficha.transferencia?.canceladaAt ? null : ficha.transferencia;
  const cancelledTransfer = ficha.transferencia?.canceladaAt ? ficha.transferencia : null;
  const appointmentReady = Boolean(transfer?.citaFecha && transfer.citaHora && transfer.citaLugar);
  const attendanceReady = Boolean(transfer?.asistenciaAt);
  const canStartTransfer = can("ventas.transferir") && !sold && !cancelled && !transfer && Boolean(ficha.compradorId) && checklistReady;
  const steps = ["Carpeta", "Comprador", "Iniciar transferencia", "Turno / proceso"] as const;
  const currentStep = cancelled ? -1 : sold ? steps.length : transfer ? 3 : ficha.compradorId ? 2 : checklistReady ? 1 : 0;
  const confirmAttendance = () => {
    if (transfer?.citaFecha && transfer.citaHora && new Date(`${transfer.citaFecha}T${transfer.citaHora}`).getTime() > Date.now()) {
      notify("La asistencia se habilita cuando termine la cita programada.", "warning");
      return;
    }
    setConfirmation({ title: "Confirmar asistencia", body: "Confirmá la asistencia una vez finalizada la cita. No se puede registrar para una cita futura.", confirmLabel: "Confirmar asistencia", action: () => updateFicha("attendance", `/ventas/${ficha.id}/transferencia/asistencia`, { method: "POST" }, "Asistencia confirmada.") });
  };

  const saveBuyer = async () => {
    if (!selectedBuyer) {
      notify("Buscá y seleccioná un comprador prospectivo.", "warning");
      return;
    }
    await updateFicha("buyer", `/ventas/${ficha.id}/comprador`, { method: "PUT", body: JSON.stringify({ compradorId: selectedBuyer.id }) }, "Comprador prospectivo actualizado.");
    setBuyerQuery(selectedBuyer.label);
  };

  const openAppointment = () => {
    setAppointmentDateValue(transfer?.citaFecha ?? todayInAr());
    setAppointmentTimeValue(transfer?.citaHora?.slice(0, 5) ?? "");
    setAppointmentPlace(transfer?.citaLugar ?? "");
    setAppointmentOpen(true);
  };

  const saveAppointment = async () => {
    if (!appointmentDateValue || !appointmentTimeValue || !appointmentPlace.trim()) {
      notify("Completá fecha, horario y lugar de la cita.", "warning");
      return;
    }
    await updateFicha("appointment", `/ventas/${ficha.id}/transferencia/cita`, {
      method: "PUT",
      body: JSON.stringify({ fecha: appointmentDateValue, hora: appointmentTimeValue, lugar: appointmentPlace.trim() }),
    }, transfer?.citaFecha ? "Cita de transferencia reprogramada." : "Cita de transferencia programada.");
    setAppointmentOpen(false);
  };

  return (
    <AviantoPage className="venta-ficha-page">
      <AviantoRecordHero eyebrow={ficha.numero} title={ficha.patente} subtitle={`${ficha.moto} · Vendedor actual: ${ficha.vendedor}`} status={<StatusBadge status={ficha.estado} />} actions={<button className="button secondary compact" onClick={() => onOpenMoto(ficha.motoId)}>Ver perfil de moto</button>} onBack={onBack} backLabel={backLabel} />

      <ol className="flow-steps sale-flow" aria-label="Etapas de la carpeta de transferencia">
        {steps.map((step, index) => <li key={step} className={`flow-step${index < currentStep ? " done" : ""}${index === currentStep ? " current" : ""}`}><span>{index < currentStep ? "✓" : index + 1}</span><strong>{step}</strong></li>)}
      </ol>

      <section className="panel sale-photo-panel" aria-label="Foto de la moto">
        <VehicleImage motoId={ficha.motoId} version={ficha.imagenActualizadaAt} tamano="completa" eager className="sale-photo" alt={`Foto de la moto ${ficha.patente}`} />
        {can("motos.editar") && <VehiclePhotoButton motoId={ficha.motoId} hasPhoto={Boolean(ficha.imagenActualizadaAt)} className="button secondary" onSaved={() => { notify("Foto de la moto guardada."); void load(); }} onError={(message) => notify(message, "error")} />}
      </section>
      <section className="sale-gates" aria-label="Estado de las etapas de la carpeta">
        <div className={checklistReady ? "is-ready" : ""}><ClipboardCheck size={17} aria-hidden="true" /><span>Carpeta</span><strong>{checklistReady ? "Completa" : "Incompleta"}</strong></div>
        <div className={ficha.compradorId ? "is-ready" : ""}><UserRound size={17} aria-hidden="true" /><span>Comprador</span><strong>{ficha.comprador ? "Seleccionado" : "Pendiente"}</strong></div>
        <div className={transfer ? "is-ready" : ""}><ArrowRightLeft size={17} aria-hidden="true" /><span>Iniciar transferencia</span><strong>{transfer ? "Iniciada" : "Pendiente"}</strong></div>
        <div className={sold ? "is-ready" : ""}><CalendarClock size={17} aria-hidden="true" /><span>Turno / proceso</span><strong>{sold ? "Finalizado" : transfer ? "En proceso" : "Pendiente"}</strong></div>
      </section>

      <div className="venta-steps">
           {cancelled && <p className="form-notice sale-final-audit multiline">Ficha cancelada{ficha.canceladaAt ? ` el ${appointmentDate(ficha.canceladaAt)}` : ""}{ficha.canceladaPor ? ` por ${ficha.canceladaPor}` : ""}. Motivo: {ficha.canceladaMotivo || "Sin detalle"}.</p>}
           <section className="panel sale-checklist-panel">
            <div className="panel-head">
              <div><h2>Carpeta de transferencia</h2><p>Documentación, papeles y requisitos obligatorios para avanzar con la transferencia.</p></div>
              <span className="sale-progress" aria-live="polite">{requiredItems.length ? `${completedRequired} de ${requiredItems.length} obligatorios` : "Sin ítems obligatorios"}</span>
            </div>
            {ficha.items.length ? <div className="sale-checklist" role="list" aria-label="Requisitos de la carpeta de transferencia">
              {ficha.items.map((item) => {
                 const editable = !sold && !cancelled && !inTransfer;
                const complete = item.estado === "Realizado";
                return <div className={`sale-checklist-item${complete ? " is-complete" : ""}`} key={item.id} role="listitem">
                  <label className="sale-check-toggle">
                    <input type="checkbox" checked={complete} disabled={!editable || Boolean(pending)} aria-label={`Marcar ${item.etiqueta} como realizado`} onChange={(event) => void updateFicha(`item-${item.id}`, `/ventas/${ficha.id}/items/${item.id}`, { method: "PATCH", body: JSON.stringify({ estado: event.target.checked ? "Realizado" : "Pendiente" }) }, "Carpeta de transferencia actualizada.")} />
                    <span aria-hidden="true"><Check size={14} strokeWidth={3} /></span>
                  </label>
                  <div className="sale-check-copy"><strong>{item.etiqueta}</strong><small>{tipoRequisito(item)}{item.realizadoPor ? ` · Realizado por ${item.realizadoPor}` : ""}</small></div>
                  <SelectField value={item.estado} onChange={(estado) => void updateFicha(`item-${item.id}`, `/ventas/${ficha.id}/items/${item.id}`, { method: "PATCH", body: JSON.stringify({ estado }) }, "Carpeta de transferencia actualizada.")} options={(item.obligatorio ? checklistStates.filter((estado) => estado !== "No aplica") : checklistStates).map((estado) => ({ value: estado, label: estado }))} ariaLabel={`Estado de ${item.etiqueta}`} disabled={!editable || Boolean(pending)} />
                </div>;
              })}
            </div> : <div className="sale-empty-checklist"><EmptyState title="Carpeta sin requisitos" body="No hay requisitos activos configurados. Administración puede agregarlos desde la sección Carpeta de transferencia." /></div>}
          </section>

          <section className="panel sale-buyer-panel">
            <div className="panel-head"><div><h2>Comprador</h2><p>Quién recibe la moto. El vendedor sigue siendo titular hasta completar la venta.</p></div></div>
            <div className="sale-buyer-body">
          <section className="sale-owner-summary"><span>Vendedor actual</span><strong>{ficha.vendedor}</strong></section>
          <section className="sale-buyer-summary">
             <span>{sold ? "Comprador final" : cancelled ? "Comprador registrado" : "Comprador prospectivo"}</span>
            <strong>{ficha.comprador ?? "Sin seleccionar"}</strong>
             {!sold && !cancelled && can("ventas.comprador") && !transfer && <div className="sale-buyer-picker"><AutocompleteField value={buyerQuery} onChange={(value) => { setBuyerQuery(value); setSelectedBuyer(null); }} onSelect={(buyer) => { setSelectedBuyer(buyer); setBuyerQuery(buyer.label); }} onClear={() => setSelectedBuyer(null)} selected={selectedBuyer} loadOptions={loadClientOptions} minChars={2} placeholder="Buscar cliente" ariaLabel="Buscar comprador prospectivo" /><button className="button secondary" disabled={!selectedBuyer || Boolean(pending)} onClick={() => void saveBuyer()}>Guardar comprador</button></div>}
          </section>
            </div>
          </section>

          <section className="panel sale-transfer-panel">
            <div className="panel-head"><div><h2>Transferencia</h2><p>Una única transferencia pertenece a esta ficha de venta.</p></div>{transfer && <StatusBadge status={transfer.finalizadaAt ? "Finalizada" : "En proceso"} />}</div>
             {!transfer ? <div className="sale-transfer-waiting"><ArrowRightLeft size={22} aria-hidden="true" /><div><strong>{cancelledTransfer ? "Transferencia cancelada" : "Transferencia aún no iniciada"}</strong><p>{cancelledTransfer ? `Cancelada ${appointmentDate(cancelledTransfer.canceladaAt)}${cancelledTransfer.canceladaPor ? ` por ${cancelledTransfer.canceladaPor}` : ""}. Seleccioná un comprador para iniciar una nueva gestión.` : "Se habilita cuando haya comprador prospectivo y los ítems obligatorios estén realizados."}</p></div>{can("ventas.transferir") && !cancelled && <button className="button primary" disabled={!canStartTransfer || Boolean(pending)} onClick={() => setConfirmation({ title: cancelledTransfer ? "Reiniciar transferencia" : "Iniciar transferencia", body: `La ficha ${ficha.numero} pasará a Transferencia en proceso. El vendedor seguirá siendo titular hasta completar la venta.`, confirmLabel: cancelledTransfer ? "Reiniciar transferencia" : "Iniciar transferencia", action: () => updateFicha("transfer", `/ventas/${ficha.id}/transferencia`, { method: "POST" }, cancelledTransfer ? "Transferencia reiniciada." : "Transferencia iniciada.") })}>{cancelledTransfer ? "Reiniciar transferencia" : "Iniciar transferencia"}</button>}</div> : <div className="sale-transfer-record">
              <div className="sale-transfer-facts"><div><span>Vendedor hasta finalizar</span><strong>{ficha.vendedor}</strong></div><div><span>{sold ? "Comprador final" : "Comprador prospectivo"}</span><strong>{ficha.comprador ?? "—"}</strong></div></div>
               <div className="sale-appointment"><div><span>Cita de transferencia</span><strong>{appointmentDate(transfer.citaFecha)} · {appointmentTime(transfer.citaHora)}</strong><small>{transfer.citaLugar || "Lugar pendiente"}</small></div>{can("ventas.transferir") && !sold && !cancelled && !transfer.asistenciaAt && <button className="button secondary" disabled={Boolean(pending)} onClick={openAppointment}>{transfer.citaFecha ? "Reprogramar cita" : "Programar cita"}</button>}</div>
               <div className="sale-attendance"><div><span>Asistencia</span><strong>{transfer.asistenciaAt ? `Confirmada${transfer.asistenciaPor ? ` por ${transfer.asistenciaPor}` : ""}` : "Pendiente de confirmar"}</strong></div>{can("ventas.transferir") && !sold && !cancelled && !transfer.asistenciaAt && <button className="button secondary" disabled={!appointmentReady || Boolean(pending)} onClick={confirmAttendance}>Confirmar asistencia</button>}{can("ventas.transferir") && !sold && !cancelled && <button className="button danger" disabled={Boolean(pending)} onClick={() => setConfirmation({ title: "Cancelar transferencia", body: "La moto volverá a En venta. El comprador prospectivo y la cita quedarán liberados; la cancelación seguirá registrada en auditoría.", confirmLabel: "Cancelar transferencia", action: () => updateFicha("cancel-transfer", `/ventas/${ficha.id}/transferencia/cancelar`, { method: "POST" }, "Transferencia cancelada.") })}>Cancelar transferencia</button>}</div>
              {sold && <p className="sale-final-audit">Venta finalizada {ficha.finalizadaAt ? `el ${appointmentDate(ficha.finalizadaAt)}` : ""}{ficha.finalizadaPor ? ` por ${ficha.finalizadaPor}` : ""}.</p>}
            </div>}
          </section>

          <section className="panel sale-close-panel">
            <div className="panel-head"><div><h2>Cierre de la venta</h2><p>Se habilita cuando los cuatro puntos estén cumplidos.</p></div></div>
            <div className="sale-finalization"><ul><li className={ficha.compradorId ? "complete" : ""}>Comprador seleccionado</li><li className={checklistReady ? "complete" : ""}>Carpeta completa</li><li className={appointmentReady ? "complete" : ""}>Turno con fecha, horario y lugar</li><li className={attendanceReady ? "complete" : ""}>Asistencia confirmada</li></ul>{can("ventas.completar") && !sold && !cancelled && <button className="button primary large" disabled={!inTransfer || !ficha.compradorId || !checklistReady || !appointmentReady || !attendanceReady || Boolean(pending)} onClick={() => setConfirmation({ title: "Completar venta", body: `La moto ${ficha.patente} pasará a Vendida y ${ficha.comprador ?? "el comprador"} será su nuevo titular. Esta acción queda auditada.`, confirmLabel: "Completar venta", action: () => updateFicha("complete", `/ventas/${ficha.id}/completar`, { method: "POST" }, "Venta completada.") })}>Completar venta</button>}</div>
          </section>
      </div>

      <Dialog open={appointmentOpen} title={transfer?.citaFecha ? "Reprogramar cita de transferencia" : "Programar cita de transferencia"} onClose={() => setAppointmentOpen(false)} dirty={Boolean(appointmentTimeValue || appointmentPlace)}>
        <form className="record-form" onSubmit={(event) => { event.preventDefault(); void saveAppointment(); }}>
          <label>Fecha<input type="date" value={appointmentDateValue} onChange={(event) => setAppointmentDateValue(event.target.value)} required /></label>
          <label>Horario<input type="time" value={appointmentTimeValue} onChange={(event) => setAppointmentTimeValue(event.target.value)} required /></label>
          <label>Lugar<input value={appointmentPlace} maxLength={300} onChange={(event) => setAppointmentPlace(event.target.value)} placeholder="Ej.: Registro Seccional 1" required /></label>
          <div className="modal-actions"><button type="button" className="button secondary" onClick={() => setAppointmentOpen(false)} disabled={Boolean(pending)}>Cancelar</button><button className="button primary" disabled={Boolean(pending) || !can("ventas.transferir")}>{pending === "appointment" ? "Guardando..." : "Guardar cita"}</button></div>
        </form>
      </Dialog>
       <ConfirmModal open={confirmation !== null} title={confirmation?.title ?? ""} body={confirmation?.body ?? ""} confirmLabel={confirmation?.confirmLabel ?? "Confirmar"} variant={confirmation?.title === "Cancelar transferencia" ? "danger" : "success"} onClose={() => setConfirmation(null)} onConfirm={() => { const request = confirmation; if (!request) return; return request.action().then(() => setConfirmation(null)); }} />
    </AviantoPage>
  );
}
