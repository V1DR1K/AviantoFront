"use client";

import { plazoFicha } from "../lib/ficha-plazo";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { usePermission } from "./permissions-context";
import { Camera, Check, Plus, Save, X } from "lucide-react";
import { api, ApiError, objectUrl } from "../lib/api";
import { amountText, foreignMoney, integerInput, money, parseIntegerInput, parsePrice, paymentAmount, priceDraft, priceInput, roundMoney, montoEn, pesosYDolares, capitalizeFirst } from "../lib/format";
import { todayInAr } from "../lib/dates";
import { normalizeSearchText } from "../lib/search";
import { calculateCurrencyTotals, calculateFichaBudget, calculateUnitDiscount, normalizeDiscountPercentage, percentageFromDiscount } from "../lib/ficha-budget";
import type {
  FichaRequest,
  FichaResponse,
  MotovehiculoResponse,
  PhotoResponse,
  RepuestoResponse,
  ExchangeRateResponse,
  TrabajoCatalogoResponse,
} from "../lib/types";
import { ActionNoticeDialog, ConfirmModal, StatusBadge, type ActionNotice, type Notify } from "./ui";
import { BudgetBreakdown, BudgetTotals, lineAmounts } from "./budget-breakdown";
import { FichaConflictDialog } from "./ficha-conflict-dialog";
import { draftDeFicha } from "../lib/ficha-merge";
import { AviantoPageHeader, StickyActionBar } from "./avianto-layout";
import { nuevoId } from "../lib/id";

type Line = {
  key: string;
  id?: string;
  descripcion: string;
  precioUnitario: number;
  descuento: number;
  descuentoPorcentaje: number;
  monedaOrigen: "ARS" | "USD";
  precioOrigen: number;
  descuentoOrigen: number;
  cotizacionUsd?: number;
  referenciaCotizacion?: "OFICIAL" | "BLUE" | "MEP";
  fechaCotizacion?: string;
  realizado: boolean;
  estadoTrabajo?: "Pendiente" | "Realizado" | "Cancelado";
  observacionTrabajo?: string;
  catalogo?: boolean;
};
type PhotoDraft = { file: File; url: string; idempotencyKey: string };
const fichaSnapshot = (values: { fechaIngreso: string; fechaEntregaEstimada: string; kilometrajeIngreso: string; notes: string; iva: boolean; descuentoGlobal: number; trabajos: Line[] }) => JSON.stringify({ ...values, trabajos: values.trabajos.map((trabajo) => ({ ...trabajo, key: undefined })) });

const today = todayInAr;
const workStateClass = (estado: Line["estadoTrabajo"], realizado: boolean) =>
  estado === "Cancelado" ? " is-cancelled" : estado === "Realizado" || realizado ? " is-completed" : " is-pending";
const readAsBase64 = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`No se pudo leer ${file.name}.`));
    reader.onload = () =>
      resolve(String(reader.result).split(",").at(-1) ?? "");
    reader.readAsDataURL(file);
  });
const asWebp = async (file: File) => {
  const image = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  canvas.getContext("2d")?.drawImage(image, 0, 0);
  image.close();
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/webp", 0.86),
  );
  if (!blob) throw new Error(`No se pudo convertir ${file.name} a WebP.`);
  return new File([blob], `${file.name.replace(/\.[^.]+$/, "")}.webp`, {
    type: "image/webp",
  });
};

function ExistingPhoto({ photo }: { photo: PhotoResponse }) {
  const [url, setUrl] = useState("");
  const urlRef = useRef("");
  useEffect(() => {
    let active = true;
    void objectUrl(photo.url)
      .then((next) => {
        if (active) { urlRef.current = next; setUrl(next); }
        else URL.revokeObjectURL(next);
      })
      .catch(() => undefined);
    return () => {
      active = false;
      if (urlRef.current) { URL.revokeObjectURL(urlRef.current); urlRef.current = ""; }
    };
  }, [photo.id, photo.url]);
  if (!url) return null;
  return (
    <a className="existing-photo" href={url} target="_blank" rel="noreferrer">
      <img src={url} alt={photo.filename} />
    </a>
  );
}

// Al entrar con Tab el importe llega seleccionado. Quitarle los puntos de miles perdería esa selección
// y lo que se escribe se sumaría al final (1.500 y 1800 daban 15.001.800).
const editarImporte = (input: HTMLInputElement, mostrarSinPuntos: () => void) => {
  const seleccionado = input.value.length > 0 && input.selectionStart === 0 && input.selectionEnd === input.value.length;
  flushSync(mostrarSinPuntos);
  if (seleccionado) input.select();
};

export function FichaForm({
  isAdministrator,
  onClose,
  onSave,
  fichaKey,
  initialMotoId,
  notify,
  onDirtyChange,
}: {
  isAdministrator: boolean;
  onClose: () => void;
  onSave: (ficha: FichaResponse) => void;
  fichaKey?: string | null;
  initialMotoId?: string | null;
  notify: Notify;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const can = usePermission();
  const editing = Boolean(fichaKey);
  const formPermission = fichaKey ? "fichas.editar" : "fichas.crear";
  const hasFormPermission = can(formPermission);
  const [persistedFichaId, setPersistedFichaId] = useState<string | null>(fichaKey ?? null);
  const [baseline, setBaseline] = useState<string | null>(null);
  const [loadedEstado, setLoadedEstado] = useState<string | null>(null);
  const [plazo, setPlazo] = useState<string | null>(null);
  const withinEditWindow = !plazo;
  const editable =
    !editing || ((loadedEstado === "Pendiente" || loadedEstado === "En proceso" || loadedEstado === "Entregada") && withinEditWindow);
  const [currentVehicle, setCurrentVehicle] = useState<MotovehiculoResponse | null>(null);
  const [fechaIngreso, setFechaIngreso] = useState(today());
  const [fechaEntregaEstimada, setFechaEntregaEstimada] = useState("");
  const [kilometrajeIngreso, setKilometrajeIngreso] = useState("");
  const [trabajos, setTrabajos] = useState<Line[]>([]);
  const [expandedObservations, setExpandedObservations] = useState<Set<string>>(() => new Set());
  const [priceDrafts, setPriceDrafts] = useState<Record<string, string>>({});
  const [discountDrafts, setDiscountDrafts] = useState<Record<string, string>>({});
  const [workQuery, setWorkQuery] = useState("");
  const [workOpen, setWorkOpen] = useState<string | null>(null);
  const [workSuggestions, setWorkSuggestions] = useState<TrabajoCatalogoResponse[]>([]);
  const [exchangeRates, setExchangeRates] = useState<ExchangeRateResponse[]>([]);
  const [exchangeRateError, setExchangeRateError] = useState<string | null>(null);
  const [exchangeRatesLoading, setExchangeRatesLoading] = useState(false);
  const [exchangeRateRefresh, setExchangeRateRefresh] = useState(0);
  const [selectedRateCode, setSelectedRateCode] = useState<ExchangeRateResponse["codigo"]>("BLUE");
  const [duplicateWork, setDuplicateWork] = useState<{ key: string; trabajo: TrabajoCatalogoResponse } | null>(null);
  const [notes, setNotes] = useState("");
  const [iva, setIva] = useState(false);
  const [descuentoGlobal, setDescuentoGlobal] = useState(0);
  const [globalDiscountDraft, setGlobalDiscountDraft] = useState<string | null>(null);
  const [photos, setPhotos] = useState<PhotoDraft[]>([]);
  const [existing, setExisting] = useState<PhotoResponse[]>([]);
  const [linkedRepuestos, setLinkedRepuestos] = useState<RepuestoResponse[] | null>(() => fichaKey ? null : []);
  const [saving, setSaving] = useState(false);
  const [actionNotice, setActionNotice] = useState<ActionNotice | null>(null);
  const [closeConfirmation, setCloseConfirmation] = useState(false);
  const [startWorkConfirmation, setStartWorkConfirmation] = useState<string | null>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const workInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const photoUrls = useRef(new Set<string>());
  const existingUrls = useRef<Record<string, string>>({});
  const workSearchController = useRef<AbortController | null>(null);
  const baseRef = useRef<FichaRequest | null>(null);
  const [conflict, setConflict] = useState<{ base: FichaRequest; mia: FichaRequest; guardada: FichaResponse; intento: number } | null>(null);

  const refreshExchangeRates = () => setExchangeRateRefresh((version) => version + 1);

  useEffect(
    () => () => {
      photoUrls.current.forEach((url) => URL.revokeObjectURL(url));
      Object.values(existingUrls.current).forEach((url) =>
        URL.revokeObjectURL(url),
      );
    },
    [],
  );
  useEffect(() => {
    const controller = new AbortController();
    void api<TrabajoCatalogoResponse[]>("/configuracion/trabajos/autocomplete", { signal: controller.signal }, { q: workQuery })
      .then(setWorkSuggestions)
      .catch(() => { if (!controller.signal.aborted) setWorkSuggestions([]); });
    return () => controller.abort();
  }, [workQuery]);
  useEffect(() => {
    if (!can("fichas.crear") && !can("fichas.editar")) return;
    const controller = new AbortController();
    setExchangeRatesLoading(true);
    void api<ExchangeRateResponse[]>("/tipo-cambio/dolar", { signal: controller.signal })
      .then((rates) => { setExchangeRates(rates); setExchangeRateError(null); })
      .catch((reason) => { if (!controller.signal.aborted) setExchangeRateError(reason instanceof Error ? reason.message : "No se pudo cargar la cotización."); })
      .finally(() => { if (!controller.signal.aborted) setExchangeRatesLoading(false); });
    return () => controller.abort();
  }, [can, exchangeRateRefresh]);
  useEffect(() => {
    const motoId = fichaKey ? undefined : initialMotoId;
    if (!motoId) return;
    const controller = new AbortController();
    void api<MotovehiculoResponse>(`/motovehiculos/${motoId}`, { signal: controller.signal }).then(setCurrentVehicle).catch((reason) => { if (!controller.signal.aborted) notify(reason instanceof Error ? reason.message : "No se pudo cargar la moto.", "error"); });
    return () => controller.abort();
  }, [fichaKey, initialMotoId, notify]);
  // Vuelca en el formulario una ficha del servidor y la toma como punto de partida para detectar cambios ajenos.
  const applyFicha = useCallback((ficha: FichaResponse) => {
    baseRef.current = draftDeFicha(ficha);
    setLoadedEstado(ficha.estado);
    setPlazo(plazoFicha(ficha, isAdministrator));
    setFechaIngreso(ficha.fechaIngreso.slice(0, 10) || today());
    setFechaEntregaEstimada(ficha.fechaEntregaEstimada ?? "");
    setKilometrajeIngreso(
      ficha.kilometrajeIngreso != null
        ? String(ficha.kilometrajeIngreso)
        : "",
    );
    setNotes(ficha.observaciones ?? "");
    setIva(ficha.iva);
    setDescuentoGlobal(Number(ficha.descuentoGlobal ?? 0));
    setExisting(ficha.fotos);
    const nextTrabajos = ficha.trabajos.map((trabajo) => ({
      key: nuevoId(),
      id: trabajo.id,
      descripcion: trabajo.descripcion,
      precioUnitario: trabajo.precioUnitario,
      descuento: trabajo.descuento,
      descuentoPorcentaje: trabajo.descuentoPorcentaje ?? percentageFromDiscount(
        trabajo.monedaOrigen === "USD" ? trabajo.precioOrigen ?? trabajo.precioUnitario : trabajo.precioUnitario,
        trabajo.monedaOrigen === "USD" ? trabajo.descuentoOrigen ?? trabajo.descuento : trabajo.descuento,
      ),
      monedaOrigen: trabajo.monedaOrigen ?? "ARS",
      precioOrigen: trabajo.precioOrigen ?? trabajo.precioUnitario,
      descuentoOrigen: trabajo.descuentoOrigen ?? trabajo.descuento,
      cotizacionUsd: trabajo.cotizacionUsd ?? undefined,
      referenciaCotizacion: trabajo.referenciaCotizacion ?? undefined,
      fechaCotizacion: trabajo.fechaCotizacion ?? undefined,
      realizado: trabajo.estadoTrabajo === "Realizado",
      estadoTrabajo: trabajo.estadoTrabajo,
      observacionTrabajo: trabajo.observacionTrabajo ?? "",
    }));
    const usdLine = nextTrabajos.find((trabajo) => trabajo.monedaOrigen === "USD" && trabajo.referenciaCotizacion);
    if (usdLine?.referenciaCotizacion) setSelectedRateCode(usdLine.referenciaCotizacion);
    const nextFechaIngreso = ficha.fechaIngreso.slice(0, 10) || today();
    setBaseline(fichaSnapshot({ fechaIngreso: nextFechaIngreso, fechaEntregaEstimada: ficha.fechaEntregaEstimada ?? "", kilometrajeIngreso: ficha.kilometrajeIngreso != null ? String(ficha.kilometrajeIngreso) : "", notes: ficha.observaciones ?? "", iva: ficha.iva, descuentoGlobal: Number(ficha.descuentoGlobal ?? 0), trabajos: nextTrabajos }));
    setTrabajos(nextTrabajos);
    setExpandedObservations(new Set(nextTrabajos.filter((trabajo) => trabajo.observacionTrabajo?.trim()).map((trabajo) => trabajo.key)));
  }, [isAdministrator]);
  useEffect(() => {
    if (!fichaKey) return;
    const controller = new AbortController();
    void api<FichaResponse>(`/fichas/${fichaKey}`, { signal: controller.signal })
      .then((ficha) => {
        void api<MotovehiculoResponse>(`/motovehiculos/${ficha.motoId}`, { signal: controller.signal }).then(setCurrentVehicle).catch(() => undefined);
        applyFicha(ficha);
      })
      .catch((reason) => { if (!controller.signal.aborted) notify(reason instanceof Error ? reason.message : "No se pudo cargar la ficha.", "error"); });
    return () => controller.abort();
  }, [fichaKey, notify, applyFicha]);
  useEffect(() => {
    if (!fichaKey) return;
    const controller = new AbortController();
    void api<RepuestoResponse[]>(`/fichas/${fichaKey}/repuestos`, { signal: controller.signal })
      .then(setLinkedRepuestos)
      .catch(() => { if (!controller.signal.aborted) setLinkedRepuestos([]); });
    return () => controller.abort();
  }, [fichaKey]);

  const vehicleId = currentVehicle?.id ?? "";
  const clientId = currentVehicle?.propietarioId ?? "";
  const selectedRate = exchangeRates.find((rate) => rate.codigo === selectedRateCode);
  const rateForLine = (line: Line) => line.monedaOrigen === "USD"
    ? line.cotizacionUsd ?? exchangeRates.find((rate) => rate.codigo === line.referenciaCotizacion)?.venta ?? selectedRate?.venta
    : undefined;
  const discountPercentageForLine = (line: Line) => line.descuentoPorcentaje ?? percentageFromDiscount(
    line.monedaOrigen === "USD" ? line.precioOrigen : line.precioUnitario,
    line.monedaOrigen === "USD" ? line.descuentoOrigen : line.descuento,
  );
  const changeLineCurrency = (key: string, currency: "ARS" | "USD") => {
    const line = trabajos.find((item) => item.key === key);
    if (!line || line.monedaOrigen === currency) return;
    const percentage = discountPercentageForLine(line);
    if (currency === "USD") {
      if (!selectedRate) return notify("La cotización no está disponible. Reintentá cargarla antes de usar dólares.", "error");
      const precioOrigen = roundMoney(line.precioUnitario / selectedRate.venta);
      const discount = calculateUnitDiscount(precioOrigen, percentage, selectedRate.venta);
      updateLine(key, {
        monedaOrigen: "USD",
        precioOrigen,
        ...discount,
        descuentoPorcentaje: percentage,
        cotizacionUsd: selectedRate.venta,
        referenciaCotizacion: selectedRate.codigo,
        fechaCotizacion: selectedRate.fechaActualizacion,
      });
      return;
    }
    updateLine(key, {
      monedaOrigen: "ARS",
      precioOrigen: line.precioUnitario,
      ...calculateUnitDiscount(line.precioUnitario, percentage),
      descuentoPorcentaje: percentage,
      cotizacionUsd: undefined,
      referenciaCotizacion: undefined,
      fechaCotizacion: undefined,
    });
  };
  const updateLinePrice = (line: Line, value: string) => {
    const originalPrice = parsePrice(value);
    if (line.monedaOrigen === "USD") {
      const rate = rateForLine(line);
      if (!rate) return notify("No hay una cotización disponible para calcular pesos.", "error");
      updateLine(line.key, {
        precioOrigen: originalPrice,
        precioUnitario: roundMoney(originalPrice * rate),
        ...calculateUnitDiscount(originalPrice, discountPercentageForLine(line), rate),
      });
      return;
    }
    updateLine(line.key, {
      precioOrigen: originalPrice,
      precioUnitario: originalPrice,
      ...calculateUnitDiscount(originalPrice, discountPercentageForLine(line)),
    });
  };
  const updateLineDiscountPercentage = (line: Line, value: string) => {
    const percentage = normalizeDiscountPercentage(value);
    const originalPrice = line.monedaOrigen === "USD" ? line.precioOrigen : line.precioUnitario;
    const inferredRate = line.monedaOrigen === "USD" && line.precioOrigen > 0
      ? line.precioUnitario / line.precioOrigen
      : 1;
    const rate = line.monedaOrigen === "USD" ? rateForLine(line) ?? inferredRate : 1;
    updateLine(line.key, {
      descuentoPorcentaje: percentage,
      ...calculateUnitDiscount(originalPrice, percentage, rate),
    });
  };
  const startWork = async (key: string) => {
    if (fichaKey) {
      try {
        await api(`/fichas/${fichaKey}/estado`, { method: "PATCH", body: JSON.stringify({ estado: "En proceso" }) });
        setLoadedEstado("En proceso");
      } catch (reason) {
        notify(reason instanceof Error ? reason.message : "No se pudo iniciar la ficha.", "error");
        return;
      }
    }
    updateLine(key, { realizado: true, estadoTrabajo: "Realizado" });
  };
  const repuestosTotal = (linkedRepuestos ?? []).filter((pedido) => pedido.estado !== "Cancelado").reduce((sum, pedido) => sum + pedido.totalVenta, 0);
  const repuestosTotalUsd = (linkedRepuestos ?? []).filter((pedido) => pedido.estado !== "Cancelado").reduce((sum, pedido) => sum + (pedido.totalVentaUsd ?? 0), 0);
  const budget = useMemo(
    () => calculateFichaBudget({ trabajos, descuentoGlobal, iva, totalRepuestos: repuestosTotal }),
    [trabajos, descuentoGlobal, iva, repuestosTotal],
  );
  const { subtotalTrabajos: subtotal, ivaTotal: ivaVal, totalPresupuesto } = budget;
  const totalesPorMoneda = calculateCurrencyTotals({ trabajos, descuentoGlobal, iva, totalRepuestos: repuestosTotal, totalRepuestosUsd: repuestosTotalUsd });
  const descuentoGlobalExcedeSubtotal = !budget.descuentoGlobalValido;
  const hasDraftContent =
    trabajos.length > 0 ||
    Boolean(notes) ||
    photos.length > 0 ||
    Boolean(fechaEntregaEstimada) ||
    Boolean(kilometrajeIngreso);
  const isDirty = editing
    ? (baseline !== null && fichaSnapshot({ fechaIngreso, fechaEntregaEstimada, kilometrajeIngreso, notes, iva, descuentoGlobal, trabajos }) !== baseline) || photos.length > 0
    : hasDraftContent;
  useEffect(() => {
    onDirtyChange?.(isDirty);
    return () => onDirtyChange?.(false);
  }, [isDirty, onDirtyChange]);
  useEffect(() => {
    if (!isDirty) return;
    const warnBeforeUnload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warnBeforeUnload);
    return () => window.removeEventListener("beforeunload", warnBeforeUnload);
  }, [isDirty]);
  const addTrabajo = (r?: Partial<Line>) => {
    const key = nuevoId();
    setTrabajos((previous) => [
      ...previous,
      {
        key,
        descripcion: "",
        precioUnitario: 0,
        descuento: 0,
        descuentoPorcentaje: 0,
        monedaOrigen: "ARS",
        precioOrigen: 0,
        descuentoOrigen: 0,
        realizado: false,
        ...r,
      },
    ]);
    requestAnimationFrame(() => workInputRefs.current[key]?.focus());
  };
  const updateLine = (key: string, changes: Partial<Line>) =>
    setTrabajos((all) =>
      all.map((line) => (line.key === key ? { ...line, ...changes } : line)),
    );
  const toggleObservation = (key: string) =>
    setExpandedObservations((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const normalizedWork = (value: string) => normalizeSearchText(value);
  const chooseTrabajo = (key: string, trabajo: TrabajoCatalogoResponse, force = false) => {
    const duplicate = trabajos.some((line) => line.key !== key && normalizedWork(line.descripcion) === normalizedWork(trabajo.descripcion));
    if (duplicate && !force) {
      setDuplicateWork({ key, trabajo });
      setWorkOpen(null);
      return;
    }
    updateLine(key, { descripcion: trabajo.descripcion, precioUnitario: Number(trabajo.precioBase), descuento: 0, descuentoPorcentaje: 0, monedaOrigen: "ARS", precioOrigen: Number(trabajo.precioBase), descuentoOrigen: 0, cotizacionUsd: undefined, referenciaCotizacion: undefined, fechaCotizacion: undefined, catalogo: true });
    setWorkOpen(null);
  };
  const attachPhotos = async (files: File[]) => {
    try {
      const converted = await Promise.all(files.map(asWebp));
      setPhotos((current) => [
        ...current,
        ...converted.map((file) => {
          const url = URL.createObjectURL(file);
          photoUrls.current.add(url);
          return { file, url, idempotencyKey: nuevoId() };
        }),
      ]);
    } catch (reason) {
      notify(
        reason instanceof Error
          ? reason.message
          : "No se pudieron preparar las fotos.",
        "error",
      );
    }
  };
  const removePhoto = (url: string) => {
    URL.revokeObjectURL(url);
    photoUrls.current.delete(url);
    setPhotos((all) => all.filter((photo) => photo.url !== url));
  };
  const formActionNotice = (action: string): ActionNotice | null => {
    if (!editing) return null;
    if (!loadedEstado) return { title: action, reason: "La ficha todavía se está cargando.", nextStep: "Esperá a que termine la carga y volvé a intentar." };
    if (plazo) return { title: action, reason: plazo, nextStep: "Cerrá el formulario para volver a la ficha en modo consulta. El sistema no permite extender este plazo desde acá." };
    if (loadedEstado !== "Pendiente" && loadedEstado !== "En proceso" && loadedEstado !== "Entregada") return { title: action, reason: `La ficha está ${loadedEstado}. No se puede editar en este estado.`, nextStep: "Cerrá el formulario y consultá el detalle para ver las acciones disponibles en este estado." };
    return null;
  };
  const tryFormAction = (action: string, run: () => void) => {
    const notice = formActionNotice(action);
    if (notice) setActionNotice(notice);
    else run();
  };
  const save = async () => {
    const blocked = formActionNotice("Guardar cambios");
    if (blocked) {
      setActionNotice(blocked);
      return;
    }
    if (!clientId || !vehicleId)
      return notify("Seleccioná un cliente y una moto.", "error");
    if (!trabajos.length)
      return notify("Cargá al menos un trabajo a realizar.", "error");
    const validWork = trabajos.filter((trabajo) => trabajo.descripcion.trim());
    if (!validWork.length)
      return notify("Cada trabajo necesita una descripción.", "error");
    if (!budget.descuentoGlobalValido)
      return notify("El descuento global no puede superar el subtotal de trabajos activos.", "error");
      const request: FichaRequest = {
        clienteId: clientId,
        motoId: vehicleId,
        fechaIngreso: fechaIngreso || today(),
        fechaEntregaEstimada: fechaEntregaEstimada || undefined,
        kilometrajeIngreso: kilometrajeIngreso
          ? parseIntegerInput(kilometrajeIngreso)
          : undefined,
        observaciones: notes || undefined,
        descuentoGlobal,
        iva,
        trabajos: validWork.map((trabajo) => ({
          descripcion: trabajo.descripcion.trim(),
          precioUnitario: trabajo.precioUnitario,
          descuento: trabajo.descuento,
          descuentoPorcentaje: trabajo.descuentoPorcentaje,
          monedaOrigen: trabajo.monedaOrigen,
          precioOrigen: trabajo.monedaOrigen === "USD" ? trabajo.precioOrigen : trabajo.precioUnitario,
          descuentoOrigen: trabajo.monedaOrigen === "USD" ? trabajo.descuentoOrigen : trabajo.descuento,
          cotizacionUsd: trabajo.monedaOrigen === "USD" ? (rateForLine(trabajo) ?? trabajo.cotizacionUsd) : undefined,
          referenciaCotizacion: trabajo.monedaOrigen === "USD" ? trabajo.referenciaCotizacion : undefined,
          fechaCotizacion: trabajo.monedaOrigen === "USD" ? trabajo.fechaCotizacion : undefined,
          id: trabajo.id,
          estadoTrabajo: trabajo.estadoTrabajo ?? (trabajo.realizado ? "Realizado" : "Pendiente"),
          observacionTrabajo: trabajo.observacionTrabajo || undefined,
        })),
        revision: baseRef.current?.revision,
      };
    await submit(request, baseRef.current);
  };
  const submit = async (request: FichaRequest, base: FichaRequest | null) => {
    setSaving(true);
    try {
      const targetFichaId = persistedFichaId ?? fichaKey;
      let ficha = targetFichaId
        ? await api<FichaResponse>(`/fichas/${targetFichaId}`, {
            method: "PUT",
            body: JSON.stringify(request),
          })
        : await api<FichaResponse>("/fichas", {
            method: "POST",
          body: JSON.stringify(request),
        });
      setPersistedFichaId(ficha.id);
      setConflict(null);
      // Si fallan las fotos, el formulario queda con los ids ya guardados.
      applyFicha(ficha);
      if (photos.length) {
        await Promise.all(
          photos.map(async ({ file, idempotencyKey }) =>
            api(`/fichas/${ficha.id}/fotos`, {
              method: "POST",
              body: JSON.stringify({
                filename: file.name,
                contentType: "image/webp",
                base64: await readAsBase64(file),
                idempotencyKey,
              }),
            }),
          ),
        );
        ficha = await api<FichaResponse>(`/fichas/${ficha.id}`);
      }
      onSave(ficha);
    } catch (reason) {
      const targetId = persistedFichaId ?? fichaKey;
      if (reason instanceof ApiError && reason.code === "FICHA_MODIFICADA" && targetId && base) {
        try {
          const guardada = await api<FichaResponse>(`/fichas/${targetId}`);
          setConflict((previous) => ({ base, mia: request, guardada, intento: (previous?.intento ?? 0) + 1 }));
          return;
        } catch {
          // Si no se puede leer la versión guardada, queda el aviso de abajo.
        }
      }
      setConflict(null);
      notify(
        reason instanceof Error
          ? reason.message
          : "No fue posible guardar la ficha.",
        "error",
      );
    } finally {
      setSaving(false);
    }
  };
  return (
    <section className="order-form ficha-form-page avianto-ficha-form">
      <AviantoPageHeader
        title={editing ? "Editar ficha de trabajo" : "Nueva ficha de trabajo"}
        description={editing ? "Actualizá los trabajos y las condiciones." : "Buscá la moto por patente y cargá los trabajos a realizar."}
        actions={<button
          className="button secondary form-close"
          onClick={() =>
            isDirty ? setCloseConfirmation(true) : onClose()
          }
        >
          <X size={18} />
          Cerrar
        </button>}
      />
      {editing && !editable && (
        <p className="form-notice" role="status">
          {withinEditWindow
            ? `Esta ficha ya está en "${loadedEstado}". No se puede editar en este estado.`
            : plazo}
        </p>
      )}
        <div className="form-layout ficha-form-layout">
        <div className="form-stack">
         <section className="panel moto-data-card ficha-moto-card">
              <h2 className="form-section-title">1. Datos de la moto</h2>
             {currentVehicle && <div className="moto-data-profile">
               <div className="panel-head"><h3>Datos de la moto</h3><span className="muted">Información del Perfil</span></div>
               <dl className="record-detail">
                 <div><dt>Marca / modelo</dt><dd>{currentVehicle.marca} {currentVehicle.modelo}</dd></div>
                 <div><dt>Patente</dt><dd>{currentVehicle.patente}</dd></div>
                 <div><dt>Año</dt><dd>{currentVehicle.anio ?? "—"}</dd></div>
                 <div><dt>Kilometraje actual</dt><dd>{currentVehicle.kilometraje?.toLocaleString("es-AR") ?? "—"}</dd></div>
                 <div><dt>Estado</dt><dd>{currentVehicle.estado}</dd></div>
                 <div><dt>Observaciones</dt><dd className="multiline">{currentVehicle.observaciones || "—"}</dd></div>
               </dl>
             </div>}
             <div className="ficha-moto-fields">
               <div className="ficha-moto-field">
                 <label htmlFor="ficha-fecha-ingreso">Fecha ingreso</label>
                 <span className="ficha-moto-field-spacer" aria-hidden="true" />
                 <input id="ficha-fecha-ingreso" type="date" value={fechaIngreso} disabled={!editable || !hasFormPermission} onChange={(event) => setFechaIngreso(event.target.value)} />
               </div>
               <div className="ficha-moto-field">
                 <label htmlFor="ficha-entrega-estimada">Entrega estimada</label>
                 <span className="ficha-moto-field-spacer" aria-hidden="true" />
                 <input id="ficha-entrega-estimada" type="date" value={fechaEntregaEstimada} disabled={!editable || !hasFormPermission} onChange={(event) => setFechaEntregaEstimada(event.target.value)} />
               </div>
               <div className="ficha-moto-field">
                 <label htmlFor="ficha-kilometraje-ingreso">Kilometraje ingreso</label>
                 <small id="kilometraje-ingreso-help">{loadedEstado === "Entregada" ? "Este dato histórico no modifica el kilometraje actual." : "Debe ser igual o mayor al kilometraje actual registrado."}</small>
                 <input id="ficha-kilometraje-ingreso" type="text" inputMode="numeric" value={integerInput(kilometrajeIngreso)} disabled={!editable || !hasFormPermission} onChange={(event) => setKilometrajeIngreso(event.target.value)} placeholder="KM al ingresar" aria-describedby="kilometraje-ingreso-help" />
               </div>
             </div>
            </section>
           <section className="form-section">
             <div className="form-section-heading">
               <h2 className="form-section-title">2. Trabajos a realizar</h2>
              </div>
                          <div className="line-items">
              {trabajos.map((trabajo) => (
                  <div className={`line-item${workStateClass(trabajo.estadoTrabajo, trabajo.realizado)}${workOpen === trabajo.key ? " is-work-open" : ""}`} key={trabajo.key}>
                  <label className="line-descr">
                    Descripción
                    <div className="autocomplete-field">
                       <input
                        type="text"
                        ref={(element) => { workInputRefs.current[trabajo.key] = element; }}
                        value={trabajo.descripcion}
                        readOnly={trabajo.catalogo}
                        disabled={!editable || !hasFormPermission}
                        onFocus={() => { if (trabajo.catalogo) return; setWorkOpen(trabajo.key); setWorkQuery(trabajo.descripcion); workSearchController.current?.abort(); const controller = new AbortController(); workSearchController.current = controller; void api<TrabajoCatalogoResponse[]>("/configuracion/trabajos/autocomplete", { signal: controller.signal }, { q: trabajo.descripcion }).then(setWorkSuggestions).catch(() => { if (!controller.signal.aborted) setWorkSuggestions([]); }); }}
                        onBlur={() => window.setTimeout(() => setWorkOpen((key) => key === trabajo.key ? null : key), 120)}
                        onChange={(event) => {
                          if (trabajo.catalogo) return;
                          const input = event.target;
                          const descripcion = capitalizeFirst(input.value);
                          if (descripcion !== input.value) {
                            const { selectionStart, selectionEnd } = input;
                            input.value = descripcion;
                            input.setSelectionRange(selectionStart, selectionEnd);
                          }
                          updateLine(trabajo.key, { descripcion });
                          // La búsqueda lanzada al entrar al campo no debe pisar a la de lo que se escribe ahora.
                          workSearchController.current?.abort();
                          setWorkQuery(descripcion);
                          setWorkOpen(trabajo.key);
                        }}
                        placeholder="Ej.: Cambio de aceite"
                        autoComplete="off"
                      />
                        {workOpen === trabajo.key && <div className="suggestions">
                         {workSuggestions.length ? workSuggestions.map((option) => <button type="button" key={option.id} onMouseDown={(event) => event.preventDefault()} onClick={() => chooseTrabajo(trabajo.key, option)}><span>{option.descripcion}</span><small>{money(option.precioBase)}</small></button>) : <p>Sin trabajos coincidentes. Podés ingresar una descripción manual.</p>}
                      </div>}
                    </div>
                  </label>
                   <div className="line-price">
                     <label className="line-currency-label">Moneda
                       <select value={trabajo.monedaOrigen} disabled={!editable} onChange={(event) => changeLineCurrency(trabajo.key, event.target.value as "ARS" | "USD")}>
                         <option value="ARS">ARS · Peso</option>
                         <option value="USD" disabled={!selectedRate && trabajo.monedaOrigen !== "USD"}>USD · Dólar</option>
                       </select>
                     </label>
                     <label className="line-price-label">Precio en {trabajo.monedaOrigen}
                       <input
                         type="text"
                         inputMode="decimal"
                         value={priceDrafts[trabajo.key] ?? priceInput(trabajo.monedaOrigen === "USD" ? trabajo.precioOrigen : trabajo.precioUnitario)}
                         disabled={!editable}
                         onFocus={(event) => editarImporte(event.currentTarget, () => setPriceDrafts((all) => ({ ...all, [trabajo.key]: all[trabajo.key] ?? priceDraft(trabajo.monedaOrigen === "USD" ? trabajo.precioOrigen : trabajo.precioUnitario) })))}
                         onChange={(event) => {
                           const value = amountText(event.target.value);
                           setPriceDrafts((all) => ({ ...all, [trabajo.key]: value }));
                           updateLinePrice(trabajo, value);
                         }}
                         onBlur={() => setPriceDrafts((all) => {
                           const next = { ...all };
                           delete next[trabajo.key];
                           return next;
                         })}
                       />
                     </label>
                  </div>
                   <div className="line-total">
                     <span>Total</span>
                     <strong>
                       {lineAmounts(trabajo).precio > 0
                         ? lineAmounts(trabajo).format(lineAmounts(trabajo).neto)
                         : "A definir"}
                     </strong>
                   </div>
                    {hasFormPermission ? <label className={`line-check work-state-check${editable ? "" : " action-unavailable"}`}>
                    <input
                      className="work-state-input"
                      type="checkbox"
                      checked={trabajo.estadoTrabajo === "Realizado" || trabajo.realizado}
                       onChange={(event) => {
                           if (trabajo.estadoTrabajo === "Cancelado") {
                             setActionNotice({ title: "Cambiar estado del trabajo", reason: "Este trabajo está Cancelado y no se puede reactivar desde el formulario.", nextStep: "Conservá el motivo en el historial; si se necesita otra tarea, agregala como un trabajo nuevo." });
                             return;
                           }
                           const blocked = formActionNotice("Cambiar estado del trabajo");
                           if (blocked) {
                             setActionNotice(blocked);
                             return;
                           }
                           if (event.target.checked && loadedEstado === "Pendiente") {
                           setStartWorkConfirmation(trabajo.key);
                           return;
                         }
                         updateLine(trabajo.key, { realizado: event.target.checked, estadoTrabajo: event.target.checked ? "Realizado" : "Pendiente" });
                       }}
                      />
                    <span className="work-state-box" aria-hidden="true"><Check size={14} strokeWidth={3} /></span>
                    Realizado
                   </label> : <span className="line-check work-state-check" aria-label={trabajo.estadoTrabajo === "Realizado" || trabajo.realizado ? "Trabajo realizado" : "Trabajo pendiente"}><span className="work-state-box" aria-hidden="true"><Check size={14} strokeWidth={3} /></span>Realizado</span>}
                    <div className={`line-observation${expandedObservations.has(trabajo.key) ? " is-expanded" : ""}`}>
                      <div className="line-observation-head">
                        <span>Observación del trabajo</span>
                    {hasFormPermission && <button type="button" className={`line-observation-toggle${editable ? "" : " action-unavailable"}`} aria-expanded={expandedObservations.has(trabajo.key)} aria-controls={`work-observation-${trabajo.key}`} onClick={() => tryFormAction("Editar observación", () => toggleObservation(trabajo.key))}>
                          {expandedObservations.has(trabajo.key) ? "Contraer" : trabajo.observacionTrabajo?.trim() ? "Editar observación" : "Agregar observación"}
                        </button>}
                      </div>
                      {expandedObservations.has(trabajo.key) ? <textarea
                        id={`work-observation-${trabajo.key}`}
                        rows={2}
                        value={trabajo.observacionTrabajo ?? ""}
                        onChange={(event) => updateLine(trabajo.key, { observacionTrabajo: event.target.value })}
                        placeholder="Ej.: revisar transmisión antes de entregar"
                        disabled={!editable || !hasFormPermission}
                      /> : trabajo.observacionTrabajo?.trim() ? <p className="line-observation-preview multiline">{trabajo.observacionTrabajo}</p> : null}
                    </div>
                   {hasFormPermission && <button
                     type="button"
                     className="line-delete"
                     aria-label="Eliminar trabajo"
                     title="Eliminar trabajo"
                    onClick={() => tryFormAction("Eliminar trabajo", () => setTrabajos((all) => all.filter((line) => line.key !== trabajo.key)))}
                  >
                    <X size={18} />
                  </button>}
                </div>
               ))}
             </div>
             {hasFormPermission && <div className="section-add-row"><button className={`text-button section-add-button section-add-after-list${editable ? "" : " action-unavailable"}`} type="button" onClick={() => tryFormAction("Agregar trabajo", () => addTrabajo())}><Plus size={17} />Agregar trabajo</button></div>}
            </section>
          <section className="form-section ficha-budget-step" aria-labelledby="ficha-budget-title">
            <header className="ficha-budget-heading">
              <div>
                <span className="ficha-budget-kicker">03 · PRESUPUESTO</span>
                <h2 id="ficha-budget-title" className="form-section-title">Presupuesto</h2>
                <p>Aplicá descuentos por trabajo y revisá el total actualizado.</p>
              </div>
              <span className="ficha-budget-count">{trabajos.filter((trabajo) => trabajo.estadoTrabajo !== "Cancelado").length} trabajos activos</span>
            </header>
            <div className="ficha-budget-lines" aria-label="Descuentos unitarios por trabajo">
              {trabajos.length ? trabajos.map((trabajo) => (
                <article className="ficha-budget-line" key={trabajo.key}>
                  <div className="ficha-budget-line-copy">
                    <h3>{trabajo.descripcion || "Trabajo sin descripción"}{trabajo.estadoTrabajo === "Cancelado" ? " · Cancelado" : ""}</h3>
                    <span>Precio unitario · {lineAmounts(trabajo).format(lineAmounts(trabajo).precio)}</span>
                  </div>
                  <label className="ficha-budget-discount">
                    Descuento unitario
                    <span className="ficha-budget-percentage">
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="0.01"
                        inputMode="decimal"
                        aria-label={`Descuento unitario porcentual para ${trabajo.descripcion || "el trabajo"}`}
                        aria-describedby={`line-discount-amount-${trabajo.key}`}
                        value={discountDrafts[trabajo.key] ?? String(trabajo.descuentoPorcentaje)}
                        disabled={!editable || trabajo.estadoTrabajo === "Cancelado"}
                        onFocus={() => setDiscountDrafts((all) => ({ ...all, [trabajo.key]: all[trabajo.key] ?? String(trabajo.descuentoPorcentaje) }))}
                        onChange={(event) => {
                          setDiscountDrafts((all) => ({ ...all, [trabajo.key]: event.target.value }));
                          updateLineDiscountPercentage(trabajo, event.target.value);
                        }}
                        onBlur={() => setDiscountDrafts((all) => {
                          const next = { ...all };
                          delete next[trabajo.key];
                          return next;
                        })}
                      />
                      <span aria-hidden="true">%</span>
                    </span>
                    <small id={`line-discount-amount-${trabajo.key}`}>
                      {trabajo.descuento > 0 ? `Descuento: −${lineAmounts(trabajo).format(lineAmounts(trabajo).descuento)}` : "Sin descuento"}
                    </small>
                  </label>
                  <div className="ficha-budget-line-total">
                    <span>Total del trabajo</span>
                    <strong>{trabajo.estadoTrabajo === "Cancelado"
                      ? "—"
                      : lineAmounts(trabajo).precio > 0
                        ? lineAmounts(trabajo).format(lineAmounts(trabajo).neto)
                        : "A definir"}</strong>
                  </div>
                </article>
              )) : <p className="summary-empty">Agregá trabajos para ver el presupuesto.</p>}
            </div>
            <section className="ficha-budget-parts" aria-label="Repuestos y accesorios vinculados">
              <div>
                <h3>Repuestos y accesorios</h3>
                <span>Importes vinculados que se suman al total</span>
              </div>
              <strong>{paymentAmount(repuestosTotal)}</strong>
            </section>
            <label className="iva-toggle ficha-budget-iva">
              <input
                type="checkbox"
                checked={iva}
                disabled={!editable || !hasFormPermission}
                onChange={(event) => setIva(event.target.checked)}
              />
              <span><strong>Aplicar IVA</strong><small>21% sobre los trabajos después de los descuentos</small></span>
            </label>
            <BudgetBreakdown
              subtotalTrabajos={subtotal}
              totalRepuestos={repuestosTotal}
              descuentoGlobal={descuentoGlobal}
              baseImponibleTrabajos={budget.baseImponibleTrabajos}
              iva={ivaVal}
              totalPresupuesto={totalPresupuesto}
              totalesPorMoneda={totalesPorMoneda}
              descuentoGlobalError={descuentoGlobalExcedeSubtotal ? "El descuento supera el subtotal de trabajos activos." : undefined}
              descuentoControl={<input className="ficha-budget-global-discount" type="text" inputMode="decimal" aria-label="Descuento global en pesos" aria-invalid={descuentoGlobalExcedeSubtotal} aria-describedby={descuentoGlobalExcedeSubtotal ? "budget-global-discount-error" : undefined} value={globalDiscountDraft ?? priceInput(descuentoGlobal)} disabled={!editable || !hasFormPermission} onFocus={(event) => editarImporte(event.currentTarget, () => setGlobalDiscountDraft(priceDraft(descuentoGlobal)))} onChange={(event) => { const value = amountText(event.target.value); const parsed = parsePrice(value); const capped = roundMoney(Math.min(subtotal, Math.max(0, parsed))); setGlobalDiscountDraft(parsed > subtotal ? String(capped) : value); setDescuentoGlobal(capped); }} onBlur={() => setGlobalDiscountDraft(null)} />}
            />
          </section>
          <section className="form-section">
             <h2 className="form-section-title">4. Fotos y observaciones</h2>
            <label>
              Observaciones
              <textarea
                value={notes}
                disabled={!editable || !hasFormPermission}
                onChange={(event) => setNotes(event.target.value)}
                placeholder="Describí la falla o los detalles detectados."
              />
            </label>
            <input
              ref={photoInput}
              hidden
              type="file"
              accept="image/*"
              multiple
              onChange={(event) =>
                void attachPhotos(Array.from(event.target.files ?? []))
              }
            />
            {hasFormPermission && <button
              className={`photo-button${editable ? "" : " action-unavailable"}`}
              type="button"
              onClick={() => tryFormAction(editing ? "Agregar fotos" : "Adjuntar fotos", () => photoInput.current?.click())}
              aria-disabled={!editable}
            >
              <Camera size={19} />
              {editing ? "Agregar más fotos" : "Adjuntar fotos"}
              <small>Se convierten a WebP antes de guardar.</small>
            </button>}
            {existing.length > 0 && (
              <div className="photo-previews existing">
                {existing.map((photo) => (
                  <ExistingPhoto key={photo.id} photo={photo} />
                ))}
              </div>
            )}
            {photos.length > 0 && (
              <div className="photo-previews">
                {photos.map((photo) => (
                  <figure key={photo.url}>
                    <img
                      src={photo.url}
                      alt="Vista previa de la foto adjunta"
                    />
                    {hasFormPermission && <button
                      type="button"
                      onClick={() => tryFormAction("Quitar foto", () => removePhoto(photo.url))}
                      aria-label="Quitar foto"
                    >
                      <X size={16} />
                    </button>}
                  </figure>
                ))}
              </div>
            )}
          </section>
        </div>
        <aside className="summary ficha-summary">
          <h2 className="form-section-title">Resumen de la ficha</h2>
          <dl className="summary-facts">
            <div><dt>Cliente</dt><dd>{currentVehicle?.propietario ?? "Sin seleccionar"}</dd></div>
            <div><dt>Moto</dt><dd>{currentVehicle ? `${currentVehicle.marca} ${currentVehicle.modelo}` : "Sin seleccionar"}</dd></div>
            <div><dt>Dominio</dt><dd>{currentVehicle?.patente ?? "—"}</dd></div>
            <div><dt>Ingreso</dt><dd>{fechaIngreso || "—"}</dd></div>
            <div><dt>Entrega estimada</dt><dd>{fechaEntregaEstimada || "—"}</dd></div>
          </dl>
          <section className="summary-group">
            <h3>Cotización para nuevos trabajos USD</h3>
            <label className="exchange-rate-select">Tipo de cambio
              <select value={selectedRateCode} disabled={exchangeRatesLoading || !exchangeRates.length} onChange={(event) => setSelectedRateCode(event.target.value as ExchangeRateResponse["codigo"])}>
                <option value="OFICIAL">Oficial</option>
                <option value="BLUE">Blue</option>
                <option value="MEP">MEP · Dólar Bolsa</option>
              </select>
            </label>
            {exchangeRatesLoading && <p className="summary-empty" role="status">Consultando cotizaciones…</p>}
            {exchangeRateError && <div className="exchange-rate-error" role="alert"><span>{exchangeRateError}</span><button type="button" className="text-button" onClick={refreshExchangeRates}>Reintentar</button></div>}
            {selectedRate && <p className="exchange-rate-caption">Venta {foreignMoney(selectedRate.venta, "ARS")} por USD · {selectedRate.fuente} · actualizado {new Date(selectedRate.fechaActualizacion).toLocaleString("es-AR")}</p>}
            <p className="exchange-rate-caption">Los dólares se presupuestan y se cobran en dólares. La cotización queda guardada como referencia y reparte el descuento global entre las dos monedas.</p>
          </section>
          <section className="summary-group">
            <h3>Trabajos y servicios</h3>
            <div className="summary-work-list" aria-label="Trabajos de la ficha">
              {trabajos.length ? trabajos.map((trabajo) => (
                <div key={trabajo.key} className={`summary-work${workStateClass(trabajo.estadoTrabajo, trabajo.realizado)}${trabajo.estadoTrabajo === "Cancelado" ? " cancelled" : ""}`}>
                  <div className="summary-work-head"><strong>{trabajo.descripcion || "Trabajo sin descripción"}</strong><strong>{trabajo.estadoTrabajo === "Cancelado" ? "—" : lineAmounts(trabajo).format(lineAmounts(trabajo).neto)}</strong></div>
                  <div className="summary-work-total"><small>Precio {lineAmounts(trabajo).format(lineAmounts(trabajo).precio)}{trabajo.descuento > 0 && ` · Desc. ${trabajo.descuentoPorcentaje}% (${lineAmounts(trabajo).format(lineAmounts(trabajo).descuento)})`}</small><small className="work-state-label">{trabajo.estadoTrabajo === "Realizado" || trabajo.realizado ? "Realizado" : trabajo.estadoTrabajo ?? "Pendiente"}</small></div>
                  {trabajo.observacionTrabajo && <small className="multiline">{trabajo.observacionTrabajo}</small>}
                </div>
              )) : <p className="summary-empty">Agregá trabajos para ver su desglose.</p>}
            </div>
          </section>
          {notes && <section className="summary-group"><h3>Observaciones</h3><p className="summary-note multiline">{notes}</p></section>}
          <section className="summary-group">
            <h3>Repuestos y accesorios</h3>
            {linkedRepuestos === null ? <p className="summary-empty">Cargando pedidos vinculados…</p> : linkedRepuestos.length ? <div className="summary-linked-orders">{linkedRepuestos.map((pedido) => (
              <article key={pedido.id} className={`summary-linked-order${pedido.estado === "Cancelado" ? " cancelled" : ""}`}>
                <div className="summary-linked-order-head"><strong>{pedido.numero}</strong><StatusBadge status={pedido.estado} /></div>
                <small>{pedido.proveedor ? `Proveedor: ${pedido.proveedor}` : "Sin proveedor"}</small>
                <div className="summary-order-items">{pedido.items.map((item) => <div key={item.id} className={item.estado === "Cancelado" ? "cancelled" : ""}><span>{item.descripcion} · {item.tipo} · {Number(item.cantidad)} u. · {item.estado}</span><strong>{montoEn(item.subtotalVenta, item.moneda)}</strong></div>)}</div>
                {pedido.observaciones && <small className="multiline">{pedido.observaciones}</small>}
                <div className="summary-work-total"><span>Total pedido</span><strong>{pedido.estado === "Cancelado" ? "—" : pesosYDolares(pedido.totalVenta, pedido.totalVentaUsd)}</strong></div>
              </article>
            ))}</div> : <p className="summary-empty">Los pedidos de repuestos aparecerán aquí cuando se vinculen a esta ficha.</p>}
          </section>
          <BudgetTotals className="ficha-summary-total" totalPresupuesto={totalPresupuesto} totalesPorMoneda={totalesPorMoneda} />
          {hasFormPermission && <button
            className={`button primary large${editable ? "" : " action-unavailable"}`}
            disabled={saving}
            onClick={() => void save()}
          >
            <Save size={19} />
            {saving
              ? "Guardando..."
              : editing
                ? "Guardar cambios"
                : "Guardar ficha"}
          </button>}
        </aside>
      </div>
      <StickyActionBar className="ficha-mobile-actions">
        <button type="button" className="button secondary" onClick={() => isDirty ? setCloseConfirmation(true) : onClose()}><X size={18} />Cancelar</button>
        {hasFormPermission && <button type="button" className={`button primary${editable ? "" : " action-unavailable"}`} disabled={saving} onClick={() => void save()}><Save size={18} />{saving ? "Guardando..." : editing ? "Guardar cambios" : "Guardar ficha"}</button>}
      </StickyActionBar>
      <ConfirmModal
        open={duplicateWork !== null}
        title="Trabajo ya agregado"
        body={`“${duplicateWork?.trabajo.descripcion ?? "Este trabajo"}” ya está en la ficha. Podés agregarlo nuevamente si corresponde a otra tarea o reparación.`}
        confirmLabel="Agregar nuevamente"
        variant="success"
        onClose={() => setDuplicateWork(null)}
        onConfirm={() => {
          if (!duplicateWork) return;
          chooseTrabajo(duplicateWork.key, duplicateWork.trabajo, true);
          setDuplicateWork(null);
        }}
      />
      <ActionNoticeDialog notice={actionNotice} onClose={() => setActionNotice(null)} />
      {conflict && <FichaConflictDialog
        key={conflict.intento}
        base={conflict.base}
        mia={conflict.mia}
        guardada={draftDeFicha(conflict.guardada)}
        saving={saving}
        onClose={() => setConflict(null)}
        onDiscard={() => { applyFicha(conflict.guardada); setConflict(null); }}
        onSave={(request) => void submit(request, draftDeFicha(conflict.guardada))}
      />}
      <ConfirmModal
        open={closeConfirmation}
        title="¿Cerrar ficha?"
        body={editing ? "Hay cambios sin guardar en esta ficha. Si cerrás ahora, se descartarán." : "Hay información cargada en esta ficha. Si cerrás ahora, se descartará el borrador."}
        confirmLabel="Sí, cerrar ficha"
        onClose={() => setCloseConfirmation(false)}
        onConfirm={onClose}
      />
      <ConfirmModal
        open={startWorkConfirmation !== null}
        title="Iniciar ficha"
        body="Esta ficha se marcará como En Proceso si realizás un trabajo."
        confirmLabel="Marcar en proceso"
        variant="success"
        onClose={() => setStartWorkConfirmation(null)}
        onConfirm={() => {
          const key = startWorkConfirmation;
          setStartWorkConfirmation(null);
          if (key) void startWork(key);
        }}
      />
    </section>
  );
}
