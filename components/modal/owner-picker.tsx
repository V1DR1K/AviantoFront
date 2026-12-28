"use client";

import { useState } from "react";
import { api } from "../../lib/api";
import type { AutocompleteResponse } from "../../lib/types";
import { AutocompleteField } from "../ui";

const loadClientOptions = (query: string, signal?: AbortSignal) => api<AutocompleteResponse[]>("/clientes/autocomplete", { signal }, { q: query });

/** Selector del dueño en los formularios de edición de una moto. Muestra el DNI para distinguir homónimos. */
export function OwnerPicker({ label, currentLabel, initialId, onChange }: {
  label: string;
  currentLabel?: string | null;
  initialId: string;
  onChange: (clienteId: string) => void;
}) {
  const current = initialId ? { id: initialId, label: currentLabel ?? "Cliente actual" } : null;
  const [selected, setSelected] = useState<AutocompleteResponse | null>(current);
  const [query, setQuery] = useState(current?.label ?? "");
  const changed = (selected?.id ?? "") !== initialId;
  return (
    <div className="intake-client-picker form-field-wide">
      <span>{label}</span>
      <AutocompleteField
        value={query}
        onChange={(value) => {
          setQuery(value);
          if (selected && value !== selected.label) { setSelected(null); onChange(""); }
        }}
        onSelect={(option) => { setSelected(option); setQuery(option.label); onChange(option.id); }}
        onClear={() => { setSelected(null); onChange(""); }}
        selected={selected}
        loadOptions={loadClientOptions}
        minChars={2}
        placeholder="Nombre, apellido, DNI o teléfono"
        ariaLabel="Buscar cliente"
        emptyText="No encontramos clientes con esta búsqueda."
      />
      {changed && selected
        ? <div className="intake-client-selection"><span>Nuevo dueño</span><strong>{selected.label}</strong>{selected.secondary && <small>{selected.secondary}</small>}</div>
        : <small>Cambialo solo para corregir un error de carga. Para una venta usá la transferencia.</small>}
    </div>
  );
}
