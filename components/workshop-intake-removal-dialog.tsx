"use client";

import { useEffect, useId, useRef } from "react";
import { AlertTriangle, X } from "lucide-react";
import type { MotovehiculoResponse } from "../lib/types";

export function WorkshopIntakeRemovalDialog({
  moto,
  saving,
  onClose,
  onConfirm,
}: {
  moto: MotovehiculoResponse | null;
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
            <dd>{moto.marca} {moto.modelo}</dd>
          </div>
          {moto.propietario && (
            <div>
              <dt>Cliente</dt>
              <dd>{moto.propietario}</dd>
            </div>
          )}
        </dl>
        <p className="workshop-intake-removal-message">
          La moto volverá a <strong>Disponible</strong>. Su perfil y su historial se conservan. Solo se puede sacar si no tiene trabajo abierto.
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
