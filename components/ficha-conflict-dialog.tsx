"use client";

import { useState } from "react";
import { combinarFicha, type Eleccion } from "../lib/ficha-merge";
import type { FichaRequest } from "../lib/types";
import { Dialog } from "./ui";
import "./ficha-conflict-dialog.css";

export function FichaConflictDialog({ base, mia, guardada, saving, onSave, onDiscard, onClose }: {
  base: FichaRequest;
  mia: FichaRequest;
  guardada: FichaRequest;
  saving: boolean;
  onSave: (request: FichaRequest) => void;
  onDiscard: () => void;
  onClose: () => void;
}) {
  const [elecciones, setElecciones] = useState<Record<string, Eleccion>>({});
  const { request, conflictos, suyos, mios } = combinarFicha(base, mia, guardada, elecciones);
  const lista = (titulo: string, items: string[]) => items.length > 0 && (
    <section>
      <h3>{titulo}</h3>
      <ul>{items.map((item, index) => <li key={index}>{item}</li>)}</ul>
    </section>
  );
  return (
    <Dialog open title="Otra persona cambió esta ficha" onClose={onClose} size="lg">
      <div className="ficha-conflict">
        <p>Mientras la editabas se guardaron otros cambios. Todavía no se guardó nada tuyo.</p>
        {conflictos.map((conflicto) => (
          <fieldset key={conflicto.id}>
            <legend>{conflicto.titulo}</legend>
            {(["guardada", "mia"] as const).map((opcion) => (
              <label key={opcion}>
                <input type="radio" name={conflicto.id} checked={(elecciones[conflicto.id] ?? "guardada") === opcion} onChange={() => setElecciones((actuales) => ({ ...actuales, [conflicto.id]: opcion }))} />
                <span><strong>{opcion === "mia" ? "Lo mío" : "Lo que está guardado"}</strong><span className="multiline">{conflicto[opcion]}</span></span>
              </label>
            ))}
          </fieldset>
        ))}
        {lista("Cambios de la otra persona (se conservan)", suyos)}
        {lista("Tus cambios (se van a guardar)", mios)}
        <div className="modal-actions">
          <button type="button" className="button secondary" disabled={saving} onClick={onClose}>Seguir editando</button>
          <button type="button" className="button secondary" disabled={saving} onClick={onDiscard}>Descartar lo mío</button>
          <button type="button" className="button primary" disabled={saving} onClick={() => onSave(request)}>{saving ? "Guardando..." : "Guardar así"}</button>
        </div>
      </div>
    </Dialog>
  );
}
