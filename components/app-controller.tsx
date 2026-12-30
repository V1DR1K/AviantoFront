"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AppShell } from "./app-shell";
import { FichaForm } from "./ficha-form";
import { ProfilesView } from "./profiles-view";
import {
  Dashboard,
  FichaDetail,
  FichasView,
  ReportsView,
  ServicesView,
  VentasView,
} from "./views";
import { VentaFichaDetail } from "./venta-ficha-detail";
import { MotoDetail } from "./moto-detail";
import { RepuestoDetail, RepuestosView } from "./repuestos-view";
import { TransferenciasView } from "./transferencias-view";
import { ConfirmModal, Toast, type Notify, type ToastState } from "./ui";
import { opcionesEliminarFicha, parametrosEliminarFicha, type ConfirmOption } from "../lib/ficha-eliminacion";
import { AdminView, SettingsView } from "./admin-view";
import { TrabajosCatalogoView } from "./trabajos-catalogo-view";
import type { FichaResponse, NextServiceResponse, VentaFichaResponse } from "../lib/types";
import { LoginView } from "./login-view";
import { IntakeView } from "./intake-view";
import { WikiView } from "./wiki-view";
import {
  clearSession,
  decodeAccessExpiry,
  getSession,
  logout,
  refreshSession,
  type AuthSession,
} from "../lib/auth";
import { api } from "../lib/api";
import { serviceDue } from "../lib/service-aviso";
import { SinRespuestaError } from "../lib/http";
import { normalizeNavigationPage, pagePermission } from "./avianto-navigation";
import { PermissionsProvider } from "./permissions-context";
import { etiquetaVolver, rutaDeVuelta } from "../lib/navegacion";
import { RolesView } from "./roles-view";

// Una página se abre solo si el usuario tiene el permiso de menú que la habilita.
const canOpenPage = (session: AuthSession, page: string) => {
  const permission = pagePermission[normalizeNavigationPage(page)];
  return !permission || (session.user.permisos ?? []).includes(permission);
};

type RouteState = {
  page: string;
  fichaId?: string;
  saleId?: string;
  motoId?: string;
  repuestoId?: string;
  initialClientId?: string;
  initialMotoId?: string;
  initialFichaId?: string;
  initialPlate?: string;
  intake?: boolean;
  returnTo?: string;
  tab?: "general" | "client" | "services" | "fichas" | "repuestos" | "venta";
  invalid?: boolean;
};

const safeReturnTo = (value: string | null) =>
  value && value.startsWith("/") && !value.startsWith("//") ? value : undefined;

const confirmationError = (reason: unknown) =>
  reason instanceof Error ? reason.message : "No fue posible completar la acción.";

function routeState(pathname: string, search: string): RouteState {
  const segments = pathname.split("/").filter(Boolean).map(decodeURIComponent);
  const query = new URLSearchParams(search);
  const returnTo = safeReturnTo(query.get("returnTo"));
  const base = query.get("base");
  const requestedTab = query.get("tab");
  const tab = ["general", "client", "services", "fichas", "repuestos", "venta"].includes(requestedTab ?? "") ? requestedTab as RouteState["tab"] : undefined;
  const initialClientId = query.get("clienteId") || undefined;
  const initialMotoId = query.get("motoId") || undefined;
  const initialFichaId = query.get("fichaId") || undefined;
  const initialPlate = query.get("dominio") || undefined;

  if (!segments.length) return { page: "dashboard" };
  if (segments[0] === "login" && segments.length === 1) return { page: "login" };
  if (segments[0] === "app" && segments.length === 1) return { page: "dashboard" };
  if (segments[0] === "perfiles" && segments[1] === "nuevo" && segments.length === 2) {
    return { page: "profiles", intake: true, returnTo: returnTo || "/perfiles", initialPlate };
  }
  if (segments[0] === "ingresar" && segments.length === 1) return { page: base === "sales" ? "sales" : base === "taller" ? "taller-dashboard" : base === "profiles" ? "profiles" : "dashboard", intake: true, returnTo, initialPlate };
  if (segments[0] === "perfiles" && segments.length === 1) return { page: "profiles" };
  if (segments[0] === "motos" && segments.length === 2) return { page: "profile", motoId: segments[1], returnTo, tab };
  if (segments[0] === "fichas" && segments[1] === "nueva" && segments.length === 2) {
    return { page: "create", initialClientId, initialMotoId, returnTo };
  }
  if (segments[0] === "fichas" && segments.length === 3 && segments[2] === "editar") {
    return { page: "edit", fichaId: segments[1], returnTo };
  }
  if (segments[0] === "fichas" && segments.length === 2) return { page: "fichas", fichaId: segments[1], returnTo };
  if (segments[0] === "fichas" && segments.length === 1) return { page: "orders" };
  if (segments[0] === "repuestos" && segments[1] === "nuevo" && segments.length === 2) {
    return { page: "repuesto-create", initialClientId, initialMotoId, initialFichaId, returnTo };
  }
  if (segments[0] === "repuestos" && segments.length === 2) return { page: "repuesto", repuestoId: segments[1], returnTo };
  if (segments[0] === "repuestos" && segments.length === 1) return { page: "repuestos" };
  if (segments[0] === "ventas" && segments.length === 2) return { page: "sale", saleId: segments[1], returnTo };
  if (segments[0] === "administracion" && segments.length === 1) return { page: "settings" };

  const pages: Record<string, string> = {
    transferencias: "transfers",
    clientes: "clients",
    motos: "vehicles",
    controles: "catalog",
    trabajos: "trabajos",
    auditoria: "audit",
    administracion: "settings",
    roles: "roles",
    services: "services",
    reportes: "reports",
    taller: "taller-dashboard",
    ventas: "sales",
    wiki: "wiki",
  };
  const page = segments.length === 1 ? pages[segments[0]] : undefined;
  return page ? { page } : { page: "dashboard", invalid: true };
}

const pathForPage = (page: string) => ({
  dashboard: "/app",
  profiles: "/perfiles",
  transfers: "/transferencias",
  repuestos: "/repuestos",
  clients: "/clientes",
  vehicles: "/motos",
  catalog: "/controles",
  trabajos: "/trabajos",
  audit: "/auditoria",
  settings: "/administracion",
  roles: "/roles",
  services: "/services",
    reports: "/reportes",
    intake: "/ingresar",
    sales: "/ventas",
    "taller-dashboard": "/taller",
    "ventas-dashboard": "/ventas",
    wiki: "/wiki",
    orders: "/fichas",
}[page] ?? "/");

export function AppController() {
  const pathname = usePathname();
  const router = useRouter();
  const urlSearch = useSyncExternalStore(
    (onStoreChange) => {
      const onPopState = () => onStoreChange();
      window.addEventListener("popstate", onPopState);
      return () => window.removeEventListener("popstate", onPopState);
    },
    () => window.location.search,
    () => "",
  );
  const [session, setSession] = useState<AuthSession | null | undefined>(undefined);
  const [refreshKey, setRefreshKey] = useState(0);
  const [confirmation, setConfirmation] = useState<{
    title: string;
    body: string;
    confirmLabel: string;
    successMessage: string;
    variant?: "danger" | "success";
    options?: ConfirmOption[];
    action: (option?: string) => void | Promise<unknown>;
  } | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const lastToast = useRef<{ message: string; tone: ToastState["tone"]; at: number } | null>(null);
  const notify = useCallback<Notify>((message, tone = "success") => {
    const now = Date.now();
    if (lastToast.current?.message === message && lastToast.current.tone === tone && now - lastToast.current.at < 500) return;
    lastToast.current = { message, tone, at: now };
    setToast({ message, tone });
  }, []);
  // Con una ficha sin guardar, salir por el menú pide confirmación.
  const unsavedFicha = useRef(false);
  const [pendingExit, setPendingExit] = useState<{ go: () => void } | null>(null);
  const markUnsavedFicha = useCallback((dirty: boolean) => { unsavedFicha.current = dirty; }, []);
  const route = routeState(pathname || "/", urlSearch);

  useEffect(() => {
    const bootstrap = async () => {
      if (!getSession()) return setSession(null);
      // Sin conexión la sesión sigue guardada: se muestra el ingreso y recargando se recupera.
      const sinConexion = () => {
        notify("No se pudo conectar con el servidor. Revisá la conexión y recargá la página.", "error");
        setSession(null);
      };
      let next: AuthSession | null;
      try {
        next = await refreshSession();
      } catch {
        return sinConexion();
      }
      if (!next) {
        notify("Tu sesión expiró. Ingresá nuevamente para continuar.", "warning");
        return setSession(null);
      }
      try {
        const user = await api<AuthSession["user"]>("/auth/me");
        const verified = { ...next, user };
        sessionStorage.setItem("avianto.session", JSON.stringify(verified));
        setSession(verified);
      } catch (reason) {
        // fetch avisa con TypeError cuando no hay red: eso no invalida la sesión.
        if (reason instanceof SinRespuestaError || reason instanceof TypeError) return sinConexion();
        clearSession();
        setSession(null);
      }
    };
    void bootstrap();
    const expired = () => {
      const message = "Tu sesión expiró. Ingresá nuevamente para continuar.";
      notify(message, "warning");
      setSession(null);
    };
    window.addEventListener("avianto:session-expired", expired);
    const apiError = (event: Event) => {
      const detail = (event as CustomEvent<{ message?: string }>).detail;
      notify(detail?.message ?? "No fue posible completar la operación.", "error");
    };
    window.addEventListener("avianto:api-error", apiError);
    const downloadSuccess = (event: Event) => {
      const filename = (event as CustomEvent<{ filename?: string }>).detail?.filename;
      notify(filename ? `${filename} descargado.` : "Archivo descargado.");
    };
    window.addEventListener("avianto:download-success", downloadSuccess);
    return () => {
      window.removeEventListener("avianto:session-expired", expired);
      window.removeEventListener("avianto:api-error", apiError);
      window.removeEventListener("avianto:download-success", downloadSuccess);
    };
  }, [notify]);

  // Motos con el service vencido: alimenta el contador del menú y el aviso de Inicio. Se refresca al cambiar de pantalla.
  const [servicesVencidos, setServicesVencidos] = useState(0);
  const veServices = Boolean(session?.user.permisos?.includes("services.ver") && session.user.permisos.includes("menu.services"));
  useEffect(() => {
    if (!veServices) return;
    const controller = new AbortController();
    void api<NextServiceResponse[]>("/services/proximos", { signal: controller.signal })
      .then((rows) => setServicesVencidos(rows.filter(serviceDue).length))
      .catch(() => { /* Sin respuesta se conserva el último valor; la pantalla Services informa el error. */ });
    return () => controller.abort();
  }, [veServices, pathname]);
  const pendientes = veServices ? servicesVencidos : 0;
  useEffect(() => {
    if (!session) return;
    const sessionRef = { value: session };
    const tick = () => {
      const exp = decodeAccessExpiry(sessionRef.value.accessToken);
      if (!exp) return;
      const remaining = exp - Date.now();
      if (remaining <= 60_000) void refreshSession().then((next) => {
        if (next) setSession(next);
        else {
          notify("Tu sesión expiró. Ingresá nuevamente para continuar.", "warning");
          setSession(null);
        }
      }).catch(() => undefined); // Sin conexión se conserva la sesión y se prueba en el próximo ciclo.
    };
    const id = window.setInterval(tick, 60_000);
    return () => window.clearInterval(id);
  }, [notify, session]);

  useEffect(() => {
    if (route.invalid) router.replace("/app");
    if (session && route.page === "login") router.replace("/app");
    if (session && !canOpenPage(session, route.page)) {
      router.replace("/app");
    }
  }, [route.invalid, route.page, router, session]);

  if (session === undefined) return null;
  if (!session) return <><LoginView notify={notify} onAuthenticated={setSession} /><Toast notification={toast} onClose={() => setToast(null)} /></>;

  const navigate = (path: string) => router.push(path);
  // Se lee al hacer clic: la pantalla actual con todo su recorrido, para poder volver a ella.
  const aqui = (tab?: RouteState["tab"]) => rutaDeVuelta(window.location.pathname, window.location.search, tab);
  const navigatePage = (page: string) => {
    if (!canOpenPage(session, page)) return navigate("/app");
    navigate(pathForPage(page));
  };
  const guardExit = (go: () => void) => {
    if (unsavedFicha.current) setPendingExit({ go });
    else go();
  };
  const openFicha = (ficha: FichaResponse, returnTo?: string) => { const params = new URLSearchParams(); if (returnTo) params.set("returnTo", returnTo); navigate(`/fichas/${ficha.id}${params.size ? `?${params}` : ""}`); };
  const openMoto = (id: string, returnTo?: string, tab?: RouteState["tab"]) => { const params = new URLSearchParams(); if (returnTo) params.set("returnTo", returnTo); if (tab) params.set("tab", tab); navigate(`/motos/${id}${params.size ? `?${params}` : ""}`); };
  const openRepuesto = (repuesto: { id: string }, returnTo?: string) => { const params = new URLSearchParams(); if (returnTo) params.set("returnTo", returnTo); navigate(`/repuestos/${repuesto.id}${params.size ? `?${params}` : ""}`); };
  const openSaleById = (id: string, returnTo?: string) => { const params = new URLSearchParams(); if (returnTo) params.set("returnTo", returnTo); navigate(`/ventas/${id}${params.size ? `?${params}` : ""}`); };
  const openSale = (sale: VentaFichaResponse, returnTo?: string) => openSaleById(sale.id, returnTo);
  const openSaleForMoto = (motoId: string, returnTo?: string) => {
    void api<VentaFichaResponse>(`/motovehiculos/${motoId}/venta`)
      .then((sale) => openSale(sale, returnTo))
      .catch((reason) => notify(confirmationError(reason), "error"));
  };
  const createFichaForMoto = (prefill: { motoId: string; clienteId?: string | null }, returnTo = `/motos/${prefill.motoId}?tab=fichas`) => {
    const params = new URLSearchParams({ motoId: prefill.motoId });
    params.set("returnTo", returnTo);
    navigate(`/fichas/nueva?${params}`);
  };
  const createRepuestoForMoto = (prefill: { motoId: string; clienteId?: string | null; fichaId?: string }, returnTo = `/motos/${prefill.motoId}?tab=repuestos`) => {
    const params = new URLSearchParams({ motoId: prefill.motoId });
    if (prefill.clienteId) params.set("clienteId", prefill.clienteId);
    if (prefill.fichaId) params.set("fichaId", prefill.fichaId);
    params.set("returnTo", returnTo);
    navigate(`/repuestos/nuevo?${params}`);
  };
  const openRepuestoById = (id: string, returnTo?: string) => openRepuesto({ id }, returnTo);
  // Justo después de ingresar la ruta sigue siendo /login: se muestra Inicio y no otra pantalla.
  const currentPage = route.page !== "login" && canOpenPage(session, route.page) ? route.page : "dashboard";
  let content: ReactNode;
  if (currentPage === "create") {
      content = route.initialMotoId ? <FichaForm onDirtyChange={markUnsavedFicha} isAdministrator={session.user.rol === "ADMINISTRACION"} key={`${pathname}?${urlSearch}`} initialMotoId={route.initialMotoId} onClose={() => navigate(route.returnTo || "/perfiles")} onSave={(ficha) => { notify("Ficha creada correctamente."); setRefreshKey((key) => key + 1); openFicha(ficha, route.returnTo); }} notify={notify} /> : <ProfilesView onIntake={(plate) => navigate(`/ingresar?returnTo=%2Fperfiles&base=profiles${plate ? `&dominio=${encodeURIComponent(plate)}` : ""}`)} onOpen={openMoto} onOpenSale={(id) => openSaleForMoto(id, "/perfiles")} notify={notify} />;
  } else if (currentPage === "edit" && route.fichaId) {
     content = <FichaForm onDirtyChange={markUnsavedFicha} isAdministrator={session.user.rol === "ADMINISTRACION"} key={route.fichaId} fichaKey={route.fichaId} onClose={() => navigate(route.returnTo || "/fichas")} onSave={() => { notify("Ficha actualizada correctamente."); setRefreshKey((key) => key + 1); navigate(route.returnTo || "/fichas"); }} notify={notify} />;
  } else if (currentPage === "dashboard") {
        content = <Dashboard onIntake={() => navigate("/ingresar?returnTo=%2Fapp&base=dashboard")} onSelect={(ficha) => openFicha(ficha, "/app")} onOpenMoto={(id) => openMoto(id, "/app")} userName={session.user.nombre} servicesPendientes={pendientes} onOpenServices={() => navigate("/services")} notify={notify} />;
  } else if (currentPage === "taller-dashboard") {
        content = <Dashboard initialSection="taller" onIntake={() => navigate("/ingresar?returnTo=%2Ftaller&base=taller")} onSelect={(ficha) => openFicha(ficha, "/taller")} onOpenMoto={(id) => openMoto(id, "/taller")} userName={session.user.nombre} servicesPendientes={pendientes} onOpenServices={() => navigate("/services")} notify={notify} />;
  } else if (currentPage === "sales") {
      content = <VentasView onIntake={() => navigate("/ingresar?returnTo=%2Fventas&base=sales")} onOpenMoto={(id) => openMoto(id, "/ventas")} onOpenSale={(sale) => openSale(sale, "/ventas")} notify={notify} />;
  } else if (currentPage === "sale" && route.saleId) {
      content = <VentaFichaDetail fichaKey={route.saleId} backLabel={etiquetaVolver(route.returnTo, "Volver a ventas")} onBack={() => navigate(route.returnTo || "/ventas")} onOpenMoto={(id) => openMoto(id, aqui(), "venta")} notify={notify} />;
  } else if (currentPage === "profiles") {
       content = <ProfilesView onIntake={(plate) => navigate(`/ingresar?returnTo=%2Fperfiles&base=profiles${plate ? `&dominio=${encodeURIComponent(plate)}` : ""}`)} onOpen={openMoto} onOpenSale={(id) => openSaleForMoto(id, "/perfiles")} notify={notify} />;
  } else if (currentPage === "wiki") {
      content = <WikiView />;
  } else if (currentPage === "orders") {
       content = <FichasView isAdministrator={session.user.rol === "ADMINISTRACION"} key={refreshKey} onNewOrder={() => navigate("/perfiles")} onSelect={(ficha) => openFicha(ficha, "/fichas")} onOpenMoto={(id) => openMoto(id, "/fichas")} onEdit={(ficha) => navigate(`/fichas/${ficha.id}/editar?returnTo=%2Ffichas`)} onDelete={(ficha, puedeEliminarPagos) => setConfirmation({ options: puedeEliminarPagos ? opcionesEliminarFicha : undefined, title: "Aviso: baja lógica de ficha", body: `Vas a dar de baja la ficha ${ficha.numero} (${ficha.estado}).${puedeEliminarPagos ? "" : " Los pagos registrados se conservan."} Si la ficha está abierta, la moto vuelve a Disponible. Administración puede dar de baja la ficha sin límite de tiempo. Podés recuperarla desde Perfil → Fichas, con el filtro “Eliminadas”.`, confirmLabel: "Eliminar ficha", successMessage: "Ficha eliminada correctamente.", action: (opcion?: string) => api(`/fichas/${ficha.id}`, { method: "DELETE" }, parametrosEliminarFicha(opcion)).then(() => setRefreshKey((key) => key + 1)) })} notify={notify} />;
  } else if (currentPage === "fichas" && route.fichaId) {
       content = <FichaDetail fichaKey={route.fichaId} isAdministrator={session.user.rol === "ADMINISTRACION"} backLabel={etiquetaVolver(route.returnTo, "Volver a fichas")} onBack={() => navigate(route.returnTo || "/fichas")} onConfirm={(request) => setConfirmation(request)} onEdit={() => navigate(`/fichas/${route.fichaId}/editar?returnTo=${encodeURIComponent(aqui())}`)} onOpenMoto={(id, tab) => openMoto(id, aqui(), tab ?? "fichas")} onOpenRepuesto={(id) => openRepuestoById(id, aqui())} onNewRepuesto={(prefill) => createRepuestoForMoto(prefill, aqui())} notify={notify} />;
  } else if (currentPage === "profile" && route.motoId) {
         content = <MotoDetail key={`${pathname}?${urlSearch}`} id={route.motoId} initialTab={route.tab} backLabel={etiquetaVolver(route.returnTo, "Volver a perfiles")} onBack={() => navigate(route.returnTo || "/perfiles")} onOpenFicha={(ficha) => openFicha(ficha, aqui("fichas"))} onOpenSale={(id) => openSaleById(id, aqui("venta"))} onOpenRepuesto={(repuesto) => openRepuesto(repuesto, aqui("repuestos"))} onNewFicha={(prefill) => createFichaForMoto(prefill, aqui("fichas"))} onNewRepuesto={(prefill) => createRepuestoForMoto(prefill, aqui("repuestos"))} onIntake={(plate) => navigate(`/ingresar?returnTo=${encodeURIComponent(aqui())}&base=profiles${plate ? `&dominio=${encodeURIComponent(plate)}` : ""}`)} notify={notify} />;
  } else if (currentPage === "transfers") {
      content = <TransferenciasView initialMotoId={route.initialMotoId} onOpenMoto={(id) => openMoto(id, "/transferencias", "client")} onOpenSale={(id) => openSaleById(id, "/transferencias")} notify={notify} />;
  } else if (currentPage === "repuestos") {
     content = <RepuestosView onOpen={(repuesto) => openRepuesto(repuesto, "/repuestos")} notify={notify} />;
  } else if (currentPage === "repuesto-create") {
      const prefill = route.initialMotoId ? { motoId: route.initialMotoId, clienteId: route.initialClientId, fichaId: route.initialFichaId } : null;
     content = <RepuestosView key={`${pathname}?${urlSearch}`} onOpen={(repuesto) => openRepuesto(repuesto, route.returnTo || "/repuestos")} notify={notify} startCreate createPrefill={prefill} onPrefillHandled={() => navigate(route.returnTo || "/repuestos")} />;
  } else if (currentPage === "repuesto" && route.repuestoId) {
     content = <RepuestoDetail repuestoId={route.repuestoId} backLabel={etiquetaVolver(route.returnTo, "Volver a pedidos")} onBack={() => navigate(route.returnTo || "/repuestos")} notify={notify} />;
  } else if (currentPage === "trabajos") {
    content = <TrabajosCatalogoView notify={notify} />;
  } else if (["clients", "vehicles", "catalog", "audit"].includes(currentPage)) {
     content = <AdminView resource={currentPage as "clients" | "vehicles" | "catalog" | "audit"} notify={notify} onOpenVehicle={(id) => openMoto(id, "/motos", "general")} onOpenServices={() => navigate("/services")} />;
  } else if (currentPage === "services") {
      content = <ServicesView onOpenMoto={(id) => openMoto(id, "/services", "services")} notify={notify} />;
  } else if (currentPage === "roles") {
    content = <RolesView notify={notify} />;
  } else if (currentPage === "settings") {
    content = <SettingsView notify={notify} />;
  } else {
     content = <ReportsView notify={notify} />;
  }

  return (
    <PermissionsProvider permisos={session.user.permisos}>
    <AppShell
      page={normalizeNavigationPage(currentPage)}
      onPage={(page) => guardExit(() => navigatePage(page))}
       onIntake={() => guardExit(() => navigate("/ingresar?returnTo=%2Fapp&base=dashboard"))}
      session={session}
      servicesPendientes={pendientes}
      onLogout={() => guardExit(() => void logout().then(() => {
        notify("Sesión cerrada.");
        setSession(null);
      }))}
    >
      {content}
      <ConfirmModal
        open={Boolean(confirmation)}
        title={confirmation?.title ?? ""}
        body={confirmation?.body ?? ""}
        confirmLabel={confirmation?.confirmLabel ?? "Confirmar"}
        variant={confirmation?.variant ?? "danger"}
        onClose={() => setConfirmation(null)}
        options={confirmation?.options}
        onConfirm={(option) => {
          const pendingConfirmation = confirmation;
          setConfirmation(null);
          if (!pendingConfirmation) return;
           return Promise.resolve()
             .then(() => pendingConfirmation.action(option))
             .then(() => notify(pendingConfirmation.successMessage))
             .catch((reason) => {
               notify(confirmationError(reason), "error");
               throw reason;
             });
         }}
      />
      <ConfirmModal
        open={Boolean(pendingExit)}
        title="¿Salir sin guardar?"
        body="Hay información sin guardar en la ficha. Si salís ahora, se perderá."
        confirmLabel="Sí, salir"
        onClose={() => setPendingExit(null)}
        onConfirm={() => { const exit = pendingExit; setPendingExit(null); unsavedFicha.current = false; exit?.go(); }}
      />
       <IntakeView key={`${route.intake ? "open" : "closed"}-${route.initialPlate ?? ""}-${route.returnTo ?? ""}`} open={Boolean(route.intake)} initialPlate={route.initialPlate} onClose={() => navigate(route.returnTo || "/app")} onOpenProfile={(id) => openMoto(id, route.returnTo || "/perfiles")} canStartSale={session.user.rol === "ADMINISTRACION"} notify={notify} />
      <Toast notification={toast} onClose={() => setToast(null)} />
    </AppShell>
    </PermissionsProvider>
  );
}
