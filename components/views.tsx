"use client";

import { plazoFicha } from "../lib/ficha-plazo";
import { faltantesCarpeta } from "../lib/venta-carpeta";
import { useEffect, useId, useRef, useState, useLayoutEffect } from "react";
import { opcionesEliminarFicha, parametrosEliminarFicha, type ConfirmOption } from "../lib/ficha-eliminacion";
import { usePermission } from "./permissions-context";
import type { ReactNode } from "react";
import { ArrowDownUp, ArrowLeft, BellRing, Check, ChevronDown, Download, Edit3, Eye, ExternalLink, FileDown, FileText, Filter, ListChecks, MoreHorizontal, Plus, Trash2, Undo2, X } from "lucide-react";
import { api, download, objectUrl } from "../lib/api";
import { foreignMoney, GANANCIA_REPUESTOS_PCT, integerInput, money, parseIntegerInput, paymentAmount, montoEn, pesosYDolares } from "../lib/format";
import { daysAgoInAr, formatDateInAr, todayInAr } from "../lib/dates";
import { matchesSearchText } from "../lib/search";
import { descargarAvisoService, serviceDue } from "../lib/service-aviso";
import type {
  BillingMonthResponse,
  ClientCompletionResponse,
  DashboardFichasResponse,
  FichaResponse,
  FichaStatus,
  FichaTrabajoResponse,
  NextServiceResponse,
  MotovehiculoResponse,
  PagoStatus,
  PageResponse,
  PhotoResponse,
  RepuestoResponse,
  RevisionControlResponse,
  RevisionResponse,
  ServiceResponse,
  TallerResponse,
  VentaFichaResponse,
  VentaFichaStatus,
  VentaResponse,
  TrabajoStatus,
} from "../lib/types";
import { ActionNoticeDialog, ConfirmModal, Dialog, EmptyState, FilterBar, LoadingState, Pagination, SearchBox, SelectField, StatusBadge, type ActionNotice, type Notify } from "./ui";
import { calculateCurrencyTotals } from "../lib/ficha-budget";
import { BudgetBreakdown, BudgetTotals, fichaTotalText, lineAmounts } from "./budget-breakdown";
import { PaymentLedger } from "./payment-ledger";
import { MetricCard, StatusRail, VehicleCard, VehicleField } from "./avianto-mobile";
import { VehicleImage, VehiclePhotoButton } from "./vehicle-image";
import { AviantoRecordList } from "./avianto-records";
import { AviantoPage, AviantoPageHeader, AviantoPanel, AviantoPanelHeader, StickyActionBar } from "./avianto-layout";
import { ClientCompletionDialog } from "./client-completion-dialog";
import { motivoNoSacar, rechazoAlSacar, WorkshopIntakeRemovalDialog, type IntakeRemovalTarget } from "./workshop-intake-removal-dialog";

const splitVehicleName = (value: string) => {
  const [make, ...modelParts] = value.trim().split(/\s+/);
  return { make: make || "—", model: modelParts.join(" ") || "—" };
};
const displayLocalDate = (value: string | null) => value ? new Intl.DateTimeFormat("es-AR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" }).format(new Date(`${value}T00:00:00Z`)) : "—";
import { BrandLogo } from "./brand-logo";

const date = formatDateInAr;
const errorMessage = (reason: unknown) =>
  reason instanceof Error ? reason.message : "No fue posible cargar la información.";
const workStateClass = (estado: TrabajoStatus) =>
  estado === "Realizado" ? " is-completed" : estado === "Pendiente" ? " is-pending" : " is-cancelled";
function Metric({ label, value, tone, detail }: { label: string; value: string; tone: string; detail: string }) {
  const amount = useRef<HTMLElement>(null);
  // Solo achica el número cuando no entra en el recuadro; los que entran quedan con su tamaño normal.
  useLayoutEffect(() => {
    const node = amount.current;
    if (!node) return;
    const fit = () => {
      node.style.fontSize = "";
      if (node.scrollWidth > node.clientWidth) node.style.fontSize = `${Math.floor(parseFloat(getComputedStyle(node).fontSize) * node.clientWidth / node.scrollWidth * 10) / 10}px`;
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(node);
    void document.fonts.ready.then(fit);
    return () => observer.disconnect();
  }, [value]);
  return <section className={`metric ${tone}`}><span>{label}</span><strong ref={amount}>{value}</strong><small>{detail}</small></section>;
}
function OrderPhotos({ photos, onChange }: { photos: PhotoResponse[]; onChange: () => void }) {
  const [urls, setUrls] = useState<Record<string, string>>({});
  useEffect(() => {
    let active = true;
    let loaded: Record<string, string> = {};
    void Promise.all(photos.map(async (photo) => [photo.id, await objectUrl(photo.url)] as const))
      .then((entries) => {
        loaded = Object.fromEntries(entries);
        if (active) setUrls(loaded);
        else Object.values(loaded).forEach(URL.revokeObjectURL);
      })
      .catch(() => undefined);
    return () => {
      active = false;
      Object.values(loaded).forEach(URL.revokeObjectURL);
    };
  }, [photos]);
  if (!photos.length) return null;
  return (
    <section className="order-photos">
      <h3>Fotos adjuntas</h3>
      <div>
        {photos.map((photo) =>
          urls[photo.id] ? (
            <a key={photo.id} href={urls[photo.id]} target="_blank" rel="noreferrer">
              <img src={urls[photo.id]} alt={photo.filename} />
            </a>
          ) : (
            <span key={photo.id}>Cargando foto...</span>
          ),
        )}
      </div>
      <button className="text-button" onClick={onChange}>Recargar</button>
    </section>
  );
}

const fichaStatuses: FichaStatus[] = ["Pendiente", "En proceso", "En revisión", "Terminada", "Entregada", "Cancelada"];
const fichaFilterStatuses = ["Ingresada Taller", ...fichaStatuses] as const;
const fichaPaymentStatuses: PagoStatus[] = ["No pagado", "Parcial", "Pagado"];

function motivoNoEliminar(ficha: FichaResponse, admin: boolean, can: (permiso: string) => boolean): ActionNotice | null {
  if (!can("fichas.eliminar")) return { title: "Eliminar ficha", reason: "Tu usuario no tiene permiso para eliminar fichas.", nextStep: "Pedile a Administración que la elimine o que te habilite el permiso." };
  const plazo = plazoFicha(ficha, admin);
  return plazo ? { title: "Eliminar ficha", reason: plazo, nextStep: "Pedile a Administración que la elimine: no tiene límite de tiempo." } : null;
}

export function Dashboard({
  onIntake,
  onSelect,
  onOpenMoto,
  userName,
  initialSection = "taller",
  servicesPendientes = 0,
  onOpenServices,
  notify,
}: {
  onIntake: () => void;
  onSelect: (ficha: FichaResponse) => void;
  onOpenMoto: (id: string) => void;
  userName?: string;
  initialSection?: "taller" | "ventas";
  servicesPendientes?: number;
  onOpenServices?: () => void;
  notify: Notify;
}) {
  const can = usePermission();
  const [taller, setTaller] = useState<TallerResponse | null>(null);
  const [fichasAgrupadas, setFichasAgrupadas] = useState<DashboardFichasResponse | null>(null);
  const [ventas, setVentas] = useState<VentaResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [groupBy, setGroupBy] = useState<"moto" | "ficha">("moto");
  const [section, setSection] = useState<"taller" | "ventas">(initialSection);
  const [tab, setTab] = useState<string>(initialSection === "ventas" ? "En venta" : "Ingresada Taller");
  const [intakeToRemove, setIntakeToRemove] = useState<IntakeRemovalTarget | null>(null);
  const [intakeRemovalSaving, setIntakeRemovalSaving] = useState(false);
  const [actionNotice, setActionNotice] = useState<ActionNotice | null>(null);
  const removeIntakeFromWorkshop = async (target: IntakeRemovalTarget) => {
    if (intakeRemovalSaving) return;
    setIntakeRemovalSaving(true);
    try {
      await api<MotovehiculoResponse>(`/motovehiculos/${target.id}/ingreso`, { method: "DELETE" });
      setIntakeToRemove(null);
      setReloadKey((key) => key + 1);
      notify(`${target.patente} salió del Taller.`);
    } catch (reason) {
      setIntakeToRemove(null);
      setActionNotice(rechazoAlSacar(errorMessage(reason)));
    } finally {
      setIntakeRemovalSaving(false);
    }
  };
  const canSeeSummary = can("dashboard.ver");
  useEffect(() => {
    if (!canSeeSummary) return;
    void Promise.all([
      api<TallerResponse>("/dashboard/taller"),
      api<DashboardFichasResponse>("/dashboard/fichas"),
      api<VentaResponse>("/dashboard/ventas"),
    ])
      .then(([nextTaller, nextFichas, nextVentas]) => { setTaller(nextTaller); setFichasAgrupadas(nextFichas); setVentas(nextVentas); setLoadError(null); })
      .catch((reason) => { setLoadError(errorMessage(reason)); notify(errorMessage(reason), "error"); });
  }, [notify, reloadKey, canSeeSummary]);
  const talleres = taller?.estados ?? [];
  const ventasEstados = ventas?.estados ?? [];
  const motos = talleres.find((item) => item.estado === tab)?.motos ?? [];
  const fichas = fichasAgrupadas?.estados.find((item) => item.estado === tab)?.fichas ?? [];
  const estados = groupBy === "moto" ? talleres : fichasAgrupadas?.estados ?? [];
  const count = (estado: string) => talleres.find((entry) => entry.estado === estado)?.motos.length ?? 0;
  const salesCount = (estado: string) => ventasEstados.find((entry) => entry.estado === estado)?.motos.length ?? 0;
  const sales = ventasEstados.find((item) => item.estado === tab)?.motos ?? [];
  const metric = (value: number) => String(value).padStart(2, "0");
  const changeSection = (next: "taller" | "ventas") => { setSection(next); setTab(next === "ventas" ? "En venta" : groupBy === "moto" ? "Ingresada Taller" : "Pendiente"); };
  return (
    <div className="page">
      <div className="avianto-mobile-screen avianto-dashboard-screen">
        <section className="avianto-dashboard-hero">
          <BrandLogo variant="color" markOnly size="lg" />
          <h1>Estado actual del taller</h1>
          <p>{userName ? `Hola, ${userName}` : "Resumen operativo"}</p>
          {can("motos.ingresar_taller") && <button type="button" className="avianto-mobile-cta" onClick={onIntake}>+&nbsp; Ingresar moto</button>}
        </section>
        {servicesPendientes > 0 && <div className="service-alert" role="status">
          <BellRing size={22} aria-hidden="true" />
          <p><strong>{servicesPendientes === 1 ? "1 moto tiene que hacerse el service" : `${servicesPendientes} motos tienen que hacerse el service`}</strong><span>Avisale al cliente desde Services.</span></p>
          {onOpenServices && <button type="button" className="button secondary" onClick={onOpenServices}>Ver services</button>}
        </div>}
        <h2 className="avianto-red-heading">Resumen</h2>
        {!canSeeSummary ? <EmptyState title="Resumen no disponible" body="Tu usuario no tiene acceso al resumen. Usá el menú para ir a tus secciones." /> : <div className="avianto-screen-body">
          <div className="avianto-segmented" role="group" aria-label="Circuito del dashboard">
            <button type="button" aria-pressed={section === "taller"} className={section === "taller" ? "active" : ""} onClick={() => changeSection("taller")}>Taller</button>
            <button type="button" aria-pressed={section === "ventas"} className={section === "ventas" ? "active" : ""} onClick={() => changeSection("ventas")}>Ventas</button>
          </div>
          {taller && fichasAgrupadas && <div className="avianto-metric-grid">
            <MetricCard label="Total" value={metric((section === "ventas" ? ventasEstados : talleres).reduce((total, item) => total + item.motos.length, 0))} detail={section === "ventas" ? "Circuito comercial" : "Circuito del taller"} />
            <MetricCard label={section === "ventas" ? "En venta" : "En curso"} value={metric(section === "ventas" ? salesCount("En venta") : count("Ingresada Taller") + count("Pendiente") + count("En proceso") + count("En revisión"))} detail={section === "ventas" ? "Gestión comercial" : "Ingresadas y en trabajo"} />
            <MetricCard label={section === "ventas" ? "Transferencias" : "Terminadas"} value={metric(section === "ventas" ? salesCount("Transferencia en proceso") : count("Terminada"))} detail={section === "ventas" ? "En proceso" : "Listas para entregar"} />
            <MetricCard label={section === "ventas" ? "Vendidas" : "Entregadas"} value={metric(section === "ventas" ? salesCount("Vendida") : count("Entregada"))} detail={section === "ventas" ? "Venta completada" : "Entrega registrada"} tone="red" />
          </div>}
          {loadError ? <EmptyState title="No se pudo cargar el resumen" body={loadError} action={<button className="button secondary" onClick={() => setReloadKey((key) => key + 1)}>Reintentar</button>} /> : !taller && <LoadingState label="Cargando el estado del taller..." />}
        </div>}
        {taller && fichasAgrupadas && <>
          <div className="avianto-screen-body">
            {section === "taller" && <div className="avianto-segmented" role="group" aria-label="Agrupar resultados">
              <button type="button" aria-pressed={groupBy === "moto"} className={groupBy === "moto" ? "active" : ""} onClick={() => { setGroupBy("moto"); setTab("Ingresada Taller"); }}>Agrupar x moto</button>
              <button type="button" aria-pressed={groupBy === "ficha"} className={groupBy === "ficha" ? "active" : ""} onClick={() => { setGroupBy("ficha"); setTab("Pendiente"); }}>Agrupar x ficha</button>
            </div>}
            <StatusRail active={tab} onChange={setTab} items={(section === "ventas" ? ventasEstados : estados).map((item) => ({ id: item.estado, label: item.estado, count: "motos" in item ? item.motos.length : item.fichas.length }))} />
            {(section === "ventas" ? sales.length === 0 : groupBy === "moto" ? motos.length === 0 : fichas.length === 0) && <EmptyState title={`Sin ${section === "taller" && groupBy === "ficha" ? "fichas" : "motos"} en ${tab.toLowerCase()}`} body="Elegí otro estado para consultar los registros del circuito." />}
            <div className="avianto-mobile-list">
              {section === "ventas" ? sales.map((moto) => <VehicleCard key={moto.motoId} variant="dashboard" plate={moto.patente} action={<button type="button" className="text-button" onClick={() => onOpenMoto(moto.motoId)}>Ver moto</button>}><VehicleImage motoId={moto.motoId} version={moto.imagenActualizadaAt} tamano="miniatura" className="avianto-profile-thumb" alt={`Foto de ${moto.patente}`} /><VehicleField label="Moto" value={moto.moto} /><VehicleField label="Año" value={moto.anio ?? "—"} /><VehicleField label="Cliente" value={moto.cliente ?? "—"} /><VehicleField label="Estado" value={<StatusBadge status={moto.estado} />} tone="red" /></VehicleCard>) : groupBy === "moto" ? motos.map((moto) => { const vehicle = splitVehicleName(moto.moto); return <VehicleCard key={moto.motoId} variant="dossier" plate={moto.patente} action={<><button type="button" className="text-button" onClick={() => onOpenMoto(moto.motoId)}>Ingresar al perfil</button><button type="button" className={`text-button danger-action${motivoNoSacar(moto, can) ? " action-unavailable" : ""}`} onClick={() => { const aviso = motivoNoSacar(moto, can); if (aviso) setActionNotice(aviso); else setIntakeToRemove({ id: moto.motoId, patente: moto.patente, vehiculo: moto.moto, cliente: moto.cliente, estado: moto.estado }); }} aria-label={`Sacar del Taller ${moto.patente}`}><Undo2 size={17} aria-hidden="true" />Sacar del Taller</button></>}><VehicleImage motoId={moto.motoId} version={moto.imagenActualizadaAt} tamano="miniatura" className="avianto-profile-thumb" alt={`Foto de ${moto.patente}`} /><VehicleField label="Moto" value={vehicle.make} /><VehicleField label="Modelo" value={vehicle.model} /><VehicleField label="Año" value={moto.anio ?? "—"} /><VehicleField label="Cliente" value={moto.cliente ?? "—"} /><VehicleField label="Estado" value={<StatusBadge status={moto.estado} />} tone="red" /><VehicleField label="Km" value={moto.kilometraje?.toLocaleString("es-AR") ?? "—"} /><VehicleField label="Fecha ingreso" value={displayLocalDate(moto.fechaIngreso)} /><VehicleField label="Ficha" value={moto.fichaNumero ?? "—"} /></VehicleCard>; }) : fichas.map((ficha) => <VehicleCard key={ficha.id} variant="ficha" plate={ficha.numero} action={<button type="button" className="text-button" onClick={() => void api<FichaResponse>(`/fichas/${ficha.id}`).then(onSelect).catch((reason) => notify(errorMessage(reason), "error"))}>Ver ficha</button>}>{ficha.motoId && <VehicleImage motoId={ficha.motoId} version={ficha.imagenActualizadaAt} tamano="miniatura" className="avianto-profile-thumb" alt={`Foto de ${ficha.patente}`} />}<VehicleField label="Cliente" value={ficha.cliente} /><VehicleField label="Moto" value={`${ficha.moto} · ${ficha.patente}`} /><VehicleField label="Año" value={ficha.anio ?? "—"} /><VehicleField label="Estado" value={<StatusBadge status={ficha.estado} />} tone="red" /></VehicleCard>)}
            </div>
          </div>
        </>}
      </div>
      <WorkshopIntakeRemovalDialog
        moto={intakeToRemove}
        saving={intakeRemovalSaving}
        onClose={() => setIntakeToRemove(null)}
        onConfirm={() => { if (intakeToRemove) void removeIntakeFromWorkshop(intakeToRemove); }}
      />
      <ActionNoticeDialog notice={actionNotice} onClose={() => setActionNotice(null)} />
    </div>
  );
}

const salesStatuses: VentaFichaStatus[] = ["En venta", "Transferencia en proceso", "Vendida", "Cancelada"];
const salesSortOptions = [
  { value: "createdAt", label: "Fecha de creación" },
  { value: "updatedAt", label: "Última actualización" },
  { value: "numero", label: "Número de ficha" },
];

function FaltantesCarpeta({ items }: { items: VentaFichaResponse["items"] }) {
  if (!items.length) return <>Carpeta sin requisitos</>;
  const { obligatorios, variables } = faltantesCarpeta(items);
  return <div className="sale-missing">
    {([["1. Obligatorios", obligatorios], ["2. Variables", variables]] as const).map(([titulo, lista]) => <section key={titulo}>
      <h3>{titulo}</h3>
      {lista.length ? <ul>{lista.map((item) => <li key={item.id}>{item.etiqueta}</li>)}</ul> : <p>Sin faltantes</p>}
    </section>)}
  </div>;
}

export function VentasView({
  onIntake,
  onOpenMoto,
  onOpenSale,
  notify,
}: {
  onIntake: () => void;
  onOpenMoto: (id: string) => void;
  onOpenSale: (sale: VentaFichaResponse) => void;
  notify: Notify;
}) {
  const can = usePermission();
  const [result, setResult] = useState<PageResponse<VentaFichaResponse> | null>(null);
  const [status, setStatus] = useState<"Todos" | VentaFichaStatus>("En venta");
  const [abiertas, setAbiertas] = useState<ReadonlySet<string>>(() => new Set());
  const alternarFaltantes = (id: string) => setAbiertas((actual) => { const next = new Set(actual); if (!next.delete(id)) next.add(id); return next; });
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState("updatedAt");
  const [direction, setDirection] = useState<"ASC" | "DESC">("DESC");
  const [page, setPage] = useState(1);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void api<PageResponse<VentaFichaResponse>>("/ventas", { signal: controller.signal }, {
      q: query || undefined,
      estado: status === "Todos" ? undefined : status,
      sortBy,
      direction,
      page: page - 1,
      size: 20,
    }).then((next) => { setResult(next); setLoadError(null); }).catch((reason) => { if (!controller.signal.aborted) { const message = errorMessage(reason); setLoadError(message); notify(message, "error"); } });
    return () => controller.abort();
  }, [query, status, sortBy, direction, page, notify, reloadKey]);
  const emptyLabel = status === "Todos" ? "para mostrar" : status.toLowerCase();
  return <AviantoPage>
    <AviantoPageHeader title="Ventas" description="Fichas persistentes para seguir comprador, requisitos y transferencia." actions={(can("motos.ingresar_venta") ? <button className="button secondary" onClick={onIntake}><Plus size={18} />Ingresar moto</button> : null)} />
       <AviantoPanel className="record-list-panel">
       <FilterBar
          primary={<SearchBox value={query} onChange={(value) => { setQuery(value); setPage(1); }} placeholder="Ficha, patente o comprador" />}
          activeCount={(status !== "Todos" ? 1 : 0) + (sortBy !== "updatedAt" ? 1 : 0)}
        >
          <SelectField value={status} onChange={(value) => { setStatus(value as typeof status); setPage(1); }} options={[{ value: "Todos", label: "Todos los estados" }, ...salesStatuses.map((value) => ({ value, label: value }))]} icon={Filter} ariaLabel="Filtrar ventas por estado" />
          <SelectField value={sortBy} onChange={(value) => { setSortBy(value); setPage(1); }} options={salesSortOptions} icon={Filter} ariaLabel="Ordenar ventas por" />
          <button className="button secondary" onClick={() => { setDirection((value) => value === "DESC" ? "ASC" : "DESC"); setPage(1); }} aria-label="Cambiar orden de ventas"><ArrowDownUp size={16} />{direction === "DESC" ? "Más recientes" : "Más antiguas"}</button>
        </FilterBar>
        {result?.content.length ? <AviantoRecordList label="Fichas de venta" records={result.content.map((sale) => {
          const required = sale.items.filter((item) => item.obligatorio);
          const completed = required.filter((item) => item.estado === "Realizado").length;
          const transfer = sale.transferencia?.canceladaAt ? null : sale.transferencia;
          const appointment = transfer?.citaFecha ? `${date(transfer.citaFecha)} · ${transfer.citaHora?.slice(0, 5) ?? "—"}` : "Sin cita";
          const abierta = abiertas.has(sale.id);
          return { id: sale.id, title: sale.numero, label: "Venta", media: <VehicleImage motoId={sale.motoId} version={sale.imagenActualizadaAt} tamano="miniatura" className="avianto-profile-thumb" alt={`Foto de ${sale.patente}`} />, fields: abierta ? [
            { label: "Moto", value: sale.patente, wide: true },
            { label: "Faltantes", value: <FaltantesCarpeta items={sale.items} />, wide: true },
          ] : [
            { label: "Moto", value: <>{sale.patente}<small>{sale.moto}</small></>, wide: true },
            { label: "Vendedor", value: sale.vendedor, wide: true },
            { label: sale.estado === "Vendida" ? "Comprador final" : sale.estado === "Cancelada" ? "Comprador registrado" : "Comprador prospectivo", value: sale.comprador ?? "Sin comprador", wide: true },
            { label: "Estado", value: <StatusBadge status={sale.estado} /> },
            { label: "Carpeta", value: <>{required.length ? `${completed}/${required.length} obligatorios` : "Sin ítems obligatorios"}<small>{sale.obligatoriosCompletos ? "Completa" : "Incompleta"}</small></> },
            { label: "Cita", value: <>{appointment}<small>{transfer?.asistenciaAt ? "Asistencia confirmada" : transfer ? "Asistencia pendiente" : "Esperando transferencia"}</small></> },
            { label: "Actualizada", value: date(sale.actualizadaEn) },
          ], actions: <><button type="button" className="text-button" onClick={() => onOpenSale(sale)} aria-label={`Abrir ficha de venta ${sale.numero}`}><FileText size={17} />Abrir venta</button>{!sale.imagenActualizadaAt && can("motos.editar") && <VehiclePhotoButton motoId={sale.motoId} hasPhoto={false} className="text-button" onSaved={() => { notify("Foto de la moto guardada."); setReloadKey((value) => value + 1); }} onError={(message) => notify(message, "error")} />}<button type="button" className="text-button secondary" aria-expanded={abierta} onClick={() => alternarFaltantes(sale.id)} aria-label={`${abierta ? "Ocultar" : "Ver"} faltantes de ${sale.patente}`}><ListChecks size={17} />{abierta ? "Ocultar faltantes" : "Ver faltantes"}</button><button type="button" className="text-button secondary" onClick={() => onOpenMoto(sale.motoId)} aria-label={`Ver moto ${sale.patente}`}><Eye size={17} />Ver moto</button></> };
        })} /> : loadError ? <EmptyState title="No se pudieron cargar las fichas de venta" body={loadError} action={<button className="button secondary" onClick={() => setReloadKey((value) => value + 1)}>Reintentar</button>} /> : result ? <EmptyState title={`Sin fichas ${emptyLabel}`} body={query ? "Probá con otra búsqueda." : "No hay fichas de venta dentro de los filtros seleccionados."} /> : <LoadingState label="Cargando fichas de venta..." />}
       <Pagination page={page} total={result?.totalPages || 1} onPage={setPage} />
      </AviantoPanel>
    </AviantoPage>;
}

export function FichasView({
  isAdministrator,
  onNewOrder,
  onSelect,
  onOpenMoto,
  onEdit,
  onDelete,
  notify,
}: {
  isAdministrator: boolean;
  onNewOrder: () => void;
  onSelect: (ficha: FichaResponse) => void;
  onOpenMoto: (id: string) => void;
  onEdit: (ficha: FichaResponse) => void;
  onDelete: (ficha: FichaResponse, puedeEliminarPagos: boolean) => void;
  notify: Notify;
}) {
  const can = usePermission();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<"Todos" | (typeof fichaFilterStatuses)[number]>("Todos");
  const [paymentStatus, setPaymentStatus] = useState<"Todos" | PagoStatus>("Todos");
  const [desde, setDesde] = useState(daysAgoInAr(30));
  const [hasta, setHasta] = useState(todayInAr());
  const [sortBy, setSortBy] = useState("fechaIngreso");
  const [direction, setDirection] = useState<"ASC" | "DESC">("DESC");
  const [result, setResult] = useState<PageResponse<FichaResponse> | null>(null);
  const [pendingMotos, setPendingMotos] = useState<PageResponse<MotovehiculoResponse> | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [page, setPage] = useState(1);
  const [actionNotice, setActionNotice] = useState<ActionNotice | null>(null);
  const [intakeToRemove, setIntakeToRemove] = useState<MotovehiculoResponse | null>(null);
  const [intakeRemovalSaving, setIntakeRemovalSaving] = useState(false);
  const pendingIntake = status === "Ingresada Taller";
  useEffect(() => {
    const controller = new AbortController();
    if (pendingIntake) {
      void api<PageResponse<MotovehiculoResponse>>("/motovehiculos", { signal: controller.signal }, {
        q: query || undefined,
        estado: "Ingresada Taller",
        page: page - 1,
        size: 20,
        sortBy: sortBy === "fechaIngreso" ? "updatedAt" : sortBy === "numero" ? "patente" : sortBy,
        direction,
      })
        .then((next) => { setPendingMotos(next); setLoadError(null); })
        .catch((reason) => { if (!controller.signal.aborted) { setLoadError(errorMessage(reason)); notify(errorMessage(reason), "error"); } });
      return () => controller.abort();
    }
    void api<PageResponse<FichaResponse>>(
      "/fichas",
      { signal: controller.signal },
      {
        q: query || undefined,
        estado: status === "Todos" ? undefined : status,
        estadoPago: paymentStatus === "Todos" ? undefined : paymentStatus,
        fechaDesde: desde || undefined,
        fechaHasta: hasta || undefined,
        sortBy: sortBy || undefined,
        direction,
        page: page - 1,
        size: 20,
      },
    )
      .then((next) => { setResult(next); setLoadError(null); })
      .catch((reason) => { if (!controller.signal.aborted) { setLoadError(errorMessage(reason)); notify(errorMessage(reason), "error"); } });
    return () => controller.abort();
  }, [query, status, paymentStatus, desde, hasta, sortBy, direction, page, pendingIntake, notify, reloadKey]);
  const params = {
    q: query || undefined,
    estado: status === "Todos" ? undefined : status,
    estadoPago: paymentStatus === "Todos" ? undefined : paymentStatus,
    fechaDesde: desde || undefined,
    fechaHasta: hasta || undefined,
    sortBy: sortBy || undefined,
    direction,
  };
  const toggleDirection = () => setDirection((d) => (d === "ASC" ? "DESC" : "ASC"));
  const removeIntakeFromWorkshop = async (moto: MotovehiculoResponse) => {
    if (intakeRemovalSaving) return;
    setIntakeRemovalSaving(true);
    try {
      await api<MotovehiculoResponse>(`/motovehiculos/${moto.id}/ingreso`, { method: "DELETE" });
      setIntakeToRemove(null);
      setReloadKey((key) => key + 1);
      notify(`${moto.patente} volvió a Disponible.`);
    } catch (reason) {
      setIntakeToRemove(null);
      setActionNotice(rechazoAlSacar(errorMessage(reason)));
    } finally {
      setIntakeRemovalSaving(false);
    }
  };
  return (
    <AviantoPage>
      <AviantoPageHeader title="Fichas de trabajo" description="Consultá y administrá las órdenes de trabajo del taller." actions={(can("fichas.crear") ? <button className="button primary" onClick={onNewOrder}><Plus size={19} />Nueva ficha</button> : null)} />
       <AviantoPanel className="record-list-panel">
         <FilterBar
            primary={<SearchBox value={query} onChange={(value) => { setQuery(value); setPage(1); }} placeholder={pendingIntake ? "Patente o moto" : "Número, cliente o patente"} />}
            activeCount={(status !== "Todos" ? 1 : 0) + (pendingIntake ? 0 : (paymentStatus !== "Todos" ? 1 : 0) + (desde ? 1 : 0) + (hasta ? 1 : 0)) + (sortBy !== "fechaIngreso" ? 1 : 0)}
          >
            <SelectField value={status} onChange={(value) => { setStatus(value as typeof status); setSortBy("fechaIngreso"); setPage(1); }} options={[{ value: "Todos", label: "Todos los estados" }, ...fichaFilterStatuses.map((option) => ({ value: option, label: option }))]} placeholder="Todos los estados" icon={Filter} ariaLabel="Filtrar fichas por estado" />
            {!pendingIntake && <SelectField value={paymentStatus} onChange={(value) => { setPaymentStatus(value as typeof paymentStatus); setPage(1); }} options={[{ value: "Todos", label: "Todos los pagos" }, ...fichaPaymentStatuses.map((option) => ({ value: option, label: option }))]} placeholder="Todos los pagos" icon={Filter} ariaLabel="Filtrar fichas por pago" />}
            {!pendingIntake && <><label>
              <span className="date-label">Desde</span>
              <input type="date" value={desde} onChange={(event) => { setDesde(event.target.value); setPage(1); }} />
            </label>
            <label>
              <span className="date-label">Hasta</span>
              <input type="date" value={hasta} onChange={(event) => { setHasta(event.target.value); setPage(1); }} />
            </label></>}
           <SelectField value={sortBy} onChange={(value) => { setSortBy(value); setPage(1); }} options={pendingIntake ? [{ value: "fechaIngreso", label: "Última modificación" }, { value: "numero", label: "Patente" }, { value: "estado", label: "Estado" }] : [{ value: "fechaIngreso", label: "Fecha de ingreso" }, { value: "numero", label: "Número" }, { value: "total", label: "Total" }, { value: "estado", label: "Estado" }]} icon={Filter} ariaLabel="Ordenar fichas por" />
          <button className="button secondary" onClick={() => { toggleDirection(); setPage(1); }} aria-label="Cambiar orden">
            <ArrowDownUp size={16} />
            {direction === "DESC" ? "Más recientes" : "Más antiguos"}
          </button>
            {!pendingIntake && <button className="button secondary" onClick={() => void download("/fichas/export.xlsx", "fichas.xlsx", params).catch((reason) => notify(errorMessage(reason), "error"))}>
              <Download size={17} />Exportar Excel
            </button>}
         </FilterBar>
        {loadError ? <EmptyState title="No se pudieron cargar las fichas" body={loadError} action={<button className="button secondary" onClick={() => setReloadKey((key) => key + 1)}>Reintentar</button>} /> : pendingIntake ? pendingMotos?.content.length ? (
           <AviantoRecordList label="Motos pendientes de ficha" records={pendingMotos.content.map((moto) => ({
             id: moto.id, title: moto.patente, fields: [
               { label: "Moto", value: `${moto.marca} ${moto.modelo}`, wide: true },
               { label: "Cliente", value: moto.propietario ?? "Sin propietario", wide: true },
               { label: "Estado", value: <StatusBadge status={moto.estado} /> },
               { label: "Ficha", value: "Sin ficha" },
             ], actions: <>
               <button type="button" className="text-button" onClick={() => onOpenMoto(moto.id)} aria-label={"Ver perfil " + moto.patente}><Eye size={17} />Abrir perfil</button>
               <button type="button" className={`text-button danger-action${motivoNoSacar(moto, can) ? " action-unavailable" : ""}`} onClick={() => { const aviso = motivoNoSacar(moto, can); if (aviso) setActionNotice(aviso); else setIntakeToRemove(moto); }} aria-label={"Sacar del Taller " + moto.patente}><Undo2 size={17} aria-hidden="true" />Sacar del Taller</button>
             </>,
           }))} />
         ) : pendingMotos ? <EmptyState title="Sin motos ingresadas" body="No hay motos en Taller pendientes de ficha." /> : <LoadingState label="Cargando motos..." /> : !result ? <LoadingState label="Cargando fichas..." /> : result.content.length ? (
          <AviantoRecordList label="Fichas de trabajo" records={result.content.map((ficha) => {
            const plazo = plazoFicha(ficha, isAdministrator);
            const editUnavailableReason = ["Pendiente", "En proceso", "Entregada"].includes(ficha.estado)
              ? plazo : `La ficha está ${ficha.estado}. No se puede editar en este estado.`;
            return { id: ficha.id, title: ficha.numero, label: "Ficha", fields: [
              { label: "Moto", value: <>{ficha.moto}<small>{ficha.patente}</small></>, wide: true },
              { label: "Cliente", value: ficha.cliente, wide: true },
              { label: "Estado", value: <StatusBadge status={ficha.estado} /> },
              { label: "Pago", value: <StatusBadge status={ficha.estadoPago} /> },
              { label: "Fecha de ingreso", value: date(ficha.fechaIngreso) },
              { label: "Total", value: fichaTotalText(ficha) },
            ], actions: <>
              <button type="button" className="text-button" onClick={() => onSelect(ficha)} aria-label={`Ver ficha ${ficha.numero}`}><Eye size={17} />Abrir ficha</button>
              {can("fichas.editar") && <button type="button" className={`text-button secondary${editUnavailableReason ? " action-unavailable" : ""}`} onClick={() => editUnavailableReason
                ? setActionNotice({ title: "Editar ficha", reason: editUnavailableReason, nextStep: "Abrí la ficha para consultar el estado y las acciones que siguen disponibles.", actionLabel: "Abrir ficha", onAction: () => onSelect(ficha) })
                : onEdit(ficha)} aria-label={`Editar ficha ${ficha.numero}`}><Edit3 size={17} />Editar</button>}
              <button type="button" className={`text-button danger-action${motivoNoEliminar(ficha, isAdministrator, can) ? " action-unavailable" : ""}`} onClick={() => { const aviso = motivoNoEliminar(ficha, isAdministrator, can); if (aviso) setActionNotice(aviso); else onDelete(ficha, can("pagos.anular") && can("pedidos.eliminar")); }} aria-label={`Eliminar ficha ${ficha.numero}`}><Trash2 size={17} />Eliminar</button>
            </> };
          })} />
        ) : (
          <EmptyState title="No hay fichas con estos filtros" body={desde || hasta ? "No encontramos fichas en el período seleccionado. Podés ampliar la consulta a todas las fechas." : "Probá con otro cliente, número de ficha o estado."} action={desde || hasta ? <button className="button secondary" onClick={() => { setDesde(""); setHasta(""); setPage(1); }}>Ver todas las fechas</button> : undefined} />
        )}
        <Pagination page={page} total={pendingIntake ? pendingMotos?.totalPages || 1 : result?.totalPages || 1} onPage={setPage} />
      </AviantoPanel>
      <WorkshopIntakeRemovalDialog
        moto={intakeToRemove && { id: intakeToRemove.id, patente: intakeToRemove.patente, vehiculo: `${intakeToRemove.marca} ${intakeToRemove.modelo}`, cliente: intakeToRemove.propietario, estado: intakeToRemove.estado }}
        saving={intakeRemovalSaving}
        onClose={() => setIntakeToRemove(null)}
        onConfirm={() => {
          if (intakeToRemove) void removeIntakeFromWorkshop(intakeToRemove);
        }}
      />
      <ActionNoticeDialog notice={actionNotice} onClose={() => setActionNotice(null)} />
    </AviantoPage>
  );
}

function ItemRow({
  item,
  onState,
  onDelete,
  onBlockedStateChange,
  onBlockedDelete,
  locked,
  canDelete,
  onStartWork,
}: {
  item: FichaTrabajoResponse;
  onState: (estado: TrabajoStatus) => void;
  onDelete: () => void;
  onBlockedStateChange: () => void;
  onBlockedDelete: () => void;
  locked: boolean;
  canDelete: boolean;
  onStartWork: () => void;
}) {
  const can = usePermission();
  const stateBlocked = locked || item.estadoTrabajo === "Cancelado";
  return (
    <div className={`line-item detail-work-item${workStateClass(item.estadoTrabajo)} can-mark can-delete${item.estadoTrabajo === "Cancelado" ? " muted" : ""}`} role="row">
      <div className="detail-work-check" role="cell">
        {!stateBlocked ? (
          <label className="revision-check detail-line-check">
            <input type="checkbox" aria-label={`Marcar ${item.descripcion} como realizado`} checked={item.estadoTrabajo === "Realizado"} onChange={(event) => event.target.checked ? onStartWork() : onState("Pendiente")} />
          </label>
        ) : <button type="button" className="ficha-icon-button detail-line-check action-unavailable" aria-label={`Cambiar estado del trabajo ${item.descripcion}`} title="Consultar por qué no se puede cambiar" onClick={onBlockedStateChange}><span className={`work-state-box${item.estadoTrabajo === "Realizado" ? " is-checked" : ""}`} aria-hidden="true">{item.estadoTrabajo === "Realizado" && <Check size={14} strokeWidth={3} />}</span></button>}
      </div>
      <div className="detail-work-copy" role="cell"><div className="detail-work-title"><strong>{item.descripcion}</strong>{item.observacionTrabajo?.trim() && <span className="work-observation-indicator" role="img" aria-label="Tiene observaciones" title="Tiene observaciones" />}</div>{item.observacionTrabajo && <p className="work-observation">{item.observacionTrabajo}</p>}</div>
      <div className="detail-work-meta" role="cell">
        <StatusBadge status={item.estadoTrabajo} />
        <span className="detail-work-price">{lineAmounts(item).format(lineAmounts(item).precio)}{item.descuento > 0 && ` · desc. ${lineAmounts(item).format(lineAmounts(item).descuento)}`}</span>
      </div>
      <div className="detail-work-actions" role="cell">{can("fichas.editar") && <button type="button" className={`ficha-icon-button is-danger${canDelete ? "" : " action-unavailable"}`} onClick={canDelete ? onDelete : onBlockedDelete} aria-label={`Eliminar trabajo ${item.descripcion}`} title={canDelete ? "Eliminar trabajo" : "Consultar por qué no se puede eliminar"}><Trash2 size={17} aria-hidden="true" /></button>}</div>
    </div>
  );
}

function FichaTotalBar({ label, value }: { label: string; value: string }) {
  return <div className="ficha-total-bar"><span>{label}</span><strong>{value}</strong></div>;
}

function MoreActions({ actions, pending }: { actions: { key: string; label: string; className: string; onClick: () => void; icon?: ReactNode }[]; pending: boolean }) {
  const detailsRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const [open, setOpen] = useState(false);
  const closeOnEscape = (event: { key: string }) => {
    if (event.key !== "Escape") return;
    setOpen(false);
    triggerRef.current?.focus();
  };
  useEffect(() => {
    const close = (event: PointerEvent) => {
      if (!detailsRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, []);
  return (
    <div ref={detailsRef} className={`ficha-more-actions${open ? " is-open" : ""}`} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false); }}>
      <button ref={triggerRef} type="button" className="ficha-icon-button ficha-more-trigger" aria-expanded={open} aria-controls={menuId} aria-label="Más acciones" title="Más acciones" onKeyDown={closeOnEscape} onClick={() => setOpen((value) => !value)}><MoreHorizontal size={22} aria-hidden="true" /></button>
      <div id={menuId} aria-hidden={!open}>{actions.map((action) => <button key={action.key} className={`button large ${action.className}`} disabled={pending} tabIndex={open ? undefined : -1} onKeyDown={closeOnEscape} onClick={() => { setOpen(false); action.onClick(); }}>{action.icon}{action.label}</button>)}</div>
    </div>
  );
}

export function FichaDetail({
  fichaKey,
  isAdministrator,
  onBack,
  backLabel = "Volver a fichas",
  onConfirm,
  onEdit,
  onOpenMoto,
  onOpenRepuesto,
  onNewRepuesto,
  notify,
}: {
  fichaKey: string;
  isAdministrator: boolean;
  onBack: () => void;
  backLabel?: string;
  onConfirm: (request: { title: string; body: string; confirmLabel: string; successMessage: string; variant?: "danger" | "success"; options?: ConfirmOption[]; action: (option?: string) => void | Promise<void> }) => void;
  onEdit: () => void;
  onOpenMoto: (motoId: string, tab?: "services" | "fichas") => void;
  onOpenRepuesto: (repuestoId: string) => void;
  onNewRepuesto: (prefill: { motoId: string; clienteId?: string | null; fichaId: string }) => void;
  notify: Notify;
}) {
  const can = usePermission();
  const [ficha, setFicha] = useState<FichaResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [serviceOpen, setServiceOpen] = useState(false);
  const [serviceKm, setServiceKm] = useState("");
  const [serviceDate, setServiceDate] = useState("");
  const [serviceNotes, setServiceNotes] = useState("");
  const [serviceSaving, setServiceSaving] = useState(false);
  const [closeOpen, setCloseOpen] = useState(false);
  const [priorServices, setPriorServices] = useState<ServiceResponse[]>([]);
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>([]);
  const [revision, setRevision] = useState<RevisionResponse | null>(null);
  const [revisionNoteControl, setRevisionNoteControl] = useState<RevisionControlResponse | null>(null);
  const [revisionNote, setRevisionNote] = useState("");
  const [revisionNoteSaving, setRevisionNoteSaving] = useState(false);
  const [startWorkItem, setStartWorkItem] = useState<FichaTrabajoResponse | null>(null);
  const [linkedRepuestos, setLinkedRepuestos] = useState<RepuestoResponse[]>([]);
  const [clientInfo, setClientInfo] = useState<ClientCompletionResponse | null>(null);
  const [clientInfoLoading, setClientInfoLoading] = useState(false);
  const [clientInfoError, setClientInfoError] = useState<string | null>(null);
  const [clientInfoRefresh, setClientInfoRefresh] = useState(0);
  const [clientDialogOpen, setClientDialogOpen] = useState(false);
  const [bulkWorkSaving, setBulkWorkSaving] = useState(false);
  const [actionNotice, setActionNotice] = useState<ActionNotice | null>(null);
  const [revisionRetry, setRevisionRetry] = useState(0);
  const canCompleteClientData = can("clientes.completar_datos");
  const load = async () => {
    try {
      setFicha(await api<FichaResponse>(`/fichas/${fichaKey}`));
      setError(null);
    } catch (reason) {
      setError(errorMessage(reason));
      notify(errorMessage(reason), "error");
    }
  };
  useEffect(() => {
    let active = true;
    void api<FichaResponse>(`/fichas/${fichaKey}`)
      .then((next) => { if (active) { setFicha(next); setError(null); } })
      .catch((reason) => { if (active) { setError(errorMessage(reason)); notify(errorMessage(reason), "error"); } });
    return () => { active = false; };
  }, [fichaKey, notify]);
  useEffect(() => {
    let active = true;
    void api<RepuestoResponse[]>(`/fichas/${fichaKey}/repuestos`)
      .then((items) => { if (active) setLinkedRepuestos(items); })
      .catch((reason) => { if (active) { setLinkedRepuestos([]); notify(errorMessage(reason), "error"); } });
    return () => { active = false; };
  }, [fichaKey, notify]);
  useEffect(() => {
    if (ficha?.estado !== "En revisión") {
      setRevision(null);
      return;
    }
    let active = true;
    setRevision(null);
    void api<RevisionResponse>(`/fichas/${fichaKey}/revision/preparar`, { method: "POST" })
      .then((next) => { if (active) setRevision(next); })
      .catch(() => { if (active) setRevision(null); });
    return () => { active = false; };
  }, [ficha?.estado, fichaKey, revisionRetry]);
  useEffect(() => {
    if (!ficha?.clienteId || !canCompleteClientData) return;
    const controller = new AbortController();
    setClientInfoLoading(true);
    setClientInfoError(null);
    void api<ClientCompletionResponse>(`/clientes/${ficha.clienteId}/datos-completos`, { signal: controller.signal })
      .then((result) => { setClientInfo(result); setClientInfoError(null); })
      .catch((reason) => { if (!controller.signal.aborted) setClientInfoError(errorMessage(reason)); })
      .finally(() => { if (!controller.signal.aborted) setClientInfoLoading(false); });
    return () => controller.abort();
  }, [canCompleteClientData, ficha?.clienteId, clientInfoRefresh]);
  const pendingControls = revision?.controles.filter((control) => control.obligatorio && control.estado === "Pendiente") ?? [];
  const openDelivery = () => {
    if (!ficha) return;
    if (!revision) {
      setActionNotice({ title: "Aprobar revisión", reason: "Todavía no se pudo cargar la lista de controles de revisión.", nextStep: "Volvé a intentar cargar los controles; si el problema sigue, recargá la ficha.", actionLabel: "Reintentar carga", onAction: () => setRevisionRetry((value) => value + 1) });
      return;
    }
    if (pendingControls.length) {
      setActionNotice({ title: "Aprobar revisión", reason: `Quedan ${pendingControls.length} controles obligatorios pendientes.`, nextStep: "Completá los controles marcándolos como revisados y después volvé a aprobar la revisión." });
      return;
    }
    void api<ServiceResponse[]>(`/motovehiculos/${ficha.motoId}/services`).then((services) => {
      setPriorServices(services.filter((service) => !service.fichaId));
      setSelectedServiceIds([]);
      setCloseOpen(true);
    }).catch((reason) => { setError(errorMessage(reason)); notify(errorMessage(reason), "error"); });
  };
  const aprobarRevision = async () => {
    if (pending || !ficha) return;
    setPending("aprobar-revision");
    try {
      await api(`/fichas/${fichaKey}/revision/aprobar`, {
        method: "POST",
        body: JSON.stringify({ forzada: false, serviceIds: selectedServiceIds }),
      });
       setFicha(await api<FichaResponse>(`/fichas/${fichaKey}`));
       setRevision(null);
    } catch (reason) {
      setError(errorMessage(reason));
      notify(errorMessage(reason), "error");
      throw reason;
    } finally {
      setPending(null);
    }
  };
  const confirmDelivery = () => {
    if (!ficha) return;
    setCloseOpen(false);
    onConfirm({
      title: "Aprobar revisión",
      body: "La ficha pasará a Terminada y quedará lista para entregar al cliente.",
      confirmLabel: "Aprobar revisión",
      successMessage: "Revisión aprobada. La ficha quedó terminada.",
      action: aprobarRevision,
    });
  };
  const updateControl = async (controlId: string, body: Record<string, string>) => {
    try {
      const next = await api<RevisionResponse>(`/fichas/${fichaKey}/revision/controles/${controlId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      setRevision(next);
      notify("Control de revisión actualizado.");
      return true;
    } catch (reason) {
      setError(errorMessage(reason));
      notify(errorMessage(reason), "error");
      return false;
    }
  };
  const markAllControlsReviewed = async () => {
    if (pending || !revision || revision.estado === "APROBADA") return;
    setPending("marcar-todos-controles");
    try {
      const next = await api<RevisionResponse>(`/fichas/${fichaKey}/revision/controles/marcar-todos`, { method: "POST" });
      setRevision(next);
      notify("Todos los controles quedaron marcados como revisados.");
    } catch (reason) {
      setError(errorMessage(reason));
      notify(errorMessage(reason), "error");
    } finally {
      setPending(null);
    }
  };
  const confirmMarkAllWorkDone = () => {
    if (!ficha) return;
    const pendingCount = ficha.trabajos.filter((item) => item.estadoTrabajo === "Pendiente").length;
    if (!pendingCount) return;
    onConfirm({
      title: "Marcar todos los trabajos realizados",
      body: `Se marcarán ${pendingCount} ${pendingCount === 1 ? "trabajo pendiente" : "trabajos pendientes"} como realizados. Confirmá que ya se completaron antes de continuar.`,
      confirmLabel: "Marcar todos realizados",
      successMessage: "Todos los trabajos pendientes quedaron realizados.",
      variant: "success",
      action: async () => {
        if (bulkWorkSaving) return;
        setBulkWorkSaving(true);
        try {
          const updated = await api<FichaResponse>(`/fichas/${ficha.id}/trabajos/marcar-todos`, { method: "POST" });
          setFicha(updated);
          notify("Todos los trabajos pendientes quedaron realizados.");
        } catch (reason) {
          setError(errorMessage(reason));
          notify(errorMessage(reason), "error");
          throw reason;
        } finally {
          setBulkWorkSaving(false);
        }
      },
    });
  };
  const openClientDataEditor = () => {
    if (!clientInfo) return;
    setClientDialogOpen(true);
  };
  const openRevisionNote = (control: RevisionControlResponse) => {
    setRevisionNoteControl(control);
    setRevisionNote(control.observacion ?? "");
  };
  const closeRevisionNote = () => {
    if (!revisionNoteSaving) setRevisionNoteControl(null);
  };
  const saveRevisionNote = async () => {
    if (!revisionNoteControl || revisionNoteSaving) return;
    setRevisionNoteSaving(true);
    try {
      if (await updateControl(revisionNoteControl.id, { estado: revisionNoteControl.estado, observacion: revisionNote })) setRevisionNoteControl(null);
    } finally {
      setRevisionNoteSaving(false);
    }
  };
  if (!ficha)
    return (
      <AviantoPage className="ficha-detail-page">
        <AviantoPageHeader title="Ficha de taller" actions={<button className="button secondary" onClick={onBack}>{backLabel}</button>} />
        {error ? <EmptyState title="No se pudo cargar la ficha" body="Revisá la notificación y volvé a intentar." action={<button className="button secondary" onClick={load}>Reintentar</button>} /> : <LoadingState label="Cargando ficha..." />}
      </AviantoPage>
    );
  const update = async (path: string, body: Record<string, string>, id: string, successMessage?: string) => {
    if (pending) return;
    setPending(id);
    try {
      const next = await api<FichaResponse>(path, { method: "PATCH", body: JSON.stringify(body) });
      setFicha(next);
      if (successMessage) notify(successMessage);
    } catch (reason) {
      setError(errorMessage(reason));
      notify(errorMessage(reason), "error");
      throw reason;
    } finally {
      setPending(null);
    }
  };
  const startWork = async () => {
    if (!startWorkItem) return;
    const item = startWorkItem;
    setStartWorkItem(null);
    await update(`/fichas/${fichaKey}/estado`, { estado: "En proceso" }, "estado-en-proceso", "Ficha marcada en proceso.");
    await update(`/fichas/${fichaKey}/trabajos/${item.id}/estado`, { estado: "Realizado" }, `item-${item.id}`, "Trabajo actualizado.");
  };
  const current = ficha.estado;
  const editBlockReason = ["Pendiente", "En proceso", "Entregada"].includes(current)
    ? plazoFicha(ficha, isAdministrator) : `La ficha está ${current}. No se puede editar en este estado.`;
  const vehicle = splitVehicleName(ficha.moto);
  const subtotalTrabajos = ficha.trabajos.filter((item) => item.estadoTrabajo !== "Cancelado").reduce((sum, item) => sum + item.subtotal, 0);
  const subtotalDespuesDescuento = Math.max(0, subtotalTrabajos - ficha.descuentoGlobal);
  const ivaValor = ficha.iva ? ficha.total - subtotalDespuesDescuento : 0;
  const repuestosActivos = linkedRepuestos.filter((pedido) => pedido.estado !== "Cancelado");
  const totalRepuestos = repuestosActivos.reduce((sum, pedido) => sum + pedido.totalVenta, 0);
  const totalRepuestosUsd = repuestosActivos.reduce((sum, pedido) => sum + (pedido.totalVentaUsd ?? 0), 0);
  const totalPresupuesto = ficha.total + totalRepuestos;
  const cuentas = calculateCurrencyTotals({ trabajos: ficha.trabajos, descuentoGlobal: ficha.descuentoGlobal, iva: ficha.iva, totalRepuestos, totalRepuestosUsd });
  // Los totales son los guardados, que son los que se cobran; el cálculo queda para el desglose.
  const totalesPorMoneda = cuentas && !ficha.cobroEnPesos && ficha.totalUsd !== undefined ? { ...cuentas, pesos: totalPresupuesto, dolares: ficha.totalUsd + totalRepuestosUsd } : cuentas;
  const saldoPendientePresupuesto = ficha.saldoPendiente + repuestosActivos.reduce((sum, pedido) => sum + pedido.saldoPendiente, 0);
  const trabajosPendientes = ficha.trabajos.some((item) => item.estadoTrabajo !== "Realizado" && item.estadoTrabajo !== "Cancelado");
  const trabajosParaMarcar = ficha.trabajos.filter((item) => item.estadoTrabajo === "Pendiente");
  const saldoPendienteUsd = (ficha.saldoPendienteUsd ?? 0) + repuestosActivos.reduce((sum, pedido) => sum + (pedido.saldoPendienteUsd ?? 0), 0);
  const entregaConSaldoPendiente = saldoPendientePresupuesto > 0 || saldoPendienteUsd > 0;
  const saveService = async () => {
    if (!serviceKm) return notify("Ingresá el kilometraje del service.", "error");
    if (serviceSaving) return;
    setServiceSaving(true);
    try {
      await api(`/motovehiculos/${ficha.motoId}/services`, {
        method: "POST",
        body: JSON.stringify({
          fichaId: ficha.id,
          kilometraje: parseIntegerInput(serviceKm),
          fecha: serviceDate || null,
          observaciones: serviceNotes || null,
        }),
      });
      setServiceOpen(false);
      setServiceKm("");
      setServiceDate("");
      setServiceNotes("");
      onOpenMoto(ficha.motoId, "services");
      notify("Service registrado.");
    } catch (reason) {
      setError(errorMessage(reason));
      notify(errorMessage(reason), "error");
    } finally {
      setServiceSaving(false);
    }
  };
  const locked = current === "Cancelada" || current === "Terminada" || current === "Entregada";
  const flowSteps: FichaStatus[] = ["Pendiente", "En proceso", "En revisión", "Terminada", "Entregada"];
  const currentStep = flowSteps.indexOf(current);
  const bottomActions: { key: string; label: string; className: string; onClick: () => void }[] = [];
  const actionPermission: Record<string, string> = { iniciar: "fichas.estado", revision: "fichas.estado", retroceder: "fichas.estado", cancelar: "fichas.estado", aprobar: "revision.aprobar", entregar: "fichas.entregar", service: "services.registrar" };
  const pushAction = (action: { key: string; label: string; className: string; onClick: () => void }) => { if (can(actionPermission[action.key] ?? "fichas.ver")) bottomActions.push(action); };
   if (current === "Pendiente")
     pushAction({ key: "iniciar", label: "Comenzar trabajo", className: "primary", onClick: () => void update(`/fichas/${ficha.id}/estado`, { estado: "En proceso" }, "estado-en-proceso", "Ficha marcada en proceso.") });
   else if (current === "En proceso")
     pushAction({ key: "revision", label: "Enviar a revisión", className: "primary", onClick: () => trabajosPendientes
       ? setActionNotice({ title: "Enviar a revisión", reason: "Todavía hay trabajos pendientes en esta ficha.", nextStep: "Marcá como realizados los trabajos completados. Cuando no queden pendientes, volvé a enviar la ficha a revisión." })
       : void update(`/fichas/${ficha.id}/estado`, { estado: "En revisión" }, "estado-revision", "Ficha enviada a revisión.") });
  else if (current === "En revisión")
    pushAction({ key: "aprobar", label: "Aprobar revisión", className: "primary", onClick: openDelivery });
  else if (current === "Terminada")
    pushAction({ key: "entregar", label: "Entregar moto", className: "primary", onClick: () => onConfirm({ title: entregaConSaldoPendiente ? "Entregar moto con saldo pendiente" : "Entregar moto", body: entregaConSaldoPendiente ? `La moto se entregará con un saldo pendiente de ${[saldoPendientePresupuesto > 0 ? paymentAmount(saldoPendientePresupuesto) : "", saldoPendienteUsd > 0 ? foreignMoney(saldoPendienteUsd) : ""].filter(Boolean).join(" y ")} entre la ficha y los repuestos activos. Podés registrar pagos después de la entrega.` : "La moto quedará entregada al cliente y se cerrará el circuito de Taller.", confirmLabel: entregaConSaldoPendiente ? "Entregar con saldo pendiente" : "Entregar moto", successMessage: entregaConSaldoPendiente ? "Moto entregada con saldo pendiente." : "Moto entregada al cliente.", variant: entregaConSaldoPendiente ? "danger" : "success", action: () => api<FichaResponse>(`/fichas/${ficha.id}/entregar`, { method: "POST" }).then(setFicha) }) });
   else if (current === "Entregada")
     pushAction({ key: "service", label: "Registrar service", className: "primary", onClick: () => { setServiceKm(ficha.kilometrajeIngreso != null ? String(ficha.kilometrajeIngreso) : ""); setServiceDate(todayInAr()); setServiceOpen(true); } });
   if (current === "En proceso" || current === "En revisión")
       pushAction({ key: "retroceder", label: "Volver un paso atrás", className: "secondary", onClick: () => onConfirm({ title: "Volver un paso atrás", body: `La ficha volverá de ${current} a ${current === "En revisión" ? "En proceso" : "Pendiente"}. El cambio quedará registrado en auditoría.`, confirmLabel: "Volver un paso atrás", successMessage: "Ficha retrocedida un paso.", action: () => update(`/fichas/${ficha.id}/estado`, { estado: current === "En revisión" ? "En proceso" : "Pendiente" }, "retroceder", "Ficha retrocedida un paso.") }) });
  if (current !== "Terminada" && current !== "Entregada" && current !== "Cancelada")
       pushAction({ key: "cancelar", label: "Cancelar ficha", className: "danger", onClick: () => onConfirm({ title: "Cancelar ficha", body: "La ficha quedará cancelada y la moto seguirá ingresada en el Taller. Si se va sin atenderse, después usá Sacar del Taller desde su perfil. El historial conserva el registro.", confirmLabel: "Cancelar ficha", successMessage: "Ficha cancelada.", action: () => api<FichaResponse>(`/fichas/${ficha.id}/estado`, { method: "PATCH", body: JSON.stringify({ estado: "Cancelada" }) }).then(setFicha) }) });
  const sacarDelTaller = () => {
    const aviso = motivoNoSacar({ estado: current }, can);
    if (aviso) return setActionNotice(aviso);
    onConfirm({ title: "Sacar la moto del Taller", body: `La moto ${ficha.patente} no se va a atender: la ficha ${ficha.numero} quedará Cancelada y la moto volverá a Disponible.`, confirmLabel: "Sacar del Taller", successMessage: "La moto salió del Taller.", action: () => api(`/motovehiculos/${ficha.motoId}/ingreso`, { method: "DELETE" }).then(load).catch((reason) => { setActionNotice(rechazoAlSacar(errorMessage(reason))); throw reason; }) });
  };
  bottomActions.push({ key: "sacar", label: "Sacar del Taller", className: motivoNoSacar({ estado: current }, can) ? "danger action-unavailable" : "danger", onClick: sacarDelTaller });
  bottomActions.push({ key: "eliminar", label: "Eliminar ficha", className: motivoNoEliminar(ficha, isAdministrator, can) ? "danger action-unavailable" : "danger", onClick: () => {
    const aviso = motivoNoEliminar(ficha, isAdministrator, can);
    if (aviso) return setActionNotice(aviso);
    const puedeEliminarPagos = can("pagos.anular") && can("pedidos.eliminar");
    onConfirm({ title: "Eliminar ficha cargada por error", body: `Vas a dar de baja la ficha ${ficha.numero} (${current}).${puedeEliminarPagos ? "" : " Los pagos registrados se conservan."}${current !== "Entregada" && current !== "Cancelada" ? " La moto volverá a Disponible." : ""} Podés recuperarla desde Perfil → Fichas.`, confirmLabel: "Eliminar ficha", successMessage: "Ficha eliminada correctamente.", options: puedeEliminarPagos ? opcionesEliminarFicha : undefined, action: (opcion) => api(`/fichas/${ficha.id}`, { method: "DELETE" }, parametrosEliminarFicha(opcion)).then(onBack) });
  } });
  const retentionNote = isAdministrator ? "Administración puede editar y eliminar sin límite de tiempo." : current !== "Entregada" ? "El plazo de 15 días para editar o eliminar empieza al marcar la entrega." : editBlockReason ?? (ficha.fechaCierre && `Podés editar o eliminar con el permiso correspondiente hasta el ${new Date(ficha.fechaCierre).toLocaleString("es-AR")}.`);
  return (
    <AviantoPage className="ficha-detail-page">
      <section className="ficha-record-hero" aria-label={`Ficha ${ficha.numero} de ${ficha.patente}`}>
        <div className="ficha-record-hero-meta">
          <button type="button" className="ficha-record-back" onClick={onBack}><ArrowLeft size={18} />{backLabel}</button>
          <span>{ficha.numero}</span>
        </div>
        <h1>{ficha.patente}</h1>
        <div className="ficha-record-vehicle" aria-label="Datos principales de la moto">
          <strong>{vehicle.make}</strong><strong>{vehicle.model}</strong><strong>{ficha.kilometrajeIngreso?.toLocaleString("es-AR") ?? "—"} km</strong>
        </div>
        <div className="ficha-record-status">
          <StatusBadge status={ficha.estado} />
          <StatusBadge status={ficha.estadoPago} />
        </div>
      </section>
      <ol className={`flow-steps${current === "Cancelada" ? " canceled" : ""}`} aria-label="Etapas de la ficha">
        {flowSteps.map((step) => {
          const index = flowSteps.indexOf(step);
          const done = current !== "Cancelada" && currentStep >= 0 && index < currentStep;
          const isCurrent = current !== "Cancelada" && index === currentStep;
          return (
            <li key={`${step}-${isCurrent ? "current" : done ? "done" : "pending"}`} className={`flow-step${isCurrent ? " current" : ""}${done ? " done" : ""}`} data-step={index + 1} aria-current={isCurrent ? "step" : undefined}>
              <span aria-hidden="true" data-step={index + 1}>{done ? <Check size={18} /> : index + 1}</span>
              <strong>{step}</strong>
            </li>
          );
        })}
        {current === "Cancelada" && (
          <li className="flow-step flow-step-end current" aria-current="step">
            <span aria-hidden="true"><X size={18} /></span>
            <strong>Cancelada</strong>
          </li>
        )}
      </ol>
      <StickyActionBar className="ficha-actions">
        {retentionNote && <p className="muted ficha-actions-note">{retentionNote}</p>}
        {bottomActions.filter((action) => action.className === "primary").map((action) => <button key={action.key} className={`button large primary${action.key === "aprobar" && (!revision || pendingControls.length > 0) ? " action-unavailable" : ""}`} disabled={Boolean(pending)} onClick={action.onClick}>{action.label}</button>)}
        {can("fichas.editar") && <button type="button" className={`ficha-icon-button ficha-edit-trigger${editBlockReason ? " action-unavailable" : ""}`} onClick={() => editBlockReason
          ? setActionNotice({ title: "Editar ficha", reason: editBlockReason, nextStep: "La ficha queda disponible para consulta. Abrí el detalle para revisar las acciones que permite su estado." })
          : onEdit()} aria-label="Editar ficha" title={editBlockReason ?? "Editar ficha"}><Edit3 size={18} aria-hidden="true" /></button>}
        <MoreActions actions={[...bottomActions.filter((action) => action.className !== "primary"), { key: "pdf", label: "Descargar PDF", className: "secondary", icon: <FileDown size={18} aria-hidden="true" />, onClick: () => void download(`/fichas/${ficha.id}/pdf`, `${ficha.numero}.pdf`).catch((reason) => notify(errorMessage(reason), "error")) }]} pending={Boolean(pending)} />
      </StickyActionBar>
      <div className="ficha-flow-sections">
        <section className="ficha-design-section" aria-label="Detalle de ficha">
          <AviantoPanelHeader title="Detalle de ficha" actions={isAdministrator && can("fichas.marcar_trabajos") ? <button type="button" className={`button secondary${locked || current === "En revisión" || !trabajosParaMarcar.length ? " action-unavailable" : ""}`} disabled={Boolean(pending) || bulkWorkSaving} onClick={() => locked || current === "En revisión"
            ? setActionNotice({ title: "Marcar todos realizados", reason: `La ficha está ${current} y no admite cambios en los trabajos.`, nextStep: "Consultá el estado de la ficha. El historial conserva los trabajos y sus estados." })
            : !trabajosParaMarcar.length
              ? setActionNotice({ title: "Marcar todos realizados", reason: "No hay trabajos pendientes para actualizar.", nextStep: "Si necesitás revisar un trabajo, consultá su estado actual en la lista." })
              : confirmMarkAllWorkDone()}><Check size={17} aria-hidden="true" />{bulkWorkSaving ? "Marcando trabajos…" : "Marcar todos realizados"}</button> : undefined} />
          <AviantoPanel className="ficha-design-card ficha-repair-panel">
            <div className="ficha-table-heading" role="rowgroup">
              <span aria-hidden="true"></span><span>Trabajos</span><span>Estado</span><span>Total</span>
            </div>
            <div className="avianto-panel-body">
              {current !== "En revisión" ? <div className="line-items-list detail-work-list" role="table" aria-label="Trabajos de la ficha">
                {ficha.trabajos.map((item) => (
                  <ItemRow
                    key={item.id}
                    item={item}
                    locked={locked}
                    canDelete={current === "En proceso"}
                    onDelete={() => onConfirm({ title: "Eliminar trabajo", body: "El trabajo se quitará de la ficha y la acción quedará registrada en auditoría.", confirmLabel: "Eliminar trabajo", successMessage: "Trabajo eliminado de la ficha.", action: () => api(`/fichas/${ficha.id}/trabajos/${item.id}`, { method: "DELETE" }).then(load) })}
                    onBlockedStateChange={() => setActionNotice({ title: "Cambiar estado del trabajo", reason: locked ? `La ficha está ${current} y sus trabajos están en modo consulta.` : "Este trabajo está Cancelado y no se puede reactivar desde la ficha.", nextStep: locked ? "Consultá el historial. Las fichas terminadas, entregadas o canceladas conservan sus trabajos sin edición." : "Conservá el motivo en el historial; si se necesita otra tarea, agregala como trabajo nuevo en una ficha habilitada." })}
                    onBlockedDelete={() => setActionNotice({ title: "Eliminar trabajo", reason: `Los trabajos solo se pueden eliminar cuando la ficha está En proceso. Ahora está ${current}.`, nextStep: "Si corresponde corregir el trabajo, consultá las acciones disponibles según el estado de la ficha." })}
                    onStartWork={() => current === "Pendiente" ? setStartWorkItem(item) : void update(`/fichas/${ficha.id}/trabajos/${item.id}/estado`, { estado: "Realizado" }, `item-${item.id}`, "Trabajo actualizado.")}
                    onState={(estado) => void update(`/fichas/${ficha.id}/trabajos/${item.id}/estado`, { estado }, `item-${item.id}`, "Trabajo actualizado.")}
                  />
                ))}
              </div> : <p className="ficha-table-note">Los trabajos se muestran en el estado registrado al preparar la revisión.</p>}
              <FichaTotalBar label="Total" value={fichaTotalText(ficha)} />
              <details className="ficha-disclosure">
                <summary><span>Observaciones</span><ChevronDown size={18} aria-hidden="true" /></summary>
                <p className="multiline">{ficha.observaciones?.trim() || "Sin observaciones registradas."}</p>
              </details>
              <OrderPhotos photos={ficha.fotos} onChange={() => void load()} />
            </div>
          </AviantoPanel>
        </section>

        <section className="ficha-design-section" aria-label="Detalle de pedidos">
          <AviantoPanelHeader
            title="Detalle de pedidos"
            actions={can("pedidos.crear") ? <button type="button" className={`ficha-icon-button is-primary ficha-new-order${locked ? " action-unavailable" : ""}`} aria-label="Nuevo pedido" title={locked ? "La ficha está cerrada para nuevos pedidos" : "Nuevo pedido"} onClick={() => locked
              ? setActionNotice({ title: "Nuevo pedido", reason: `La ficha está ${current} y no admite nuevos pedidos vinculados.`, nextStep: "Abrí el perfil de la moto para crear un pedido independiente.", actionLabel: "Abrir perfil de la moto", onAction: () => onOpenMoto(ficha.motoId) })
              : onNewRepuesto({ motoId: ficha.motoId, clienteId: ficha.clienteId, fichaId: ficha.id })}><Plus size={20} aria-hidden="true" /></button> : undefined}
          />
          <AviantoPanel className="ficha-design-card ficha-orders-panel">
            <div className="ficha-table-heading ficha-order-table-heading" role="rowgroup">
              <span>Pedidos</span><span>Estado</span><span>Precios</span>
            </div>
            <div className="avianto-panel-body">
              {linkedRepuestos.length ? <div className="summary-linked-orders">{linkedRepuestos.map((pedido) => (
                <article key={pedido.id} className={`summary-linked-order${pedido.estado === "Cancelado" ? " cancelled" : ""}`}>
                  <div className="summary-linked-order-head">
                    <strong>{pedido.numero}</strong>
                    <div className="summary-linked-order-status"><StatusBadge status={pedido.estado} /><StatusBadge status={pedido.estadoPago} /></div>
                    <button type="button" className="ficha-icon-button is-sm summary-linked-order-action" aria-label={`Abrir pedido ${pedido.numero}`} title="Abrir pedido" onClick={() => onOpenRepuesto(pedido.id)}><ExternalLink size={16} aria-hidden="true" /></button>
                  </div>
                  <small>{pedido.proveedor ? `Proveedor: ${pedido.proveedor}` : "Sin proveedor"}</small>
                  <div className="summary-order-items" role="table" aria-label={`Artículos del pedido ${pedido.numero}`}>
                    {pedido.items.map((item) => <div key={item.id} className={item.estado === "Cancelado" ? "cancelled" : ""} role="row"><span role="cell">{item.descripcion} · {Number(item.cantidad)} u.</span><span role="cell"><StatusBadge status={item.estado} /></span><strong role="cell">{montoEn(item.subtotalVenta, item.moneda)}</strong></div>)}
                  </div>
                  {pedido.observaciones && <small className="multiline">{pedido.observaciones}</small>}
                  <div className="summary-work-total"><span>Total pedido</span><strong>{pedido.estado === "Cancelado" ? "—" : pesosYDolares(pedido.totalVenta, pedido.totalVentaUsd)}</strong></div>
                  {pedido.estado !== "Cancelado" && <div className="summary-payment-amounts"><span>Cobrado <strong>{pesosYDolares(pedido.montoCobrado, pedido.montoCobradoUsd)}</strong></span><span>Saldo <strong>{pesosYDolares(pedido.saldoPendiente, pedido.saldoPendienteUsd)}</strong></span></div>}
                </article>
              ))}</div> : <p className="summary-empty">No hay pedidos vinculados a esta ficha.</p>}
              <FichaTotalBar label="Total" value={totalRepuestosUsd > 0 ? pesosYDolares(totalRepuestos, totalRepuestosUsd) : paymentAmount(totalRepuestos)} />
            </div>
          </AviantoPanel>
        </section>

        {/* En escritorio es la columna derecha; en celular no genera caja y las secciones siguen en fila. */}
        <div className="ficha-side-column">
        <section className="ficha-design-section ficha-budget-section" aria-label="Presupuesto">
          <AviantoPanelHeader title="Presupuesto" />
          <AviantoPanel className="ficha-design-card ficha-budget-card">
            <div className="avianto-panel-body">
              <BudgetTotals className="ficha-budget-total" totalPresupuesto={totalPresupuesto} totalesPorMoneda={totalesPorMoneda} />
              <details className="ficha-disclosure ficha-budget-disclosure">
                <summary><span>Desglose del presupuesto</span><ChevronDown size={18} aria-hidden="true" /></summary>
                <BudgetBreakdown
                  subtotalTrabajos={subtotalTrabajos}
                  totalRepuestos={totalRepuestos}
                  descuentoGlobal={ficha.descuentoGlobal}
                  iva={ivaValor}
                  totalPresupuesto={totalPresupuesto}
                  totalesPorMoneda={totalesPorMoneda}
                  showTotal={false}
                  showPaymentBalance={false}
                />
              </details>
            </div>
          </AviantoPanel>
        </section>

        {canCompleteClientData && <section className="ficha-design-section ficha-client-section" aria-label="Datos del cliente">
          <AviantoPanelHeader
            title="Datos del cliente"
            actions={clientInfo ? <button type="button" className="button secondary" disabled={clientInfoLoading} onClick={openClientDataEditor}>{clientInfo.documento && clientInfo.direccion && clientInfo.telefono ? "Editar datos" : "Completar datos"}</button> : undefined}
          />
          <AviantoPanel className="ficha-design-card client-data-panel">
            <div className="avianto-panel-body">
              {clientInfoLoading ? <LoadingState label="Cargando datos del cliente…" /> : clientInfoError ? <EmptyState title="No se pudieron cargar los datos del cliente" body={clientInfoError} action={<button type="button" className="button secondary" onClick={() => setClientInfoRefresh((value) => value + 1)}>Reintentar</button>} /> : clientInfo ? <dl className="record-detail client-data-grid">
                <div><dt>Nombre</dt><dd>{clientInfo.nombre || "Sin completar"}</dd></div>
                <div><dt>DNI</dt><dd>{clientInfo.documento || "Sin completar"}</dd></div>
                <div><dt>Teléfono</dt><dd>{clientInfo.telefono || "Sin completar"}</dd></div>
                <div><dt>Email</dt><dd>{clientInfo.email || "Sin completar"}</dd></div>
                <div><dt>Dirección</dt><dd>{clientInfo.direccion || "Sin completar"}</dd></div>
                <div><dt>Observaciones</dt><dd className="multiline">{clientInfo.observaciones || "Sin completar"}</dd></div>
              </dl> : <p className="summary-empty">Todavía no hay datos de cliente cargados.</p>}
            </div>
          </AviantoPanel>
        </section>}

        {ficha.cobroEnPesos && totalesPorMoneda && <p className="payment-notice">Esta ficha ya tenía pagos en pesos antes de separar los saldos, por eso se sigue cobrando entera en pesos: {paymentAmount(ficha.total)}, que incluye los trabajos en dólares a la cotización guardada en cada uno.</p>}
        <PaymentLedger
          resource="fichas"
          documentId={ficha.id}
          documentState={ficha.estado}
          estadoPago={ficha.estadoPago}
          total={ficha.total}
          montoCobrado={ficha.montoCobrado}
          saldoPendiente={ficha.saldoPendiente}
          totalUsd={ficha.totalUsd}
          montoCobradoUsd={ficha.montoCobradoUsd}
          saldoPendienteUsd={ficha.saldoPendienteUsd}
          onDocumentChange={load}
          notify={notify}
          presentation="ficha"
        />
        </div>

        {ficha.estado === "En revisión" && revision && (
          <section className="ficha-design-section" aria-label="Revisión de la ficha">
            <AviantoPanelHeader title="Revisión" description={revision.estado === "APROBADA" ? `Aprobada${revision.forzada ? " (forzada)" : ""}${revision.aprobadoAt ? ` · ${date(revision.aprobadoAt)}` : ""}` : "Controles pendientes"} actions={revision.estado !== "APROBADA" && isAdministrator && can("revision.controlar") ? <button type="button" className={`button secondary${revision.controles.every((control) => control.estado === "Revisado") ? " action-unavailable" : ""}`} disabled={Boolean(pending)} onClick={() => revision.controles.every((control) => control.estado === "Revisado")
              ? setActionNotice({ title: "Marcar todos revisados", reason: "Todos los controles ya están marcados como revisados.", nextStep: "Podés continuar con la aprobación de la revisión." })
              : void markAllControlsReviewed()}><Check size={17} />{pending === "marcar-todos-controles" ? "Marcando…" : "Marcar todos revisados"}</button> : undefined} />
            <AviantoPanel className="ficha-design-card revision-panel">
              <div className="ficha-table-heading ficha-review-table-heading"><span>Controles</span></div>
              {revision.estado !== "APROBADA" && (
                <div className="avianto-panel-body"><div className="line-items-list revision-control-list">
                  {revision.controles.map((control) => (
                    <div key={control.id} className="line-item revision-control">
                      <label className="revision-check"><input type="checkbox" aria-label={`Marcar ${control.control} como revisado`} checked={control.estado === "Revisado"} onChange={(event) => void updateControl(control.id, { estado: event.target.checked ? "Revisado" : "Pendiente", observacion: control.observacion ?? "" })} /></label>
                      <div className="revision-control-copy">
                        <strong>{control.control}</strong>
                        <span>{control.categorias}{control.obligatorio ? " · Obligatorio" : ""}</span>
                        <StatusBadge status={control.estado} />
                        {control.estado === "No aplica" && <small>No aplica</small>}
                        {control.observacion?.trim() ? <p className="revision-control-observation multiline">{control.observacion}</p> : null}
                      </div>
                      <button type="button" className="revision-note-trigger" onClick={() => openRevisionNote(control)}>{control.observacion ? "Editar observación" : "Agregar observación"}</button>
                    </div>
                  ))}
                </div></div>
              )}
            </AviantoPanel>
          </section>
        )}

      </div>
      <Dialog open={serviceOpen} title="Registrar service" onClose={() => setServiceOpen(false)} dirty={Boolean(serviceNotes)}>
        <form className="record-form" onSubmit={(event) => { event.preventDefault(); void saveService(); }}>
        <label>Kilometraje<input type="text" inputMode="numeric" value={integerInput(serviceKm)} onChange={(event) => setServiceKm(event.target.value)} required /></label>
          <label>Fecha<input type="date" value={serviceDate} onChange={(event) => setServiceDate(event.target.value)} /></label>
          <label>Observación<textarea value={serviceNotes} onChange={(event) => setServiceNotes(event.target.value)} placeholder="Ej: cambio de aceite y filtros" /></label>
          <div className="modal-actions"><button type="button" className="button secondary" onClick={() => setServiceOpen(false)}>Cancelar</button>{can("services.registrar") && <button className="button primary" disabled={serviceSaving}>{serviceSaving ? "Guardando..." : "Guardar"}</button>}</div>
        </form>
      </Dialog>
      <Dialog open={closeOpen} title="Aprobar revisión" onClose={() => setCloseOpen(false)} dirty={selectedServiceIds.length > 0}>
         <p>Seleccioná los services previos que quieras asociar a la ficha antes de continuar.</p>
        {priorServices.length > 0 && <section className="ficha-service-options"><h3>Services previos sin ficha</h3>{priorServices.map((service) => <label key={service.id} className="line-check"><input type="checkbox" checked={selectedServiceIds.includes(service.id)} onChange={(event) => setSelectedServiceIds((ids) => event.target.checked ? [...ids, service.id] : ids.filter((id) => id !== service.id))} /><span>{date(service.fecha)} · {service.kilometraje} km{service.observaciones ? ` · ${service.observaciones}` : ""}</span></label>)}</section>}
        {!priorServices.length && <p>No hay services previos para asociar.</p>}
        <div className="modal-actions">
          <button type="button" className="button secondary" onClick={() => setCloseOpen(false)}>Cancelar</button>
          {can("fichas.entregar") && <button type="button" className="button primary" disabled={Boolean(pending)} onClick={confirmDelivery}>Aprobar revisión</button>}
        </div>
      </Dialog>
      <Dialog open={revisionNoteControl !== null} title="Observación de revisión" onClose={closeRevisionNote} dirty={revisionNote !== (revisionNoteControl?.observacion ?? "")}>
        <form className="record-form" onSubmit={(event) => { event.preventDefault(); void saveRevisionNote(); }}>
          <p>Control: <strong>{revisionNoteControl?.control}</strong></p>
          <label>Observación<textarea value={revisionNote} onChange={(event) => setRevisionNote(event.target.value)} placeholder="Detalle opcional de la revisión" /></label>
          <div className="modal-actions"><button type="button" className="button secondary" disabled={revisionNoteSaving} onClick={closeRevisionNote}>Cancelar</button><button className="button primary" disabled={revisionNoteSaving}>{revisionNoteSaving ? "Guardando..." : "Guardar observación"}</button></div>
        </form>
      </Dialog>
      <ClientCompletionDialog clientId={ficha.clienteId} open={clientDialogOpen} onClose={() => setClientDialogOpen(false)} onSaved={(client) => { setClientInfo(client); setClientInfoError(null); notify("Datos del cliente actualizados."); }} />
      <ConfirmModal open={startWorkItem !== null} title="Iniciar trabajo" body="Esta ficha se marcará como En proceso si realizás un trabajo." confirmLabel="Marcar en proceso" variant="success" onClose={() => setStartWorkItem(null)} onConfirm={startWork} />
      <ActionNoticeDialog notice={actionNotice} onClose={() => setActionNotice(null)} />
    </AviantoPage>
  );
}

const REPORT_BLOCKS = [
  { key: "fichas", label: "Fichas (trabajos e IVA)" },
  { key: "repuestos", label: "Repuestos" },
  { key: "accesorios", label: "Accesorios" },
  { key: "sinFicha", label: "Pedidos sin ficha" },
] as const;
type ReportBlock = (typeof REPORT_BLOCKS)[number]["key"];
const monthLabel = (mes: string) => {
  const [year, month] = mes.split("-").map(Number);
  return new Date(year, month - 1, 1).toLocaleDateString("es-AR", { month: "long", year: "numeric" });
};
const monthSales = (month: BillingMonthResponse) => month.fichasTotal + month.repuestosVenta + month.accesoriosVenta + month.pedidosSinFichaVenta;
// Los dólares se informan aparte: nunca se suman a los pesos.
const monthSalesUsd = (month: BillingMonthResponse) => (month.fichasTotalUsd ?? 0) + (month.repuestosVentaUsd ?? 0) + (month.accesoriosVentaUsd ?? 0) + (month.pedidosSinFichaVentaUsd ?? 0);
const monthCostUsd = (month: BillingMonthResponse) => (month.repuestosCostoUsd ?? 0) + (month.accesoriosCostoUsd ?? 0) + (month.pedidosSinFichaCostoUsd ?? 0);
const usdFields = (fields: [string, number | undefined][]) => fields.filter(([, value]) => (value ?? 0) > 0).map(([label, value]) => ({ label: `${label} (US$)`, value: foreignMoney(value ?? 0) }));

export function ReportsView({ notify }: { notify: Notify }) {
  const [months, setMonths] = useState<BillingMonthResponse[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [visible, setVisible] = useState<Record<ReportBlock, boolean>>({ fichas: true, repuestos: true, accesorios: true, sinFicha: true });
  useEffect(() => {
    const controller = new AbortController();
    void api<BillingMonthResponse[]>("/reportes/facturacion", { signal: controller.signal })
      .then((rows) => { setMonths(rows); setLoadError(null); })
      .catch((reason) => { if (!controller.signal.aborted) { setLoadError(errorMessage(reason)); notify(errorMessage(reason), "error"); } });
    return () => controller.abort();
  }, [notify, reloadKey]);
  const totals = (months ?? []).reduce((sum, month) => ({
    facturacion: sum.facturacion + monthSales(month),
    costo: sum.costo + month.repuestosCosto + month.accesoriosCosto + month.pedidosSinFichaCosto,
    ganancia: sum.ganancia + month.repuestosGanancia + month.accesoriosGanancia + month.pedidosSinFichaVenta - month.pedidosSinFichaCosto,
    dolares: sum.dolares + monthSalesUsd(month),
    costoUsd: sum.costoUsd + monthCostUsd(month),
    ventaRepuestosUsd: sum.ventaRepuestosUsd + monthSalesUsd(month) - (month.fichasTotalUsd ?? 0),
  }), { facturacion: 0, costo: 0, ganancia: 0, dolares: 0, costoUsd: 0, ventaRepuestosUsd: 0 });
  const fieldsFor = (month: BillingMonthResponse) => [
    ...(visible.fichas ? [{ label: "Fichas", value: money(month.fichasTotal) }] : []),
    ...(visible.fichas ? usdFields([["Fichas", month.fichasTotalUsd]]) : []),
    ...(visible.repuestos ? [
      { label: "Repuestos · costo", value: money(month.repuestosCosto) },
      { label: "Repuestos · precio final", value: money(month.repuestosVenta) },
      { label: "Repuestos · ganancia", value: money(month.repuestosGanancia) },
      ...usdFields([["Repuestos · costo", month.repuestosCostoUsd], ["Repuestos · precio final", month.repuestosVentaUsd]]),
    ] : []),
    ...(visible.accesorios ? [
      { label: "Accesorios · costo", value: money(month.accesoriosCosto) },
      { label: "Accesorios · precio final", value: money(month.accesoriosVenta) },
      { label: "Accesorios · ganancia", value: money(month.accesoriosGanancia) },
      ...usdFields([["Accesorios · costo", month.accesoriosCostoUsd], ["Accesorios · precio final", month.accesoriosVentaUsd]]),
    ] : []),
    ...(visible.sinFicha ? [
      { label: "Sin ficha · costo", value: money(month.pedidosSinFichaCosto) },
      { label: "Sin ficha · precio final", value: money(month.pedidosSinFichaVenta) },
      ...usdFields([["Sin ficha · costo", month.pedidosSinFichaCostoUsd], ["Sin ficha · precio final", month.pedidosSinFichaVentaUsd]]),
    ] : []),
    { label: "Facturación del mes", value: money(monthSales(month)), wide: true },
    ...(monthSalesUsd(month) > 0 ? [{ label: "Facturación del mes en dólares", value: foreignMoney(monthSalesUsd(month)), wide: true }] : []),
  ];
  return <AviantoPage className="reports-page">
    <AviantoPageHeader title="Reportes" description="Facturación por mes, gasto y ganancia en repuestos, con total general." />
    {loadError ? <EmptyState title="No se pudieron cargar los reportes" body={loadError} action={<button className="button secondary" onClick={() => setReloadKey((key) => key + 1)}>Reintentar</button>} /> : !months ? <LoadingState label="Cargando reportes..." /> : <>
      <div className="metrics avianto-metrics">
        <Metric label="Facturación total" value={money(totals.facturacion)} tone="blue" detail="Fichas, repuestos y accesorios a precio final" />
        {totals.dolares > 0 && <Metric label="Facturación en dólares" value={foreignMoney(totals.dolares)} tone="blue" detail="Trabajos, repuestos y accesorios en dólares" />}
        {totals.costoUsd > 0 && <Metric label="Gasto en repuestos en dólares" value={foreignMoney(totals.costoUsd)} tone="blue" detail="Precio de costo de los ítems en dólares" />}
        {totals.costoUsd > 0 && <Metric label="Ganancia en repuestos en dólares" value={foreignMoney(totals.ventaRepuestosUsd - totals.costoUsd)} tone="green" detail="Ítems en dólares" />}
        <Metric label="Gasto en repuestos" value={money(totals.costo)} tone="blue" detail="Precio de costo de todos los pedidos" />
        <Metric label="Ganancia en repuestos" value={money(totals.ganancia)} tone="green" detail={`Recargo del ${GANANCIA_REPUESTOS_PCT}% sobre el costo`} />
      </div>
      <fieldset className="report-toggles">
        <legend>Mostrar desglose</legend>
        {REPORT_BLOCKS.map((block) => <label key={block.key} className="report-toggle">
          <input type="checkbox" checked={visible[block.key]} onChange={(event) => setVisible((all) => ({ ...all, [block.key]: event.target.checked }))} />
          <span>{block.label}</span>
        </label>)}
      </fieldset>
      <AviantoPanel className="record-list-panel reports-panel">
        <div className="panel-head"><div><h2>Facturación por mes</h2><p>Las fichas se agrupan por fecha de ingreso; los pedidos sin ficha, por fecha del pedido.</p></div></div>
        {months.length ? <AviantoRecordList label="Facturación por mes" records={months.map((month) => ({ id: month.mes, title: monthLabel(month.mes), fields: fieldsFor(month) }))} /> : <EmptyState title="Todavía no hay facturación" body="Los reportes se completan cuando haya fichas o pedidos de repuestos registrados." />}
      </AviantoPanel>
    </>}
  </AviantoPage>;
}

export function ServicesView({ onOpenMoto, notify }: { onOpenMoto: (id: string) => void; notify: Notify }) {
  const [rows, setRows] = useState<NextServiceResponse[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("Todos");
  useEffect(() => {
    const controller = new AbortController();
    void api<NextServiceResponse[]>("/services/proximos", { signal: controller.signal })
      .then((next) => { setRows(next); setLoadError(null); })
      .catch((reason) => { if (!controller.signal.aborted) { setLoadError(errorMessage(reason)); notify(errorMessage(reason), "error"); } });
    return () => controller.abort();
  }, [notify, reloadKey]);
  const overdue = rows?.filter(serviceDue) ?? [];
  const withoutRef = rows?.filter((row) => row.sinReferencia && !serviceDue(row)) ?? [];
  const upcoming = rows?.filter((row) => !row.sinReferencia && !serviceDue(row)) ?? [];
  const stateFor = (row: NextServiceResponse) => serviceDue(row) ? "Atrasado" : row.sinReferencia ? "Sin services" : "Al día";
  const visible = (rows ?? []).filter((row) => matchesSearchText(`${row.patente} ${row.moto} ${row.cliente}`, query) && (filter === "Todos" || stateFor(row) === filter))
    .sort((a, b) => Number(serviceDue(b)) - Number(serviceDue(a)));
  const descargarAviso = (row: NextServiceResponse) => void descargarAvisoService(row)
    .then(() => notify(`Aviso de ${row.patente} descargado.`))
    .catch((reason) => notify(errorMessage(reason), "error"));
  return <AviantoPage className="services-page">
    <AviantoPageHeader title="Services" description="Próximos vencimientos, kilometraje y mantenimiento de cada moto." />
    {rows && !loadError && <div className="metrics avianto-metrics">
      <Metric label="Atrasados" value={String(overdue.length)} tone="danger" detail="Llegaron a la fecha o al kilometraje" />
      <Metric label="Al día" value={String(upcoming.length)} tone="green" detail="Con el próximo service programado" />
      <Metric label="Sin services" value={String(withoutRef.length)} tone="neutral" detail="Sin un mantenimiento de referencia" />
    </div>}
    <AviantoPanel className="record-list-panel services-record-list-panel">
      <div className="panel-head"><div><h2>Planificación de services</h2><p>Consultá el próximo mantenimiento o abrí el perfil para registrar uno.</p></div></div>
      <FilterBar primary={<SearchBox value={query} onChange={setQuery} placeholder="Patente, moto o cliente" />} activeCount={filter !== "Todos" ? 1 : 0}>
        <SelectField value={filter} onChange={setFilter} options={[{ value: "Todos", label: "Todos los estados" }, { value: "Atrasado", label: "Atrasados" }, { value: "Al día", label: "Al día" }, { value: "Sin services", label: "Sin services" }]} icon={Filter} ariaLabel="Filtrar services por estado" />
      </FilterBar>
      {loadError ? <EmptyState title="No se pudieron cargar los services" body={loadError} action={<button className="button secondary" onClick={() => setReloadKey((key) => key + 1)}>Reintentar</button>} /> : !rows ? <LoadingState label="Cargando services..." /> : visible.length ? <AviantoRecordList label="Planificación de services" records={visible.map((row) => ({
        id: row.motoId, title: row.patente, fields: [
          { label: "Moto", value: row.moto, wide: true },
          { label: "Cliente", value: row.cliente ?? "Sin propietario", wide: true },
          { label: "KM actual", value: row.kilometraje != null ? `${row.kilometraje.toLocaleString("es-AR")} km` : "—" },
          { label: "Último service", value: row.kmUltimoService != null ? `${row.kmUltimoService.toLocaleString("es-AR")} km` : "Sin registro" },
          { label: "Próximo service", value: <>{row.proximKm != null ? `${row.proximKm.toLocaleString("es-AR")} km` : "Sin referencia"}{row.proximaFecha && <small>{date(row.proximaFecha)}</small>}{!row.sinReferencia && !row.atrasadoKm && row.kmFaltan != null && <small>Faltan {row.kmFaltan.toLocaleString("es-AR")} km</small>}</> },
          { label: "Estado", value: <StatusBadge status={stateFor(row)} /> },
        ], actions: <>
          {serviceDue(row) && <button type="button" className="text-button" onClick={() => descargarAviso(row)} aria-label={`Descargar aviso de ${row.patente}`}><Download size={17} aria-hidden="true" />Descargar aviso</button>}
          <button type="button" className="text-button" onClick={() => onOpenMoto(row.motoId)}>Abrir perfil</button>
        </>,
      }))} /> : <EmptyState title="No hay services para mostrar" body="Probá con otra búsqueda o cambiá el estado seleccionado." />}
    </AviantoPanel>
  </AviantoPage>;
}
