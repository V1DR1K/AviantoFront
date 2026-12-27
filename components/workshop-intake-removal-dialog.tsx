"use client";

import { useEffect, useId, useRef } from "react";
import { AlertTriangle, X } from "lucide-react";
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
          La moto volverá a <strong>Disponible</strong>. Su perfil y su historial se conservan. No se puede sacar si tiene pagos o pedidos de repuestos activos.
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

export const sePuedeSacarDelTaller = (estado: string) => ["Ingresada Taller", "Pendiente", "En proceso", "En revisión"].includes(estado);
