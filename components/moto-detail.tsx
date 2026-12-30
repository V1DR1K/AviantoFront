"use client";

import { Fragment, useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { usePermission } from "./permissions-context";
import { ArrowDownUp, ArrowRightLeft, Camera, Eye, FileText, Filter, LogIn, Menu, Pencil, Plus, RotateCcw, Settings2, Trash2, Undo2 } from "lucide-react";
import { api } from "../lib/api";
import { integerInput, parseIntegerInput, pesosYDolares } from "../lib/format";
import { fichaTotalText } from "./budget-breakdown";
import { formatDateInAr, formatDateShortInAr, todayInAr } from "../lib/dates";
import { AbmFormModal, type AbmField } from "./modal/abm-form-modal";
import { ClientCompletionDialog } from "./client-completion-dialog";
import { motivoNoSacar, rechazoAlSacar, WorkshopIntakeRemovalDialog } from "./workshop-intake-removal-dialog";
import type {
  ClientCompletionResponse,
  ClienteResponse,
  FichaResponse,
  MarcaMotoResponse,
  MotovehiculoResponse,
  NextServiceResponse,
  PageResponse,
  PagoStatus,
  RepuestoResponse,
  RepuestoState,
  ServiceResponse,
  TransferResponse,
  VentaFichaResponse,
} from "../lib/types";
import { ConfirmModal, Dialog, EmptyState, FilterBar, LoadingState, Pagination, SelectField, StatusBadge, ActionNoticeDialog, type ActionNotice, type Notify } from "./ui";
import { AviantoPanel } from "./avianto-layout";
import { AviantoRecordList } from "./avianto-records";
import { AviantoTabs, ServiceCard, VehicleField } from "./avianto-mobile";
import { VehicleImage } from "./vehicle-image";
import { prepareVehicleImage, removeVehicleImage, saveVehicleImage, vehicleImageUrl } from "../lib/vehicle-image";

const date = formatDateInAr;
const errorMessage = (reason: unknown) => reason instanceof Error ? reason.message : "No fue posible cargar la información.";
const fichaStates = ["Pendiente", "En proceso", "En revisión", "Terminada", "Entregada", "Cancelada", "Eliminadas"] as const;
const pagoStates: PagoStatus[] = ["No pagado", "Parcial", "Pagado"];
const repuestoStates: RepuestoState[] = ["En curso", "Completado", "Cancelado"];
type ProfileActionKind = "create" | "edit" | "view" | "settings" | "delete";
type ProfileSectionAction = {
  label: string;
  icon: ReactNode;
  kind: ProfileActionKind;
  onClick: () => void;
  disabled?: boolean;
  busy?: boolean;
  className?: string;
};

const profileActionOrder: Record<ProfileActionKind, number> = {
  create: 0,
  edit: 1,
  settings: 2,
  view: 3,
  delete: 4,
};

function ProfileSectionActions({ title, actions, toolbar = false }: { title: string; actions: ProfileSectionAction[]; toolbar?: boolean }) {
  const popoverId = `moto-profile-actions-${useId().replace(/:/g, "")}`;
  const popoverRef = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const orderedActions = toolbar ? actions : [...actions].sort((left, right) => profileActionOrder[left.kind] - profileActionOrder[right.kind]);

  if (!orderedActions.length) return null;

  // En las pestañas los botones van a la vista; el menú «Acciones» queda solo para el encabezado del perfil.
  if (!toolbar) {
    return (
      <div className="moto-profile-section-actions">
        {orderedActions.map((action) => (
          <button key={`${action.kind}-${action.label}`} type="button" className={`button secondary moto-profile-section-action is-${action.kind} ${action.className ?? ""}`} onClick={action.onClick} disabled={action.disabled} aria-busy={action.busy || undefined}>
            {action.icon}{action.label}
          </button>
        ))}
      </div>
    );
  }

  return (
    <div className="moto-profile-section-actions moto-profile-toolbar-menu">
      <div className="moto-profile-actions-shell">
        <button
          type="button"
          className="button secondary moto-profile-actions-trigger"
          aria-label={`Acciones de ${title}`}
          aria-controls={popoverId}
          aria-expanded={expanded}
          popoverTarget={popoverId}
        >
          <Menu size={19} aria-hidden="true" />
          <span>Acciones</span>
        </button>
        <div
          ref={popoverRef}
          id={popoverId}
          popover="auto"
          className="moto-profile-actions-popover"
          role="group"
          aria-label={`Acciones disponibles para ${title}`}
          onToggle={(event) => setExpanded(event.currentTarget.matches(":popover-open"))}
        >
          <div className="moto-profile-actions-list">
            {orderedActions.map((action, index) => (
              <Fragment key={`${action.kind}-${action.label}`}>
                {action.kind === "delete" && index > 0 && <hr className="moto-profile-actions-separator" aria-hidden="true" />}
                <button
                  type="button"
                  className={`moto-profile-menu-action is-${action.kind} ${action.className ?? ""}`}
                  onClick={() => {
                    if (popoverRef.current?.matches(":popover-open")) popoverRef.current.hidePopover();
                    action.onClick();
                  }}
                  disabled={action.disabled}
                  aria-busy={action.busy || undefined}
                >
                  {action.icon}{action.label}
                </button>
              </Fragment>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function ProfileSectionHeading({ title, actions, className = "" }: { title: string; actions: ProfileSectionAction[]; className?: string }) {
  return (
    <header className={`moto-profile-section-heading ${className}`}>
      <h2 className="moto-section-title">{title}</h2>
      <ProfileSectionActions title={title} actions={actions} />
    </header>
  );
}

const clientProfileFields: AbmField[] = [
  { key: "nombre", label: "Nombre y apellido / razón social", required: true },
  { key: "documento", label: "DNI", required: true },
  { key: "telefono", label: "Teléfono", type: "tel" },
  { key: "email", label: "Email", type: "email" },
  { key: "direccion", label: "Dirección" },
  { key: "observaciones", label: "Observaciones", type: "textarea", wide: true },
];

export function MotoDetail({
  id,
  initialTab,
  onBack,
  backLabel = "Volver a perfiles",
  onOpenFicha,
  onOpenSale,
  onOpenRepuesto,
  onNewFicha,
  onNewRepuesto,
  onIntake,
  notify,
}: {
  id: string;
  initialTab?: "general" | "client" | "services" | "fichas" | "repuestos" | "venta";
  onBack: () => void;
  backLabel?: string;
  onOpenFicha: (ficha: FichaResponse) => void;
  onOpenSale: (id: string) => void;
  onOpenRepuesto: (repuesto: RepuestoResponse) => void;
  onNewFicha: (prefill: { motoId: string; clienteId?: string | null }) => void;
  onNewRepuesto: (prefill: { motoId: string; clienteId?: string | null; fichaId?: string }) => void;
  onIntake: (plate?: string) => void;
  notify: Notify;
}) {
  const can = usePermission();
  const [tab, setTab] = useState<"general" | "client" | "services" | "fichas" | "repuestos" | "venta">(initialTab ?? "general");
  const [moto, setMoto] = useState<MotovehiculoResponse | null>(null);
  const [client, setClient] = useState<ClienteResponse | null>(null);
  const [brands, setBrands] = useState<MarcaMotoResponse[]>([]);
  const [profileEditorOpen, setProfileEditorOpen] = useState(false);
  const [profileEditorLoading, setProfileEditorLoading] = useState(false);
  const [clientEditorOpen, setClientEditorOpen] = useState(false);
  const [clientEditorLoading, setClientEditorLoading] = useState(false);
  const [clientCompletionOpen, setClientCompletionOpen] = useState(false);
  const [transfers, setTransfers] = useState<TransferResponse[]>([]);
  const [services, setServices] = useState<PageResponse<ServiceResponse> | null>(null);
  const [nextService, setNextService] = useState<NextServiceResponse | null>(null);
  const [fichas, setFichas] = useState<PageResponse<FichaResponse> | null>(null);
  const [repuestos, setRepuestos] = useState<PageResponse<RepuestoResponse> | null>(null);
  const [saleFicha, setSaleFicha] = useState<VentaFichaResponse | null>(null);
  const [panelErrors, setPanelErrors] = useState<Record<string, string>>({});
  const [serviceDesde, setServiceDesde] = useState("");
  const [serviceHasta, setServiceHasta] = useState("");
  const [serviceSort, setServiceSort] = useState("fecha");
  const [serviceDirection, setServiceDirection] = useState<"ASC" | "DESC">("DESC");
  const [servicePage, setServicePage] = useState(1);
  const [fichaDesde, setFichaDesde] = useState("");
  const [fichaHasta, setFichaHasta] = useState("");
  const [fichaEstado, setFichaEstado] = useState("");
  const [fichaPago, setFichaPago] = useState("");
  const [fichaSort, setFichaSort] = useState("fechaIngreso");
  const [fichaDirection, setFichaDirection] = useState<"ASC" | "DESC">("DESC");
  const [fichaPage, setFichaPage] = useState(1);
  const [restoringFichaId, setRestoringFichaId] = useState<string | null>(null);
  const [repuestoDesde, setRepuestoDesde] = useState("");
  const [repuestoHasta, setRepuestoHasta] = useState("");
  const [repuestoEstado, setRepuestoEstado] = useState("");
  const [repuestoPago, setRepuestoPago] = useState("");
  const [repuestoSort, setRepuestoSort] = useState("fecha");
  const [repuestoDirection, setRepuestoDirection] = useState<"ASC" | "DESC">("DESC");
  const [repuestoPage, setRepuestoPage] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [serviceOpen, setServiceOpen] = useState(false);
  const [serviceEditing, setServiceEditing] = useState<ServiceResponse | null>(null);
  const [serviceKm, setServiceKm] = useState("");
  const [serviceDate, setServiceDate] = useState("");
  const [serviceNotes, setServiceNotes] = useState("");
  const [serviceSaving, setServiceSaving] = useState(false);
  const [configOpen, setConfigOpen] = useState(false);
  const [configKm, setConfigKm] = useState("");
  const [configMonths, setConfigMonths] = useState("");
  const [configNotes, setConfigNotes] = useState("");
  const [configProximaFecha, setConfigProximaFecha] = useState("");
  const [configSaving, setConfigSaving] = useState(false);
  const [circuitTarget, setCircuitTarget] = useState<"TALLER" | "VENTA" | null>(null);
  const [circuitReason, setCircuitReason] = useState("");
  const [circuitSaving, setCircuitSaving] = useState(false);
  const [intakeToRemove, setIntakeToRemove] = useState<MotovehiculoResponse | null>(null);
  const [actionNotice, setActionNotice] = useState<ActionNotice | null>(null);
  const [intakeRemovalSaving, setIntakeRemovalSaving] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  // Subida optimista: mientras se procesa y se guarda la foto se muestra la vista previa local.
  // Si el guardado falla, el estado se descarta y vuelve a verse la foto anterior (rollback).
  const [photoPending, setPhotoPending] = useState<{ stage: "procesando" | "subiendo"; previewUrl: string | null } | null>(null);
  const [photoRemoving, setPhotoRemoving] = useState(false);
  const photoInput = useRef<HTMLInputElement>(null);

  const load = useCallback((signal?: AbortSignal) =>
    void api<MotovehiculoResponse>(`/motovehiculos/${id}`, { signal })
      .then((next) => { setMoto(next); if (next.propietarioId) void api<ClienteResponse>(`/clientes/${next.propietarioId}`, { signal }).then(setClient).catch(() => { if (!signal?.aborted) setClient(null); }); })
       .catch((reason) => { if (!signal?.aborted) { setError(errorMessage(reason)); notify(errorMessage(reason), "error"); } }), [id, notify]);
  const panelError = (key: string, reason: unknown) => setPanelErrors((current) => ({ ...current, [key]: errorMessage(reason) }));
  const loadServices = useCallback((signal?: AbortSignal) => void api<PageResponse<ServiceResponse>>(`/motovehiculos/${id}/services/historial`, { signal }, { fechaDesde: serviceDesde || undefined, fechaHasta: serviceHasta || undefined, page: servicePage - 1, size: 10, sortBy: serviceSort, direction: serviceDirection }).then((value) => { setServices(value); setPanelErrors((current) => ({ ...current, services: "" })); }).catch((reason) => { if (!signal?.aborted) panelError("services", reason); }), [id, serviceDesde, serviceHasta, servicePage, serviceSort, serviceDirection]);
  const loadFichas = useCallback((signal?: AbortSignal) => void api<PageResponse<FichaResponse>>("/fichas", { signal }, { motoId: id, fechaDesde: fichaDesde || undefined, fechaHasta: fichaHasta || undefined, estado: fichaEstado || undefined, estadoPago: fichaPago || undefined, page: fichaPage - 1, size: 10, sortBy: fichaSort, direction: fichaDirection }).then((value) => { setFichas(value); setPanelErrors((current) => ({ ...current, fichas: "" })); }).catch((reason) => { if (!signal?.aborted) panelError("fichas", reason); }), [id, fichaDesde, fichaHasta, fichaEstado, fichaPago, fichaPage, fichaSort, fichaDirection]);
  const restoreFicha = useCallback(async (ficha: FichaResponse) => {
    if (restoringFichaId) return;
    setRestoringFichaId(ficha.id);
    try {
      await api<void>(`/fichas/${ficha.id}/restaurar`, { method: "POST" });
      notify(`Ficha ${ficha.numero} restaurada.`);
      loadFichas();
    } catch (reason) {
      notify(errorMessage(reason), "error");
    } finally {
      setRestoringFichaId(null);
    }
  }, [loadFichas, notify, restoringFichaId]);
  const loadRepuestos = useCallback((signal?: AbortSignal) => void api<PageResponse<RepuestoResponse>>("/repuestos", { signal }, { motoId: id, fechaDesde: repuestoDesde || undefined, fechaHasta: repuestoHasta || undefined, estado: repuestoEstado || undefined, estadoPago: repuestoPago || undefined, page: repuestoPage - 1, size: 10, sortBy: repuestoSort, direction: repuestoDirection }).then((value) => { setRepuestos(value); setPanelErrors((current) => ({ ...current, repuestos: "" })); }).catch((reason) => { if (!signal?.aborted) panelError("repuestos", reason); }), [id, repuestoDesde, repuestoHasta, repuestoEstado, repuestoPago, repuestoPage, repuestoSort, repuestoDirection]);
  const loadNext = useCallback((signal?: AbortSignal) => void api<NextServiceResponse[]>("/services/proximos", { signal }).then((list) => { setNextService(list.find((next) => next.motoId === id) ?? null); setPanelErrors((current) => ({ ...current, next: "" })); }).catch((reason) => { if (!signal?.aborted) panelError("next", reason); }), [id]);
  useEffect(() => { const controller = new AbortController(); load(controller.signal); return () => controller.abort(); }, [load]);
  useEffect(() => { const controller = new AbortController(); loadServices(controller.signal); return () => controller.abort(); }, [loadServices]);
  useEffect(() => { const controller = new AbortController(); loadFichas(controller.signal); return () => controller.abort(); }, [loadFichas]);
  useEffect(() => { const controller = new AbortController(); loadRepuestos(controller.signal); return () => controller.abort(); }, [loadRepuestos]);
  useEffect(() => {
    const controller = new AbortController();
    loadNext(controller.signal);
    void api<TransferResponse[]>(`/motovehiculos/${id}/transferencias`, { signal: controller.signal }).then(setTransfers).catch(() => undefined);
    return () => controller.abort();
  }, [id, loadNext]);
  useEffect(() => {
    if (moto?.seccion !== "Venta") return;
    const controller = new AbortController();
    void api<VentaFichaResponse>(`/motovehiculos/${id}/venta`, { signal: controller.signal }).then(setSaleFicha).catch(() => { if (!controller.signal.aborted) setSaleFicha(null); });
    return () => controller.abort();
  }, [id, moto?.seccion]);

  const openProfileEditor = async () => {
    if (!moto || !can("motos.editar") || profileEditorLoading) return;
    setProfileEditorLoading(true);
    try {
      const availableBrands = brands.length
        ? brands
        : can("marcas.ver")
          ? await api<MarcaMotoResponse[]>("/configuracion/marcas-moto")
          : [{ id: moto.marcaId, nombre: moto.marca, activo: true }];
      const selectableBrands = availableBrands.filter((brand) => brand.activo || brand.id === moto.marcaId);
      if (!selectableBrands.some((brand) => brand.id === moto.marcaId)) {
        notify("No se encontró la marca actual de esta moto. Revisá el catálogo de marcas y volvé a intentar.", "error");
        return;
      }
      setBrands(selectableBrands);
      setProfileEditorOpen(true);
    } catch (reason) {
      notify(errorMessage(reason), "error");
    } finally {
      setProfileEditorLoading(false);
    }
  };

  const saveMotoProfile = async (values: Record<string, string>) => {
    if (!moto || !can("motos.editar")) return;
    const updated = await api<MotovehiculoResponse>(`/motovehiculos/${id}`, {
      method: "PUT",
      body: JSON.stringify({
        ...values,
        clienteId: values.propietarioId,
        anio: values.anio ? parseIntegerInput(values.anio) : null,
        kilometraje: values.kilometraje ? parseIntegerInput(values.kilometraje) : null,
      }),
    });
    setMoto(updated);
    setProfileEditorOpen(false);
    if (updated.propietarioId !== moto.propietarioId) {
      // El dueño corregido también cambia en el cliente, las fichas y los pedidos de la moto.
      setClient(null);
      load();
      loadFichas();
      loadRepuestos();
      loadNext();
    }
    notify("Perfil actualizado.");
  };

  const openClientEditor = async () => {
    if (!moto?.propietarioId || !can("clientes.ver") || !can("clientes.editar") || clientEditorLoading) return;
    setClientEditorLoading(true);
    try {
      const currentClient = client?.id === moto.propietarioId
        ? client
        : await api<ClienteResponse>(`/clientes/${moto.propietarioId}`);
      setClient(currentClient);
      setClientEditorOpen(true);
    } catch (reason) {
      notify(errorMessage(reason), "error");
    } finally {
      setClientEditorLoading(false);
    }
  };

  const saveClientProfile = async (values: Record<string, string>) => {
    if (!client || !can("clientes.editar")) return;
    const updated = await api<ClienteResponse>(`/clientes/${client.id}`, {
      method: "PUT",
      body: JSON.stringify(values),
    });
    setClient(updated);
    setMoto((current) => current ? { ...current, propietario: updated.nombre } : current);
    setClientEditorOpen(false);
    notify("Cliente actualizado.");
  };

  const uploadPhoto = async (file: File | undefined) => {
    if (!file || photoBusy) return;
    setPhotoBusy(true);
    setPhotoPending({ stage: "procesando", previewUrl: null });
    let previewUrl: string | null = null;
    try {
      const image = await prepareVehicleImage(file);
      previewUrl = URL.createObjectURL(image.completaBlob);
      setPhotoPending({ stage: "subiendo", previewUrl });
      await saveVehicleImage(id, image);
      const updated = await api<MotovehiculoResponse>(`/motovehiculos/${id}`);
      setMoto(updated);
      // Se descarga la foto nueva antes de quitar la vista previa, para que no parpadee la anterior.
      if (updated.imagenActualizadaAt) await vehicleImageUrl(id, "completa", updated.imagenActualizadaAt).catch(() => undefined);
      notify("Foto de la moto guardada.");
    } catch (reason) {
      notify(errorMessage(reason), "error");
    } finally {
      setPhotoPending(null);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPhotoBusy(false);
      if (photoInput.current) photoInput.current.value = "";
    }
  };
  const removePhoto = async () => {
    setPhotoRemoving(false);
    try {
      await removeVehicleImage(id);
      notify("Foto de la moto quitada.");
      load();
    } catch (reason) {
      notify(errorMessage(reason), "error");
    }
  };

  const openNewService = () => {
    setServiceEditing(null);
    setServiceKm(moto?.kilometraje != null ? String(moto.kilometraje) : "");
    setServiceDate(todayInAr());
    setServiceNotes("");
    setServiceOpen(true);
  };
  const openEditService = (service: ServiceResponse) => {
    setServiceEditing(service);
    setServiceKm(String(service.kilometraje));
    setServiceDate(service.fecha);
    setServiceNotes(service.observaciones ?? "");
    setServiceOpen(true);
  };
  const closeService = () => {
    setServiceOpen(false);
    setServiceEditing(null);
  };
  const serviceDirty = serviceEditing
    ? serviceKm !== String(serviceEditing.kilometraje) || serviceDate !== serviceEditing.fecha || serviceNotes !== (serviceEditing.observaciones ?? "")
    : Boolean(serviceNotes);

  const configDirty = configKm !== String(moto?.kmServicePeriodo ?? "")
    || configMonths !== String(moto?.mesesServicePeriodo ?? "")
    || configProximaFecha !== (moto?.proximoServiceFecha ?? "")
    || configNotes !== (moto?.serviceObservaciones ?? "");

  const saveService = async () => {
    if (!serviceKm) return notify("Ingresá el kilometraje del service.", "error");
    if (serviceSaving) return;
    setServiceSaving(true);
    const body = JSON.stringify({ kilometraje: parseIntegerInput(serviceKm), fecha: serviceDate || null, observaciones: serviceNotes || null });
    try {
      if (serviceEditing) {
        await api<ServiceResponse>(`/motovehiculos/${id}/services/${serviceEditing.id}`, { method: "PUT", body });
      } else {
        await api<ServiceResponse>(`/motovehiculos/${id}/services`, { method: "POST", body });
      }
      loadServices();
      void api<MotovehiculoResponse>(`/motovehiculos/${id}`).then(setMoto);
      loadNext();
      closeService();
      setServiceKm("");
      setServiceDate("");
      setServiceNotes("");
      notify(serviceEditing ? "Service actualizado." : "Service registrado.");
    } catch (reason) { notify(errorMessage(reason), "error"); } finally { setServiceSaving(false); }
  };

  const saveConfig = async () => {
    if (configSaving) return;
    setConfigSaving(true);
    try {
      const next = await api<MotovehiculoResponse>(`/motovehiculos/${id}/config-service`, {
        method: "PATCH",
        body: JSON.stringify({
          kmServicePeriodo: configKm ? parseIntegerInput(configKm) : null,
          mesesServicePeriodo: configMonths ? parseIntegerInput(configMonths) : null,
          serviceObservaciones: configNotes || null,
          proximoServiceFecha: configProximaFecha || null,
        }),
      });
      setMoto(next);
      loadNext();
      setConfigOpen(false);
      notify("Configuración de service guardada.");
    } catch (reason) { notify(errorMessage(reason), "error"); } finally { setConfigSaving(false); }
  };

  const openConfig = () => {
    setConfigKm(moto?.kmServicePeriodo != null ? String(moto.kmServicePeriodo) : "");
    setConfigMonths(moto?.mesesServicePeriodo != null ? String(moto.mesesServicePeriodo) : "");
    setConfigNotes(moto?.serviceObservaciones ?? "");
    setConfigProximaFecha(moto?.proximoServiceFecha ?? "");
    setConfigOpen(true);
  };
  const openCircuitChange = () => {
    if (!moto) return;
    setCircuitTarget(moto.seccion === "Venta" ? "TALLER" : "VENTA");
    setCircuitReason("");
  };
  const saveCircuitChange = async () => {
    if (!circuitTarget || !circuitReason.trim() || circuitSaving) return;
    setCircuitSaving(true);
    try {
      const next = await api<MotovehiculoResponse>(`/motovehiculos/${id}/circuito`, {
        method: "PATCH",
        body: JSON.stringify({ seccion: circuitTarget, motivo: circuitReason.trim() }),
      });
      setMoto(next);
      setCircuitTarget(null);
      setCircuitReason("");
      setTab("general");
      notify(circuitTarget === "TALLER" ? "La moto volvió al circuito Taller." : "La moto pasó al circuito Ventas.");
    } catch (reason) {
      notify(errorMessage(reason), "error");
    } finally {
      setCircuitSaving(false);
    }
  };
  const removeIntakeFromWorkshop = async (target: MotovehiculoResponse) => {
    if (intakeRemovalSaving) return;
    setIntakeRemovalSaving(true);
    try {
      const next = await api<MotovehiculoResponse>(`/motovehiculos/${target.id}/ingreso`, { method: "DELETE" });
      setMoto(next);
      setIntakeToRemove(null);
      loadFichas();
      notify(`${target.patente} volvió a Disponible.`);
    } catch (reason) {
      setIntakeToRemove(null);
      setActionNotice(rechazoAlSacar(errorMessage(reason)));
    } finally {
      setIntakeRemovalSaving(false);
    }
  };
  if (error) return <div className="page"><button className="back" onClick={onBack}>← Volver</button><EmptyState title="No se pudo cargar la moto" body="Revisá la notificación y volvé a intentar." action={<button className="button secondary" onClick={() => load()}>Reintentar</button>} /></div>;
  if (!moto) return <div className="page"><LoadingState label="Cargando perfil de la moto..." /></div>;

  const tabs: { id: typeof tab; label: string }[] = [
    { id: "general", label: "Datos" },
    { id: "client", label: "Clientes" },
    { id: "services", label: "Service" },
    { id: "fichas", label: "Ficha" },
    { id: "repuestos", label: "Repuestos" },
    ...(moto.seccion === "Venta" ? [{ id: "venta" as const, label: "Venta" }] : []),
  ];
  const latestFicha = fichas?.content.find((ficha) => !ficha.eliminada) ?? null;
  const openFicha = fichas?.content.find((ficha) => !ficha.eliminada && ["Pendiente", "En proceso", "En revisión"].includes(ficha.estado)) ?? null;
  const fichaHistory = fichas?.content.filter((ficha) => ficha.id !== openFicha?.id) ?? [];
  const latestService = servicePage === 1 ? services?.content[0] ?? null : null;
  const serviceHistory = servicePage === 1 ? services?.content.slice(1) ?? [] : services?.content ?? [];
  const serviceInterval = moto.kmServicePeriodo ?? null;
  const motoProfileFields: AbmField[] = [
    ...(can("clientes.ver") ? [{ key: "propietarioId", label: "Cliente", type: "owner" as const, currentLabel: moto.propietario }] : []),
    { key: "marcaId", label: "Marca", type: "select", options: brands.map((brand) => ({ value: brand.id, label: brand.nombre })), required: true },
    { key: "modelo", label: "Modelo", required: true },
    { key: "patente", label: "Dominio", required: true },
    { key: "anio", label: "Año", type: "number", min: 1900, max: 2100 },
    { key: "kilometraje", label: "Kilometraje", type: "number", min: 0 },
    { key: "observaciones", label: "Observaciones", type: "textarea", wide: true },
  ];
  const photoActions: ProfileSectionAction[] = can("motos.editar") ? [
    {
      label: photoBusy ? "Guardando foto..." : moto.imagenActualizadaAt ? "Cambiar foto" : "Subir foto",
      icon: <Camera size={17} aria-hidden="true" />,
      kind: moto.imagenActualizadaAt ? "edit" : "create",
      onClick: () => photoInput.current?.click(),
      disabled: photoBusy,
      busy: photoBusy,
    },
    ...(moto.imagenActualizadaAt ? [{
      label: "Quitar foto",
      icon: <Trash2 size={17} aria-hidden="true" />,
      kind: "delete" as const,
      onClick: () => setPhotoRemoving(true),
      disabled: photoBusy,
    }] : []),
  ] : [];
  const clientActions: ProfileSectionAction[] = moto.propietarioId && can("clientes.ver") && can("clientes.editar") ? [{
    label: clientEditorLoading ? "Cargando cliente…" : "Editar cliente",
    icon: <Pencil size={17} aria-hidden="true" />,
    kind: "edit",
    onClick: () => { void openClientEditor(); },
    disabled: clientEditorLoading,
    busy: clientEditorLoading,
    className: "moto-client-edit",
  }] : moto.propietarioId && can("clientes.completar_datos") ? [{
    label: "Completar datos",
    icon: <Pencil size={17} aria-hidden="true" />,
    kind: "edit",
    onClick: () => setClientCompletionOpen(true),
    className: "moto-client-edit",
  }] : [];
  const serviceActions: ProfileSectionAction[] = [
    ...(can("services.registrar") ? [{ label: "Nuevo service", icon: <Plus size={18} aria-hidden="true" />, kind: "create" as const, onClick: openNewService, disabled: serviceSaving }] : []),
    ...(latestService && can("services.editar") ? [{ label: "Editar último service", icon: <Pencil size={17} aria-hidden="true" />, kind: "edit" as const, onClick: () => openEditService(latestService) }] : []),
    ...(can("motos.editar") ? [{ label: "Configurar periodos", icon: <Settings2 size={18} aria-hidden="true" />, kind: "settings" as const, onClick: openConfig }] : []),
  ];
  const fichaActions: ProfileSectionAction[] = [
    ...(can("fichas.crear") ? [{ label: "Nueva ficha", icon: <Plus size={17} aria-hidden="true" />, kind: "create" as const, onClick: () => onNewFicha({ motoId: moto.id, clienteId: moto.propietarioId }), disabled: !moto.ingresada || moto.seccion !== "Taller" }] : []),
  ];
  const repuestoActions: ProfileSectionAction[] = can("pedidos.crear") ? [{
    label: "Nuevo pedido",
    icon: <Plus size={17} aria-hidden="true" />,
    kind: "create",
    onClick: () => onNewRepuesto({ motoId: moto.id, clienteId: moto.propietarioId }),
    disabled: !moto.ingresada || moto.seccion !== "Taller",
  }] : [];
  const toolbarActions: ProfileSectionAction[] = [
    ...(can("motos.editar") ? [{ label: profileEditorLoading ? "Cargando…" : "Editar perfil", icon: <Pencil size={18} aria-hidden="true" />, kind: "edit" as const, onClick: () => void openProfileEditor(), disabled: profileEditorLoading, busy: profileEditorLoading }] : []),
    ...(!moto.ingresada && can("motos.ingresar_taller") ? [{ label: "Ingresar moto", icon: <LogIn size={20} aria-hidden="true" />, kind: "create" as const, onClick: () => onIntake(moto.patente) }] : []),
    ...(moto.ingresada && moto.seccion === "Venta" ? [{ label: "Abrir ficha de venta", icon: <FileText size={20} aria-hidden="true" />, kind: "view" as const, onClick: () => saleFicha ? onOpenSale(saleFicha.id) : setTab("venta") }] : []),
    ...(moto.ingresada && moto.seccion && can("motos.circuito") ? [{ label: moto.seccion === "Venta" ? "Pasar a taller" : "Pasar a ventas", icon: <ArrowRightLeft size={20} aria-hidden="true" />, kind: "settings" as const, onClick: openCircuitChange }] : []),
    { label: "Sacar del Taller", icon: <Undo2 size={20} aria-hidden="true" />, kind: "delete" as const, className: motivoNoSacar(moto, can) ? "action-unavailable" : undefined, onClick: () => { const aviso = motivoNoSacar(moto, can); if (aviso) setActionNotice(aviso); else setIntakeToRemove(moto); } },
  ];
  return (
    <div className="page avianto-detail-page">
      <header className="moto-profile-hero">
        <div className="moto-profile-toolbar">
          <button type="button" className="moto-profile-back" onClick={onBack}><span aria-hidden="true">←</span> {backLabel}</button>
          <ProfileSectionActions title="perfil" actions={toolbarActions} toolbar />
        </div>
        <div className="moto-profile-hero-inner">
          <div className="moto-profile-heading">
            <h1>{moto.patente}</h1>
          </div>
          <div className="moto-profile-summary" aria-label="Resumen de la moto">
            <VehicleField label="Moto" value={moto.marca} />
            <VehicleField label="Modelo" value={moto.modelo} />
            <VehicleField label="Año" value={moto.anio ?? "—"} />
            <VehicleField label="Km" value={moto.kilometraje?.toLocaleString("es-AR") ?? "—"} />
            <VehicleField label="Estado" value={<StatusBadge status={moto.estado} />} />
          </div>
          {moto.ingresada && moto.seccion !== "Venta" && moto.seccion !== "Taller" && <p className="moto-profile-note">La entrega se completa desde la ficha terminada</p>}
        </div>
      </header>
      <ConfirmModal open={photoRemoving} title="Quitar foto" body="La foto de la moto se eliminará. Podés subir otra cuando quieras." confirmLabel="Quitar foto" onClose={() => setPhotoRemoving(false)} onConfirm={removePhoto} />
      <AviantoTabs tabs={tabs} active={tab} onChange={(value) => setTab(value as typeof tab)} />
      <div id="moto-tab-panel" className="moto-profile-content" role="tabpanel" tabIndex={0} aria-label={tabs.find((item) => item.id === tab)?.label}>
      {tab === "general" && (
        <section className="moto-profile-panel moto-profile-general">
          <div className="moto-profile-section-band">
            <ProfileSectionHeading title="Datos del vehículo" actions={photoActions} />
          </div>
          <div className="moto-vehicle-layout">
            <figure className="moto-vehicle-photo">
              <div className="moto-vehicle-photo-stage" aria-busy={Boolean(photoPending)}>
                {photoPending?.previewUrl ? (
                  <div className="vehicle-image moto-vehicle-photo-preview"><img src={photoPending.previewUrl} alt={`Vista previa de la foto de ${moto.patente}`} /></div>
                ) : (
                  <VehicleImage motoId={moto.id} version={moto.imagenActualizadaAt} tamano="completa" eager alt={`Foto de la moto ${moto.patente}`} />
                )}
                {photoPending && (
                  <div className="moto-vehicle-photo-status" role="status">
                    <span className="moto-vehicle-photo-spinner" aria-hidden="true" />
                    {photoPending.stage === "procesando" ? "Procesando foto..." : "Subiendo foto..."}
                  </div>
                )}
              </div>
              <input ref={photoInput} type="file" accept="image/*,.heic,.heif" hidden aria-label="Elegir foto de la moto" onChange={(event) => void uploadPhoto(event.target.files?.[0])} />
            </figure>
            <div className="moto-vehicle-info">
              <div className="moto-profile-fields">
                <VehicleField label="Moto" value={moto.marca} />
                <VehicleField label="Modelo" value={moto.modelo} />
                <VehicleField label="Año" value={moto.anio ?? "—"} />
                <VehicleField label="Km" value={moto.kilometraje?.toLocaleString("es-AR") ?? "—"} />
                <VehicleField label="Cliente" value={moto.propietario ?? "Sin propietario"} />
                <VehicleField label="Estado" value={<StatusBadge status={moto.estado} />} tone="red" />
                <VehicleField label="Fecha ingreso" value={date(latestFicha?.fechaIngreso)} />
                <VehicleField label="Ficha" value={latestFicha?.numero ?? "—"} />
              </div>
              {moto.observaciones && <div className="moto-profile-observations"><strong>Observaciones</strong><p className="multiline">{moto.observaciones}</p></div>}
            </div>
          </div>
        </section>
      )}
      {tab === "client" && (
        <section className="moto-profile-panel moto-profile-client">
          <div className="moto-client-current">
            <ProfileSectionHeading title="Cliente actual" actions={clientActions} className="moto-client-current-heading" />
            <div className="moto-client-grid">
              <VehicleField label="Cliente" value={client?.nombre ?? moto.propietario ?? "—"} />
              <VehicleField label="DNI" value={client?.documento || "—"} />
              <VehicleField label="Teléfono" value={client?.telefono ?? "—"} />
              <VehicleField label="Dirección" value={client?.direccion ?? "—"} />
            </div>
          </div>
          <div className="moto-transfer-history">
            <h3 className="moto-section-title">Historial de transferencias</h3>
            {transfers.length ? <div className="moto-transfer-list">{transfers.map((transfer) => <article key={transfer.id} className="moto-transfer-card">
              <VehicleField label="Cliente" value={transfer.clienteAnterior} />
              <VehicleField label="Transferido a" value={transfer.clienteNuevo} />
              <VehicleField label="Desde" value={date(transfer.createdAt)} />
              <VehicleField label="Hasta" value={date(transfer.fechaTransferencia ?? transfer.finalizadaAt)} />
            </article>)}</div> : <EmptyState title="Sin transferencias" body="Esta moto todavía no registra transferencias." />}
          </div>
        </section>
      )}
      {tab === "venta" && moto.seccion === "Venta" && (
        <section className="moto-profile-panel sale-profile-entry">
           <div className="panel-head"><div><h2>Ficha de venta</h2><p>Carpeta, comprador y transferencia se gestionan desde una única ficha trazable.</p></div>{saleFicha && <button className="button primary" onClick={() => onOpenSale(saleFicha.id)}><FileText size={17} />Abrir ficha de venta</button>}</div>
          {saleFicha ? <dl className="record-detail"><div><dt>Ficha</dt><dd>{saleFicha.numero}</dd></div><div><dt>Estado</dt><dd><StatusBadge status={saleFicha.estado} /></dd></div><div><dt>Vendedor actual</dt><dd>{saleFicha.vendedor}</dd></div><div><dt>{saleFicha.estado === "Vendida" ? "Comprador final" : "Comprador prospectivo"}</dt><dd>{saleFicha.comprador ?? "Sin seleccionar"}</dd></div><div><dt>Carpeta de transferencia</dt><dd>{saleFicha.obligatoriosCompletos ? "Completa" : "Incompleta"}</dd></div><div><dt>Cita</dt><dd>{saleFicha.transferencia?.citaFecha ? `${date(saleFicha.transferencia.citaFecha)} · ${saleFicha.transferencia.citaHora?.slice(0, 5) ?? "—"}` : "Sin programar"}</dd></div></dl> : <div className="table-loading" role="status">Cargando resumen de venta...</div>}
        </section>
      )}
      {tab === "services" && (
        <section className="moto-profile-panel moto-profile-services">
          <div className="moto-profile-section-band">
            <ProfileSectionHeading title="Service" actions={serviceActions} />
          </div>
          <div className="moto-service-feature">
            <div className="moto-service-feature-grid">
              <VehicleField label="Fecha" value={date(latestService?.fecha ?? moto.fechaUltimoService)} />
              <VehicleField label="Km" value={(latestService?.kilometraje ?? moto.kmUltimoService)?.toLocaleString("es-AR") ?? "—"} />
              <VehicleField label="Próx. service" value={nextService?.proximaFecha ? date(nextService.proximaFecha) : serviceInterval ? `+${serviceInterval.toLocaleString("es-AR")} km` : "—"} />
              <VehicleField label="Próx. km" value={nextService?.proximKm?.toLocaleString("es-AR") ?? "—"} />
            </div>
            <div className="moto-service-notes"><strong>Observaciones ↓</strong><p className="multiline">{latestService?.observaciones || moto.serviceObservaciones || "Sin observaciones."}</p></div>
          </div>
          <div className="moto-service-filters"><FilterBar primary={<h3 className="moto-section-title moto-history-title">Historial</h3>} activeCount={(serviceDesde ? 1 : 0) + (serviceHasta ? 1 : 0) + (serviceSort !== "fecha" ? 1 : 0)}>
             <label><span className="date-label">Desde</span><input type="date" value={serviceDesde} onChange={(event) => { setServiceDesde(event.target.value); setServicePage(1); }} /></label>
             <label><span className="date-label">Hasta</span><input type="date" value={serviceHasta} onChange={(event) => { setServiceHasta(event.target.value); setServicePage(1); }} /></label>
              <SelectField value={serviceSort} onChange={(value) => { setServiceSort(value); setServicePage(1); }} options={[{ value: "fecha", label: "Fecha" }, { value: "kilometraje", label: "Kilometraje" }]} icon={Filter} ariaLabel="Ordenar services por" />
             <button className="button secondary" onClick={() => { setServiceDirection((value) => value === "ASC" ? "DESC" : "ASC"); setServicePage(1); }} aria-label="Cambiar orden de services"><ArrowDownUp size={16} />{serviceDirection === "DESC" ? "Más recientes" : "Más antiguos"}</button>
           </FilterBar></div>
           {panelErrors.services ? <EmptyState title="No se pudo cargar el historial" body={panelErrors.services} action={<button className="button secondary" onClick={() => loadServices()}>Reintentar</button>} /> : !services ? <LoadingState label="Cargando historial..." /> : serviceHistory.length ? <div className="moto-service-history">{serviceHistory.map((service) => <ServiceCard key={service.id} date={date(service.fecha)} km={service.kilometraje.toLocaleString("es-AR")} next={serviceInterval ? `+${serviceInterval.toLocaleString("es-AR")} km` : "—"} nextKm={serviceInterval ? (service.kilometraje + serviceInterval).toLocaleString("es-AR") : "—"} notes={service.observaciones} onEdit={() => openEditService(service)} />)}</div> : <EmptyState title="Sin historial anterior" body={latestService ? "El último service registrado se muestra arriba." : "Registrá el primer service para comenzar el historial de mantenimiento."} />}
          <Pagination page={servicePage} total={services?.totalPages || 1} onPage={setServicePage} />
        </section>
      )}
      {tab === "fichas" && (
        <section className="moto-profile-panel moto-profile-records">
          <div className="moto-profile-section-band">
            <ProfileSectionHeading title="Fichas" actions={fichaActions} />
          </div>
          <AviantoPanel className="record-list-panel moto-profile-table ficha-profile-panel">
           {openFicha && <article className="ficha-profile-current" aria-label={`Ficha activa ${openFicha.numero}`}>
             <div className="ficha-profile-current-head">
               <h2>{openFicha.numero}</h2>
               <button type="button" className="button primary" onClick={() => onOpenFicha(openFicha)} aria-label={`Abrir ficha ${openFicha.numero}`}><Eye size={17} aria-hidden="true" />Abrir ficha</button>
             </div>
             <div className="ficha-profile-current-fields">
               <VehicleField label="Fecha de ingreso" value={formatDateShortInAr(openFicha.fechaIngreso)} />
               <VehicleField label="Total" value={fichaTotalText(openFicha)} />
               <VehicleField label="Estado" value={<StatusBadge status={openFicha.estado} />} />
               <VehicleField label="Pago" value={<StatusBadge status={openFicha.estadoPago} />} />
             </div>
           </article>}
           <FilterBar primary={<h3 className="moto-section-title moto-history-title">Historial de fichas</h3>} activeCount={(fichaDesde ? 1 : 0) + (fichaHasta ? 1 : 0) + (fichaEstado ? 1 : 0) + (fichaPago ? 1 : 0) + (fichaSort !== "fechaIngreso" ? 1 : 0)}>
             <label><span className="date-label">Desde</span><input type="date" value={fichaDesde} onChange={(event) => { setFichaDesde(event.target.value); setFichaPage(1); }} /></label>
             <label><span className="date-label">Hasta</span><input type="date" value={fichaHasta} onChange={(event) => { setFichaHasta(event.target.value); setFichaPage(1); }} /></label>
              <SelectField value={fichaEstado} onChange={(value) => { setFichaEstado(value); setFichaPage(1); }} options={fichaStates.filter((option) => option !== "Eliminadas" || can("fichas.eliminar")).map((option) => ({ value: option, label: option }))} placeholder="Todos los estados" icon={Filter} ariaLabel="Filtrar fichas por estado" />
              <SelectField value={fichaPago} onChange={(value) => { setFichaPago(value); setFichaPage(1); }} options={pagoStates.map((option) => ({ value: option, label: option }))} placeholder="Todos los pagos" icon={Filter} ariaLabel="Filtrar fichas por pago" />
              <SelectField value={fichaSort} onChange={(value) => { setFichaSort(value); setFichaPage(1); }} options={[{ value: "fechaIngreso", label: "Fecha" }, { value: "estado", label: "Estado" }, { value: "estadoPago", label: "Pago" }]} icon={Filter} ariaLabel="Ordenar fichas por" />
             <button className="button secondary" onClick={() => { setFichaDirection((value) => value === "ASC" ? "DESC" : "ASC"); setFichaPage(1); }} aria-label="Cambiar orden de fichas"><ArrowDownUp size={16} />{fichaDirection === "DESC" ? "Más recientes" : "Más antiguos"}</button>
           </FilterBar>
           {panelErrors.fichas ? <EmptyState title="No se pudieron cargar las fichas" body={panelErrors.fichas} action={<button className="button secondary" onClick={() => loadFichas()}>Reintentar</button>} /> : !fichas ? <LoadingState label="Cargando fichas..." /> : fichaHistory.length ? (
            <AviantoRecordList label="Fichas anteriores de la moto" records={fichaHistory.map((ficha) => ({
              id: ficha.id, title: ficha.numero, label: "Ficha", fields: [
                { label: "Fecha de ingreso", value: formatDateShortInAr(ficha.fechaIngreso) },
                { label: "Total", value: fichaTotalText(ficha) },
                { label: "Estado", value: <StatusBadge status={ficha.estado} /> },
                { label: "Registro", value: <StatusBadge status={ficha.eliminada ? "Eliminada" : "Vigente"} /> },
                { label: "Pago", value: <StatusBadge status={ficha.estadoPago} /> },
              ], actions: ficha.eliminada
                ? can("fichas.eliminar") && <button type="button" className="text-button secondary" disabled={restoringFichaId === ficha.id} onClick={() => void restoreFicha(ficha)} aria-label={`Restaurar ficha ${ficha.numero}`}><RotateCcw size={17} aria-hidden="true" />{restoringFichaId === ficha.id ? "Restaurando..." : "Restaurar ficha"}</button>
                : <button type="button" className="text-button" onClick={() => onOpenFicha(ficha)} aria-label={`Ver ficha ${ficha.numero}`}><Eye size={17} aria-hidden="true" />Abrir ficha</button>,
            }))} />
          ) : !openFicha ? <EmptyState title="Sin fichas" body="Esta moto todavía no tiene ingresos de trabajo." /> : <p className="ficha-history-empty">No hay fichas anteriores para mostrar.</p>}
          <Pagination page={fichaPage} total={fichas?.totalPages || 1} onPage={setFichaPage} />
          </AviantoPanel>
        </section>
      )}
      {tab === "repuestos" && (
        <section className="moto-profile-panel moto-profile-records">
          <div className="moto-profile-section-band">
            <ProfileSectionHeading title="Pedidos de repuestos" actions={repuestoActions} />
          </div>
          <AviantoPanel className="record-list-panel moto-profile-table">
           <FilterBar activeCount={(repuestoDesde ? 1 : 0) + (repuestoHasta ? 1 : 0) + (repuestoEstado ? 1 : 0) + (repuestoPago ? 1 : 0) + (repuestoSort !== "fecha" ? 1 : 0)}>
             <label><span className="date-label">Desde</span><input type="date" value={repuestoDesde} onChange={(event) => { setRepuestoDesde(event.target.value); setRepuestoPage(1); }} /></label>
             <label><span className="date-label">Hasta</span><input type="date" value={repuestoHasta} onChange={(event) => { setRepuestoHasta(event.target.value); setRepuestoPage(1); }} /></label>
              <SelectField value={repuestoEstado} onChange={(value) => { setRepuestoEstado(value); setRepuestoPage(1); }} options={repuestoStates.map((option) => ({ value: option, label: option }))} placeholder="Todos los estados" icon={Filter} ariaLabel="Filtrar pedidos por estado" />
              <SelectField value={repuestoPago} onChange={(value) => { setRepuestoPago(value); setRepuestoPage(1); }} options={pagoStates.map((option) => ({ value: option, label: option }))} placeholder="Todos los pagos" icon={Filter} ariaLabel="Filtrar pedidos por pago" />
              <SelectField value={repuestoSort} onChange={(value) => { setRepuestoSort(value); setRepuestoPage(1); }} options={[{ value: "fecha", label: "Fecha" }, { value: "estado", label: "Estado" }, { value: "estadoPago", label: "Pago" }]} icon={Filter} ariaLabel="Ordenar pedidos por" />
             <button className="button secondary" onClick={() => { setRepuestoDirection((value) => value === "ASC" ? "DESC" : "ASC"); setRepuestoPage(1); }} aria-label="Cambiar orden de pedidos"><ArrowDownUp size={16} />{repuestoDirection === "DESC" ? "Más recientes" : "Más antiguos"}</button>
           </FilterBar>
           {panelErrors.repuestos ? <EmptyState title="No se pudieron cargar los pedidos" body={panelErrors.repuestos} action={<button className="button secondary" onClick={() => loadRepuestos()}>Reintentar</button>} /> : !repuestos ? <LoadingState label="Cargando pedidos..." /> : repuestos.content.length ? (
            <AviantoRecordList label="Pedidos de la moto" records={repuestos.content.map((repuesto) => ({
              id: repuesto.id, title: repuesto.numero, label: "Pedido", fields: [
                { label: "Fecha", value: date(repuesto.fecha) },
                { label: "Costo", value: pesosYDolares(repuesto.totalCosto, repuesto.totalCostoUsd) },
                { label: "Total final", value: pesosYDolares(repuesto.totalVenta, repuesto.totalVentaUsd) },
                { label: "Estado", value: <StatusBadge status={repuesto.estado} /> },
                { label: "Pago", value: <StatusBadge status={repuesto.estadoPago} /> },
              ], actions: <button type="button" className="text-button" onClick={() => onOpenRepuesto(repuesto)} aria-label={`Ver pedido ${repuesto.numero}`}><Eye size={17} />Abrir pedido</button>,
            }))} />
          ) : <EmptyState title="Sin repuestos" body="Aún no hay pedidos de repuestos para esta moto." />}
          <Pagination page={repuestoPage} total={repuestos?.totalPages || 1} onPage={setRepuestoPage} />
          </AviantoPanel>
        </section>
      )}
      </div>
      <Dialog open={serviceOpen} title={serviceEditing ? "Editar service" : "Registrar Service"} onClose={closeService} dirty={serviceDirty}>
        <form className="record-form" onSubmit={(event) => { event.preventDefault(); void saveService(); }}>
          <label>Fecha<input type="date" value={serviceDate} onChange={(event) => setServiceDate(event.target.value)} /></label>
          <label>Kilometraje<input type="text" inputMode="numeric" value={integerInput(serviceKm)} onChange={(event) => setServiceKm(event.target.value)} required /></label>
          {!serviceEditing && <div className="modal-grid"><VehicleField label="Próx. service" value={nextService?.proximaFecha ? date(nextService.proximaFecha) : "Sin referencia"} /><VehicleField label="Próx. km" value={nextService?.proximKm?.toLocaleString("es-AR") ?? "—"} /></div>}
          <label className="modal-span-2">Observaciones<textarea value={serviceNotes} onChange={(event) => setServiceNotes(event.target.value)} placeholder="Ej: cambio de aceite y filtros" /></label>
          <div className="modal-actions"><button type="button" className="button secondary" onClick={closeService}>Cancelar</button><button className="button primary" disabled={serviceSaving || !can(serviceEditing ? "services.editar" : "services.registrar")}>{serviceSaving ? "Guardando..." : serviceEditing ? "Guardar cambios" : "Guardar"}</button></div>
        </form>
      </Dialog>
      <Dialog open={configOpen} title="Configurar service" onClose={() => setConfigOpen(false)} dirty={configDirty}>
        <form className="record-form" onSubmit={(event) => { event.preventDefault(); void saveConfig(); }}>
          <label>Periodo en km<input type="text" inputMode="numeric" value={integerInput(configKm)} onChange={(event) => setConfigKm(event.target.value)} placeholder="Ej: 5.000" /></label>
          <label>Periodo en meses<input type="text" inputMode="numeric" value={integerInput(configMonths)} onChange={(event) => setConfigMonths(event.target.value)} placeholder="Ej: 6" /></label>
          <label>Próximo service (fecha)<input type="date" value={configProximaFecha} onChange={(event) => setConfigProximaFecha(event.target.value)} /></label>
          <div className="modal-grid"><VehicleField label="Próx. service" value={nextService?.proximaFecha ? date(nextService.proximaFecha) : "Sin referencia"} /><VehicleField label="Próx. km" value={nextService?.proximKm?.toLocaleString("es-AR") ?? "—"} /></div>
          <label className="modal-span-2">Observaciones<textarea value={configNotes} onChange={(event) => setConfigNotes(event.target.value)} placeholder="Ej: cambio de aceite y filtros" /></label>
          <div className="modal-actions"><button type="button" className="button secondary" onClick={() => setConfigOpen(false)}>Cancelar</button><button className="button primary" disabled={configSaving || !can("motos.editar")}>{configSaving ? "Guardando..." : "Guardar"}</button></div>
        </form>
      </Dialog>
      <Dialog open={circuitTarget !== null} title={circuitTarget === "TALLER" ? "Pasar moto a Taller" : "Pasar moto a Ventas"} onClose={() => { if (!circuitSaving) setCircuitTarget(null); }} dirty={Boolean(circuitReason)}>
        <form className="record-form" onSubmit={(event) => { event.preventDefault(); void saveCircuitChange(); }}>
          <p className="form-notice">El cambio conserva el historial. Solo se permite cuando no hay ficha abierta, repuestos activos, pagos vigentes ni transferencia activa. Al volver a Taller, la ficha de venta abierta queda cancelada y auditada.</p>
          <label className="form-field-wide">Motivo del cambio<textarea value={circuitReason} maxLength={500} onChange={(event) => setCircuitReason(event.target.value)} placeholder="Ej.: se seleccionó el circuito incorrecto al ingresar la moto" required /></label>
          <div className="modal-actions"><button type="button" className="button secondary" onClick={() => setCircuitTarget(null)} disabled={circuitSaving}>Cancelar</button><button className="button primary" disabled={!circuitReason.trim() || circuitSaving || !can("motos.circuito")}>{circuitSaving ? "Guardando..." : "Confirmar cambio"}</button></div>
        </form>
      </Dialog>
      <ActionNoticeDialog notice={actionNotice} onClose={() => setActionNotice(null)} />
      <WorkshopIntakeRemovalDialog
        moto={intakeToRemove && { id: intakeToRemove.id, patente: intakeToRemove.patente, vehiculo: `${intakeToRemove.marca} ${intakeToRemove.modelo}`, cliente: intakeToRemove.propietario, estado: intakeToRemove.estado }}
        saving={intakeRemovalSaving}
        onClose={() => setIntakeToRemove(null)}
        onConfirm={() => { if (intakeToRemove) void removeIntakeFromWorkshop(intakeToRemove); }}
      />
      <AbmFormModal
        key={`${moto.id}-${profileEditorOpen ? "open" : "closed"}`}
        open={profileEditorOpen}
        resource="perfil"
        mode="modificar"
        initialValues={moto}
        fields={motoProfileFields}
        onClose={() => setProfileEditorOpen(false)}
        onSubmit={saveMotoProfile}
        onError={(message) => notify(message, "error")}
      />
      <AbmFormModal
        key={`${client?.id ?? "cliente"}-${clientEditorOpen ? "open" : "closed"}`}
        open={clientEditorOpen}
        resource="cliente"
        mode="modificar"
        initialValues={client ?? {}}
        fields={clientProfileFields}
        onClose={() => setClientEditorOpen(false)}
        onSubmit={saveClientProfile}
        onError={(message) => notify(message, "error")}
      />
      <ClientCompletionDialog
        clientId={moto.propietarioId ?? null}
        open={clientCompletionOpen}
        onClose={() => setClientCompletionOpen(false)}
        onSaved={(updated: ClientCompletionResponse) => {
          setClient((current) => {
            if (!current) return current;
            const merged = { ...current, ...updated };
            return {
              ...merged,
              documento: merged.documento ?? "",
              telefono: merged.telefono ?? undefined,
              email: merged.email ?? undefined,
              direccion: merged.direccion ?? undefined,
              observaciones: merged.observaciones ?? undefined,
            };
          });
          setMoto((current) => current ? { ...current, propietario: updated.nombre } : current);
          notify("Datos del cliente actualizados.");
        }}
      />
    </div>
  );
}
