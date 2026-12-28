"use client";

import { useEffect, useId, useRef } from "react";
import { AlertTriangle, X } from "lucide-react";
import type { ActionNotice } from "./ui";

export type IntakeRemovalTarget = {
  id: string;
  patente: string;
  vehiculo: string;
  cliente?: string | null;
  estado: string;
};

export function WorkshopIntakeRemovalDialog({
  moto,
  saving,
  onClose,
  onConfirm,
}: {
  moto: IntakeRemovalTarget | null;
  saving: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (moto && !dialog.open) dialog.showModal();
    if (!moto && dialog.open) dialog.close();
  }, [moto]);

  if (!moto) return null;

  return (
    <dialog
      ref={dialogRef}
      className="workshop-intake-removal-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => { if (saving) event.preventDefault(); }}
      onClose={onClose}
    >
      <header className="workshop-intake-removal-header">
        <span className="workshop-intake-removal-icon" aria-hidden="true">
          <AlertTriangle size={20} />
        </span>
        <div>
          <h2 id={titleId}>¿Sacar la moto del Taller?</h2>
          <p>Revisá la moto antes de confirmar</p>
        </div>
        <button
          type="button"
          className="workshop-intake-removal-close"
          onClick={() => dialogRef.current?.close("cancel")}
          disabled={saving}
          aria-label="Cerrar"
        >
          <X size={19} aria-hidden="true" />
        </button>
      </header>
      <div className="workshop-intake-removal-content">
        <dl className="workshop-intake-removal-vehicle">
          <div>
            <dt>Patente</dt>
            <dd>{moto.patente}</dd>
          </div>
          <div>
            <dt>Moto</dt>
            <dd>{moto.vehiculo}</dd>
          </div>
          {moto.cliente && (
            <div>
              <dt>Cliente</dt>
              <dd>{moto.cliente}</dd>
            </div>
          )}
        </dl>
        <p className="workshop-intake-removal-message">
          {moto.estado !== "Ingresada Taller" && <>La ficha abierta quedará <strong>Cancelada</strong>. </>}
          La moto volverá a <strong>Disponible</strong>. Su perfil y su historial se conservan. No se puede sacar si tiene pagos o pedidos de repuestos en curso.
        </p>
      </div>
      <div className="workshop-intake-removal-actions">
        <button type="button" className="button secondary" autoFocus disabled={saving} onClick={() => dialogRef.current?.close("cancel")}>
          Cancelar
        </button>
        <button type="button" className="button danger" disabled={saving} onClick={onConfirm}>
          {saving ? "Sacando..." : "Sacar del Taller"}
        </button>
      </div>
    </dialog>
  );
}

const COMPORTAMIENTO = "Se puede sacar una moto ingresada al Taller mientras no esté terminada: si tiene ficha abierta queda Cancelada y la moto vuelve a Disponible.";

/** Devuelve el cartel a mostrar cuando la moto no se puede sacar del Taller, o null si se puede. */
export function motivoNoSacar(
  moto: { estado: string; seccion?: string | null; ingresada?: boolean },
  can: (permiso: string) => boolean,
): ActionNotice | null {
  const aviso = (reason: string, nextStep: string): ActionNotice => ({ title: "Sacar del Taller", reason, nextStep });
  if (!can("motos.circuito")) return aviso("Tu usuario no tiene permiso para sacar motos del Taller.", "Pedile a Administración que lo haga o que te habilite el permiso.");
  if (moto.ingresada === false || (moto.seccion !== undefined && moto.seccion !== "Taller")) return aviso("La moto no está ingresada en el Taller.", COMPORTAMIENTO);
  if (moto.estado === "Terminada") return aviso("El trabajo ya está terminado.", "Entregá la moto desde la ficha.");
  if (!["Ingresada Taller", "Pendiente", "En proceso", "En revisión"].includes(moto.estado)) return aviso(`La moto o su ficha está ${moto.estado}.`, COMPORTAMIENTO);
  if (moto.estado !== "Ingresada Taller" && !can("fichas.estado")) return aviso("La moto tiene una ficha abierta y tu usuario no tiene permiso para cancelarla.", "Pedile a Administración que la saque del Taller.");
  return null;
}

/** Cartel para el rechazo del backend (pagos, pedidos de repuestos en curso, cambios de estado). */
export const rechazoAlSacar = (reason: string): ActionNotice => ({
  title: "No se pudo sacar del Taller",
  reason,
  nextStep: "Si tiene pagos, anulalos; si tiene pedidos de repuestos en curso, completalos o cancelalos. Después volvé a intentar.",
});
