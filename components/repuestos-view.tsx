"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { usePermission } from "./permissions-context";
import { ArrowDownUp, Download, Edit3, Eye, Filter, Plus, Trash2 } from "lucide-react";
import { api, download } from "../lib/api";
import { amountText, GANANCIA_REPUESTOS_PCT, integerInput, montoEn, parseIntegerInput, pesosYDolares, parsePrice, precioFinal, priceInput } from "../lib/format";
import { daysAgoInAr, formatDateInAr, todayInAr } from "../lib/dates";
import type {
  ClienteResponse,
  FichaResponse,
  MotovehiculoResponse,
  PageResponse,
  RepuestoItemState,
  RepuestoResponse,
  RepuestoState,
} from "../lib/types";
import { ConfirmModal, Dialog, EmptyState, FilterBar, LoadingState, Pagination, SearchBox, SelectField, StatusBadge, type Notify } from "./ui";
import { PaymentLedger } from "./payment-ledger";
import { AviantoRecordList } from "./avianto-records";
import { AviantoPage, AviantoPageHeader, AviantoPanel, AviantoRecordHero } from "./avianto-layout";
import { nuevoId } from "../lib/id";

const date = formatDateInAr;
const errorMessage = (reason: unknown) => reason instanceof Error ? reason.message : "No fue posible cargar la información.";

const repuestoStates: RepuestoState[] = ["En curso", "Completado", "Cancelado"];

export function RepuestosView({
  onOpen,
  notify,
  createPrefill,
  startCreate = false,
  onPrefillHandled,
}: {
  onOpen: (repuesto: RepuestoResponse) => void;
  notify: Notify;
  createPrefill?: { motoId: string; clienteId?: string | null; fichaId?: string } | null;
  startCreate?: boolean;
  onPrefillHandled?: () => void;
}) {
  const can = usePermission();
  const [query, setQuery] = useState("");
  const [estado, setEstado] = useState<"Todos" | RepuestoState>("Todos");
  const [desde, setDesde] = useState(daysAgoInAr(30));
  const [hasta, setHasta] = useState(todayInAr());
  const [sortBy, setSortBy] = useState("fecha");
  const [direction, setDirection] = useState<"ASC" | "DESC">("DESC");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<PageResponse<RepuestoResponse> | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [createOpen, setCreateOpen] = useState(startCreate);
  const [editing, setEditing] = useState<RepuestoResponse | null>(null);
  const [deleting, setDeleting] = useState<RepuestoResponse | null>(null);
  const [clients, setClients] = useState<ClienteResponse[]>([]);
  const repuestoParams = useMemo(() => ({ estado: estado === "Todos" ? undefined : estado, q: query || undefined, fechaDesde: desde || undefined, fechaHasta: hasta || undefined, sortBy, direction }), [estado, query, desde, hasta, sortBy, direction]);
  useEffect(() => { const controller = new AbortController(); void api<PageResponse<RepuestoResponse>>("/repuestos", { signal: controller.signal }, { ...repuestoParams, page: page - 1, size: 20 }).then((next) => { setResult(next); setLoadError(null); }).catch((err) => { if (!controller.signal.aborted) { setLoadError(errorMessage(err)); notify(errorMessage(err), "error"); } }); return () => controller.abort(); }, [repuestoParams, page, notify, reloadKey]);
  const loadClients = () => void api<PageResponse<ClienteResponse>>("/clientes", {}, { size: 100, activo: true }).then((r) => setClients(r.content)).catch(() => undefined);
  const refresh = () => void api<PageResponse<RepuestoResponse>>("/repuestos", {}, { ...repuestoParams, page: page - 1, size: 20 }).then(setResult).catch((err) => notify(errorMessage(err), "error"));
  const loadVehicles = useCallback(async (clienteId: string) => { const r = await api<PageResponse<MotovehiculoResponse>>("/motovehiculos", {}, { clienteId, size: 100, activo: true }); return r.content.filter((moto) => moto.ingresada && moto.seccion === "Taller"); }, []);
  const toggleDirection = () => setDirection((d) => (d === "ASC" ? "DESC" : "ASC"));
  useEffect(() => { if (createPrefill || startCreate) loadClients(); }, [createPrefill, startCreate]);
  return (
    <AviantoPage>
      <AviantoPageHeader title="Pedidos de repuestos" description="Control de compras, recepción y pago de repuestos y accesorios." actions={(can("pedidos.crear") ? <button className="button primary" onClick={() => { setCreateOpen(true); loadClients(); }}><Plus size={19} />Nuevo pedido</button> : null)} />
       <AviantoPanel className="record-list-panel">
         <FilterBar
           primary={<SearchBox value={query} onChange={(value) => { setQuery(value); setPage(1); }} placeholder="Número, cliente o patente" />}
           activeCount={(estado !== "Todos" ? 1 : 0) + (desde ? 1 : 0) + (hasta ? 1 : 0) + (sortBy !== "fecha" ? 1 : 0)}
         >
           <SelectField value={estado} onChange={(value) => { setEstado(value as typeof estado); setPage(1); }} options={repuestoStates.map((option) => ({ value: option, label: option }))} placeholder="Todos" icon={Filter} ariaLabel="Filtrar pedidos por estado" />
          <label>
            <span className="date-label">Desde</span>
            <input type="date" value={desde} onChange={(event) => { setDesde(event.target.value); setPage(1); }} />
          </label>
          <label>
            <span className="date-label">Hasta</span>
            <input type="date" value={hasta} onChange={(event) => { setHasta(event.target.value); setPage(1); }} />
          </label>
          <SelectField value={sortBy} onChange={(value) => { setSortBy(value); setPage(1); }} options={[{ value: "fecha", label: "Fecha" }, { value: "total", label: "Total" }, { value: "estado", label: "Estado" }]} icon={Filter} ariaLabel="Ordenar pedidos por" />
          <button className="button secondary" onClick={() => { toggleDirection(); setPage(1); }} aria-label="Cambiar orden">
            <ArrowDownUp size={16} />
            {direction === "DESC" ? "Más recientes" : "Más antiguos"}
          </button>
            <button className="button secondary" onClick={() => void download("/repuestos/export.xlsx", "repuestos.xlsx", repuestoParams).catch((reason) => notify(errorMessage(reason), "error"))}><Download size={17} />Exportar Excel</button>
         </FilterBar>
        {loadError ? <EmptyState title="No se pudieron cargar los pedidos" body={loadError} action={<button className="button secondary" onClick={() => setReloadKey((key) => key + 1)}>Reintentar</button>} /> : !result ? <LoadingState label="Cargando pedidos..." /> : result.content.length ? (
          <AviantoRecordList label="Pedidos de repuestos" records={result.content.map((repuesto) => {
            const editable = repuesto.estado !== "Cancelado" && repuesto.estado !== "Completado";
            return { id: repuesto.id, title: repuesto.numero, label: "Pedido", fields: [
              { label: "Moto", value: repuesto.patente },
              { label: "Fecha", value: date(repuesto.fecha) },
              { label: "Cliente", value: repuesto.cliente, wide: true },
              { label: "Estado", value: <StatusBadge status={repuesto.estado} /> },
              { label: "Pago", value: <StatusBadge status={repuesto.estadoPago} /> },
              { label: "Costo", value: pesosYDolares(repuesto.totalCosto, repuesto.totalCostoUsd) },
              { label: "Precio final", value: pesosYDolares(repuesto.totalVenta, repuesto.totalVentaUsd), wide: true },
            ], actions: <>
              <button type="button" className="text-button" onClick={() => onOpen(repuesto)} aria-label={`Ver pedido ${repuesto.numero}`}><Eye size={17} />Abrir pedido</button>
              {editable && <>{can("pedidos.editar") && <button type="button" className="text-button secondary" onClick={() => { setEditing(repuesto); loadClients(); }} aria-label={`Editar pedido ${repuesto.numero}`}><Edit3 size={17} />Editar</button>}{can("pedidos.eliminar") && <button type="button" className="text-button danger-action" onClick={() => setDeleting(repuesto)} aria-label={`Eliminar pedido ${repuesto.numero}`}><Trash2 size={17} />Eliminar</button>}</>}
            </> };
          })} />
        ) : <EmptyState title="No hay pedidos con estos filtros" body={desde || hasta ? "No encontramos pedidos en el período seleccionado. Podés consultar todas las fechas." : "Creá un pedido o probá con otra búsqueda."} action={desde || hasta ? <button className="button secondary" onClick={() => { setDesde(""); setHasta(""); setPage(1); }}>Ver todas las fechas</button> : undefined} />}
        <Pagination page={page} total={result?.totalPages || 1} onPage={setPage} />
      </AviantoPanel>
      <CreateRepuestoDialog
        key={createPrefill ? `create-${createPrefill.motoId}` : createOpen ? "create" : editing ? `edit-${editing.id}` : "closed"}
        open={createOpen || Boolean(editing) || Boolean(createPrefill)}
        initial={editing}
        prefill={createPrefill}
        clients={clients}
        notify={notify}
          onLoadVehicles={loadVehicles}
        onClose={() => { setCreateOpen(false); setEditing(null); onPrefillHandled?.(); }}
        onSaved={(repuesto) => { setCreateOpen(false); setEditing(null); onPrefillHandled?.(); refresh(); onOpen(repuesto); }}
          onError={(message) => notify(message, "error")}
      />
      <ConfirmModal
        open={Boolean(deleting)}
        title="Eliminar pedido de repuesto"
        body={`Vas a eliminar el pedido ${deleting?.numero ?? ""}. El historial conservará el registro para auditoría.`}
        confirmLabel="Eliminar pedido"
        onClose={() => setDeleting(null)}
        onConfirm={async () => { const sel = deleting; if (!sel) return; setDeleting(null); try { await api(`/repuestos/${sel.id}`, { method: "DELETE" }); refresh(); notify(`Pedido ${sel.numero} eliminado correctamente.`); } catch (reason) { notify(errorMessage(reason), "error"); } }}
      />
    </AviantoPage>
  );
}

export function CreateRepuestoDialog({
  open,
  initial,
  prefill,
  clients,
  onLoadVehicles,
  onClose,
  onSaved,
  onError,
  notify,
}: {
  open: boolean;
  initial: RepuestoResponse | null;
  prefill?: { motoId: string; clienteId?: string | null; fichaId?: string } | null;
  clients: ClienteResponse[];
  onLoadVehicles: (clienteId: string) => Promise<MotovehiculoResponse[]>;
  onClose: () => void;
  onSaved: (repuesto: RepuestoResponse) => void;
  onError: (message: string) => void;
  notify: Notify;
}) {
  const can = usePermission();
  const [clientId, setClientId] = useState(initial?.clienteId ?? prefill?.clienteId ?? "");
  const [motoId, setMotoId] = useState(initial?.motoId ?? prefill?.motoId ?? "");
  const [proveedor, setProveedor] = useState(initial?.proveedor ?? "");
  const [motoOptions, setMotoOptions] = useState<MotovehiculoResponse[]>([]);
  const [fichas, setFichas] = useState<FichaResponse[]>([]);
  const [fichaId, setFichaId] = useState(initial?.fichaId ?? prefill?.fichaId ?? "");
  const [rows, setRows] = useState<{ key: string; descripcion: string; tipo: string; cantidad: string; precio: string; estado?: string; fichaTrabajoId?: string; moneda: "ARS" | "USD" }[]>(initial?.items.length
    ? initial.items.map((item) => ({ key: nuevoId(), descripcion: item.descripcion, tipo: item.tipo === "ACCESORIO" ? "Accesorio" : "Repuesto", cantidad: String(item.cantidad), precio: String(item.precioCosto), estado: item.estado, fichaTrabajoId: item.fichaTrabajoId ?? undefined, moneda: item.moneda ?? "ARS" }))
    : [{ key: nuevoId(), descripcion: "", tipo: "Repuesto", cantidad: "1", precio: "", moneda: "ARS" }]);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!clientId) return;
    let active = true;
    const controller = new AbortController();
    void onLoadVehicles(clientId).then((loaded) => {
      if (!active) return;
      setMotoOptions(loaded);
      const selectedMotoId = initial?.motoId ?? prefill?.motoId;
      if (selectedMotoId && !loaded.some((moto) => moto.id === selectedMotoId)) {
        void api<MotovehiculoResponse>(`/motovehiculos/${selectedMotoId}`, { signal: controller.signal }).then((moto) => { if (active) setMotoOptions((all) => all.some((vehicle) => vehicle.id === moto.id) ? all : [moto, ...all]); }).catch(() => undefined);
      }
    }).catch((reason) => { if (active) onError(errorMessage(reason)); });
    return () => { active = false; controller.abort(); };
  }, [clientId, initial?.motoId, onError, onLoadVehicles, prefill?.motoId]);
  const changeClient = (value: string) => {
    setClientId(value);
    setMotoId("");
    setMotoOptions([]);
    setFichas([]);
    setFichaId("");
  };
  const changeMoto = (value: string) => {
    setMotoId(value);
    if (!value) { setFichas([]); setFichaId(""); }
  };
  useEffect(() => {
    if (!motoId) return;
    const controller = new AbortController();
    void api<PageResponse<FichaResponse>>("/fichas", { signal: controller.signal }, { motoId, size: 50 }).then((page) => {
      const open = page.content.filter((ficha) => ficha.estado !== "Terminada" && ficha.estado !== "Entregada" && ficha.estado !== "Cancelada");
      setFichas(open);
      const keep = initial?.fichaId && page.content.some((ficha) => ficha.id === initial.fichaId) ? initial.fichaId : "";
      setFichaId(keep || open[0]?.id || "");
      if (initial?.fichaId && !page.content.some((ficha) => ficha.id === initial.fichaId)) {
        void api<FichaResponse>(`/fichas/${initial.fichaId}`, { signal: controller.signal }).then((ficha) => { if (controller.signal.aborted) return; setFichas((all) => all.some((item) => item.id === ficha.id) ? all : [ficha, ...all]); setFichaId(ficha.id); }).catch(() => undefined);
      }
    }).catch((reason) => { if (!controller.signal.aborted) onError(errorMessage(reason)); });
    return () => controller.abort();
  }, [motoId, initial?.fichaId, onError]);
  const changeFicha = (value: string) => {
    setFichaId(value);
    setRows((all) => all.map((row) => {
      const valid = value ? (fichas.find((ficha) => ficha.id === value)?.trabajos ?? []).some((trabajo) => trabajo.id === row.fichaTrabajoId) : false;
      return { ...row, fichaTrabajoId: valid ? row.fichaTrabajoId : undefined };
    }));
  };
  const fichaTrabajos = fichas.find((ficha) => ficha.id === fichaId)?.trabajos ?? [];
  const sumar = (moneda: "ARS" | "USD", precio: (costo: number) => number) => rows.filter((row) => row.moneda === moneda).reduce((sum, row) => sum + Number(row.cantidad) * precio(parsePrice(row.precio)), 0);
  const subtotalCosto = sumar("ARS", (costo) => costo);
  const subtotalVenta = sumar("ARS", precioFinal);
  const subtotalCostoUsd = sumar("USD", (costo) => costo);
  const subtotalVentaUsd = sumar("USD", precioFinal);
  const save = async () => {
    const items = rows.filter((row) => row.descripcion.trim());
    if (!clientId || !motoId) return onError("Seleccioná cliente y moto.");
    if (!items.length) return onError("Cargá al menos un ítem con su descripción.");
    if (items.some((item) => !(parseIntegerInput(item.cantidad) > 0))) return onError("La cantidad de cada ítem tiene que ser mayor que cero.");
    setSaving(true);
    try {
      const repuesto = initial
        ? await api<RepuestoResponse>(`/repuestos/${initial.id}`, {
            method: "PUT",
            body: JSON.stringify({ motoVehiculoId: motoId, clienteId: clientId, fichaId: fichaId || null, fecha: initial.fecha.slice(0, 10), proveedor: proveedor || null, observaciones: null, items: items.map((item) => ({ descripcion: item.descripcion, tipo: item.tipo === "Accesorio" ? "ACCESORIO" : "REPUESTO", cantidad: item.cantidad, precio: parsePrice(item.precio), moneda: item.moneda, fichaTrabajoId: item.fichaTrabajoId || null, estado: item.estado ?? "Pendiente de pedir" })) }),
          })
        : await api<RepuestoResponse>("/repuestos", {
            method: "POST",
             body: JSON.stringify({ motoVehiculoId: motoId, clienteId: clientId, fichaId: fichaId || null, fecha: todayInAr(), proveedor: proveedor || null, observaciones: null, items: items.map((item) => ({ descripcion: item.descripcion, tipo: item.tipo === "Accesorio" ? "ACCESORIO" : "REPUESTO", cantidad: item.cantidad, precio: parsePrice(item.precio), moneda: item.moneda, fichaTrabajoId: item.fichaTrabajoId || null, estado: "Pendiente de pedir" })) }),
          });
      notify(`Pedido ${repuesto.numero} ${initial ? "actualizado" : "creado"}.`);
      onSaved(repuesto);
    } catch (reason) { onError(errorMessage(reason)); } finally { setSaving(false); }
  };
  const setRow = (key: string, changes: Partial<typeof rows[number]>) => setRows((all) => all.map((row) => row.key === key ? { ...row, ...changes } : row));
  return (
    <Dialog open={open} title={initial ? "Editar pedido de repuesto" : "Nuevo pedido de repuesto"} onClose={onClose} size="xl" dirty={Boolean(clientId || motoId || proveedor || rows.some((row) => row.descripcion || row.precio !== ""))}>
      <form className="record-form repuesto-form" onSubmit={(event) => { event.preventDefault(); void save(); }}>
        <div className="repuesto-pick">
          <SelectField label="Cliente" value={clientId} onChange={changeClient} required placeholder="Seleccionar" options={clients.map((client) => ({ value: client.id, label: [client.nombre, client.documento ? `DNI ${client.documento}` : client.telefono].filter(Boolean).join(" · ") }))} />
          <SelectField label="Moto" value={motoId} onChange={changeMoto} required disabled={!clientId} placeholder="Seleccionar" options={motoOptions.map((moto) => ({ value: moto.id, label: `${moto.marca} ${moto.modelo} · ${moto.patente}` }))} />
          <SelectField label="Ficha (opcional)" value={fichaId} onChange={changeFicha} disabled={!motoId} placeholder="Sin ficha" options={fichas.map((ficha) => ({ value: ficha.id, label: `${ficha.numero} · ${ficha.estado} · ${date(ficha.fechaIngreso)}` }))} />
          <label>Proveedor<input value={proveedor} onChange={(event) => setProveedor(event.target.value)} /></label>
        </div>
        <div className="repuesto-items">
          <div className="repuesto-items-head"><span>Descripción</span><span>Tipo</span><span>Trabajo</span><span>Cant.</span><span>Moneda</span><span>Precio</span><span>Total</span><span /></div>
          {rows.map((row) => (
            <div className="repuesto-item" key={row.key}>
              <input placeholder="Ej.: cubierta 110/90" value={row.descripcion} onChange={(event) => setRow(row.key, { descripcion: event.target.value })} />
              <SelectField value={row.tipo} onChange={(value) => setRow(row.key, { tipo: value as typeof row.tipo })} ariaLabel="Tipo" options={[{ value: "Repuesto", label: "Repuesto" }, { value: "Accesorio", label: "Accesorio" }]} />
              <SelectField value={row.fichaTrabajoId ?? ""} onChange={(value) => setRow(row.key, { fichaTrabajoId: value || undefined })} ariaLabel="Trabajo" disabled={!fichaId} placeholder="Sin trabajo" options={[...fichaTrabajos.map((trabajo) => ({ value: trabajo.id, label: trabajo.descripcion })), ...(row.fichaTrabajoId && !fichaTrabajos.some((trabajo) => trabajo.id === row.fichaTrabajoId) ? [{ value: row.fichaTrabajoId, label: "Trabajo quitado de la ficha" }] : [])]} />
              <input type="text" inputMode="numeric" min="1" value={integerInput(row.cantidad)} onChange={(event) => setRow(row.key, { cantidad: event.target.value })} onBlur={() => setRow(row.key, { cantidad: String(parseIntegerInput(row.cantidad)) })} aria-label="Cantidad" />
              <SelectField value={row.moneda} onChange={(value) => setRow(row.key, { moneda: value as typeof row.moneda })} ariaLabel="Moneda" options={[{ value: "ARS", label: "Pesos" }, { value: "USD", label: "Dólares" }]} />
              <input inputMode="decimal" value={priceInput(row.precio)} onChange={(event) => setRow(row.key, { precio: amountText(event.target.value) })} placeholder="Precio" aria-label="Precio" />
              <span className="repuesto-money"><strong>{montoEn(Number(row.cantidad) * parsePrice(row.precio), row.moneda)}</strong><small>{montoEn(Number(row.cantidad) * precioFinal(parsePrice(row.precio)), row.moneda)} final</small></span>
              <button type="button" className="remove-item" aria-label="Quitar ítem" onClick={() => setRows((all) => all.filter((r) => r.key !== row.key))}>×</button>
            </div>
          ))}
          <button type="button" className="text-button" onClick={() => setRows((all) => [...all, { key: nuevoId(), descripcion: "", tipo: "Repuesto", cantidad: "1", precio: "", moneda: all.at(-1)?.moneda ?? "ARS" }])}><Plus size={17} />Agregar ítem</button>
        </div>
        <div className="repuesto-total"><span>Costo del pedido</span><strong>{pesosYDolares(subtotalCosto, subtotalCostoUsd)}</strong><span>Precio final (+{GANANCIA_REPUESTOS_PCT}%)</span><strong>{pesosYDolares(subtotalVenta, subtotalVentaUsd)}</strong></div>
        <div className="modal-actions"><button type="button" className="button secondary" onClick={onClose}>Cancelar</button><button className="button primary" disabled={saving || !can(initial ? "pedidos.editar" : "pedidos.crear")}>{saving ? "Guardando..." : initial ? "Guardar cambios" : "Guardar pedido"}</button></div>
      </form>
    </Dialog>
  );
}

export function RepuestoDetail({
  repuestoId,
  onBack,
  backLabel = "Volver a pedidos",
  notify,
}: {
  repuestoId: string;
  onBack: () => void;
  backLabel?: string;
  notify: Notify;
}) {
  const can = usePermission();
  const [repuesto, setRepuesto] = useState<RepuestoResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [clients, setClients] = useState<ClienteResponse[]>([]);
  const [confirmation, setConfirmation] = useState<{
    title: string;
    body: string;
    confirmLabel: string;
    successMessage: string;
    action: () => Promise<unknown>;
  } | null>(null);
  const load = async () => {
    try {
      setRepuesto(await api<RepuestoResponse>(`/repuestos/${repuestoId}`));
      setError(null);
    } catch (reason) {
      setError(errorMessage(reason));
      notify(errorMessage(reason), "error");
    }
  };
  useEffect(() => {
    let active = true;
    void api<RepuestoResponse>(`/repuestos/${repuestoId}`)
      .then((next) => { if (active) { setRepuesto(next); setError(null); } })
      .catch((reason) => { if (active) { setError(errorMessage(reason)); notify(errorMessage(reason), "error"); } });
    return () => { active = false; };
  }, [repuestoId, notify]);
  useEffect(() => {
    if (!editOpen) return;
    void api<PageResponse<ClienteResponse>>("/clientes", {}, { size: 100, activo: true })
      .then((result) => setClients(result.content))
      .catch((reason) => notify(errorMessage(reason), "error"));
  }, [editOpen, notify]);
  if (error) return <AviantoPage className="repuesto-detail-state-page"><AviantoPageHeader title="Pedido de repuestos" description="Detalle y seguimiento del pedido." actions={<button className="button secondary" onClick={onBack}>{backLabel}</button>} /><EmptyState title="No se pudo cargar el pedido" body="Revisá la notificación y volvé a intentar." action={<button className="button secondary" onClick={load}>Reintentar</button>} /></AviantoPage>;
  if (!repuesto) return <AviantoPage className="repuesto-detail-state-page"><AviantoPageHeader title="Pedido de repuestos" description="Estamos preparando el detalle del pedido." /><div className="table-loading" role="status">Cargando pedido…</div></AviantoPage>;
  const locked = repuesto.estado === "Cancelado" || repuesto.estado === "Completado";
  // El pedido avanza entero: su estado es el del ítem más atrasado y el botón lleva todos al paso siguiente.
  const pasos: RepuestoItemState[] = ["Pendiente de pedir", "Pedido", "Recibido", "Entregado"];
  const activos = repuesto.items.filter((item) => item.estado !== "Cancelado");
  const paso = activos.length ? Math.min(...activos.map((item) => pasos.indexOf(item.estado))) : -1;
  const estadoItems = paso >= 0 ? pasos[paso] : null;
  const siguiente = paso >= 0 ? pasos[paso + 1] ?? null : null;
  const mezclados = repuesto.items.some((item) => item.estado !== estadoItems);
  const avanzar = (estado: RepuestoItemState) => setConfirmation({ title: `Marcar pedido como ${estado}`, body: `Todos los ítems del pedido ${repuesto.numero} que estén como ${estadoItems} pasarán a ${estado}.`, confirmLabel: `Marcar como ${estado}`, successMessage: `Pedido marcado como ${estado}.`, action: async () => { const next = await patch(`/repuestos/${repuesto.id}/items/estado`, { estado }); if (!next) throw new Error("No se pudo actualizar el estado del pedido."); } });
  const cambiarPedido = (estado: "Completado" | "Cancelado") => setConfirmation({ title: `Marcar pedido como ${estado}`, body: `El pedido ${repuesto.numero} pasará al estado ${estado}.`, confirmLabel: `Marcar como ${estado}`, successMessage: `Pedido marcado como ${estado}.`, action: async () => { const next = await patch(`/repuestos/${repuesto.id}/estado`, { estado }); if (!next) throw new Error("No se pudo actualizar el estado del pedido."); } });
  const patch = async (path: string, body: Record<string, string>) => { if (pending) return; setPending(true); try { const next = await api<RepuestoResponse>(path, { method: "PATCH", body: JSON.stringify(body) }); setRepuesto(next); return next; } catch (reason) { notify(errorMessage(reason), "error"); throw reason; } finally { setPending(false); } };
  return (
    <AviantoPage>
      <AviantoRecordHero eyebrow={repuesto.numero} title={repuesto.patente} subtitle={`${repuesto.cliente} · ${date(repuesto.fecha)}`} status={<><StatusBadge status={repuesto.estado} /><StatusBadge status={repuesto.estadoPago} /></>} actions={<><strong className="avianto-record-total">{pesosYDolares(repuesto.totalVenta, repuesto.totalVentaUsd)}</strong>{!locked && (can("pedidos.editar") ? <button className="button secondary" onClick={() => setEditOpen(true)}><Edit3 size={17} />Editar pedido</button> : null)}</>} onBack={onBack} backLabel={backLabel} />
      <PaymentLedger resource="repuestos" documentId={repuesto.id} documentState={repuesto.estado} estadoPago={repuesto.estadoPago} total={repuesto.totalVenta} montoCobrado={repuesto.montoCobrado} saldoPendiente={repuesto.saldoPendiente} totalUsd={repuesto.totalVentaUsd} montoCobradoUsd={repuesto.montoCobradoUsd} saldoPendienteUsd={repuesto.saldoPendienteUsd} onDocumentChange={load} notify={notify} />
      <section className="detail-grid">
        <div className="form-stack">
          <AviantoPanel className="table-panel repuesto-items-panel">
            <div className="panel-head"><h2>Ítems del pedido</h2></div>
            <div className="repuesto-order-state">
              <div><span>Estado de todo el pedido</span><StatusBadge status={locked ? repuesto.estado : estadoItems ?? repuesto.estado} /></div>
              {!locked && can("pedidos.estado") && <div className="repuesto-order-actions">
                {siguiente ? <button type="button" className="button primary" disabled={pending} onClick={() => avanzar(siguiente)}>Marcar como {siguiente}</button>
                  : <button type="button" className="button primary" disabled={pending} onClick={() => cambiarPedido("Completado")}>Marcar como Completado</button>}
                <button type="button" className="button secondary" disabled={pending} onClick={() => cambiarPedido("Cancelado")}>Cancelar pedido</button>
              </div>}
            </div>
            <table>
              <thead><tr><th>Ítem</th><th>Cantidad</th><th>Costo</th><th>Precio final</th><th>Subtotal costo</th><th>Subtotal final</th></tr></thead>
              <tbody>{repuesto.items.map((item) => <tr key={item.id} className={item.estado === "Cancelado" ? "is-cancelled" : undefined}>
                <td data-label="Ítem">{item.descripcion}<small>{item.tipo.charAt(0) + item.tipo.slice(1).toLowerCase()}{!locked && mezclados ? ` · ${item.estado}` : item.estado === "Cancelado" ? " · Cancelado" : ""}</small></td>
                <td data-label="Cantidad">{Number(item.cantidad)}</td>
                <td data-label="Costo">{montoEn(item.precioCosto, item.moneda)}</td>
                <td data-label="Precio final">{montoEn(item.precioVenta, item.moneda)}</td>
                <td data-label="Subtotal costo">{montoEn(item.subtotalCosto, item.moneda)}</td>
                <td data-label="Subtotal final">{montoEn(item.subtotalVenta, item.moneda)}</td>
              </tr>)}</tbody>
            </table>
          </AviantoPanel>
        </div>
        <aside className="summary repuesto-summary">
          <h3>Resumen del pedido</h3>
          <dl className="summary-facts">
            <div><dt>Pedido</dt><dd>{repuesto.numero}</dd></div>
            <div><dt>Fecha</dt><dd>{date(repuesto.fecha)}</dd></div>
            <div><dt>Cliente</dt><dd>{repuesto.cliente}</dd></div>
            <div><dt>Proveedor</dt><dd>{repuesto.proveedor || "—"}</dd></div>
          </dl>
          <div className="total"><span>Costo</span><strong>{pesosYDolares(repuesto.totalCosto, repuesto.totalCostoUsd)}</strong></div>
          <div className="total"><span>Total final</span><strong>{pesosYDolares(repuesto.totalVenta, repuesto.totalVentaUsd)}</strong></div>
        </aside>
      </section>
      <CreateRepuestoDialog
        key={`detail-edit-${repuesto.id}`}
        open={editOpen}
        initial={repuesto}
        clients={clients}
        notify={notify}
        onLoadVehicles={async (clienteId) => {
          const result = await api<PageResponse<MotovehiculoResponse>>("/motovehiculos", {}, { clienteId, size: 100, activo: true });
          return result.content.filter((moto) => moto.ingresada && moto.seccion === "Taller");
        }}
        onClose={() => setEditOpen(false)}
        onSaved={(next) => { setRepuesto(next); setEditOpen(false); }}
        onError={(message) => notify(message, "error")}
      />
      <ConfirmModal open={confirmation !== null} title={confirmation?.title ?? ""} body={confirmation?.body ?? ""} confirmLabel={confirmation?.confirmLabel ?? "Confirmar"} onClose={() => setConfirmation(null)} onConfirm={() => { const request = confirmation; if (!request) return; return request.action().then(() => { notify(request.successMessage); setConfirmation(null); }).catch((reason) => { notify(errorMessage(reason), "error"); throw reason; }); }} />
    </AviantoPage>
  );
}
