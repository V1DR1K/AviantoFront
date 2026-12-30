import { useEffect, useRef, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { Menu, Pencil } from "lucide-react";
import { BrandLogo } from "./brand-logo";
import { pagePermission } from "./avianto-navigation";
import { usePermission } from "./permissions-context";

export type AviantoTab = { id: string; label: string };

export function AviantoHeader({ onMenu, onHome, onIntake }: { onMenu: () => void; onHome: () => void; onIntake: () => void }) {
  const can = usePermission();
  return (
    <header className="avianto-mobile-header">
      <button type="button" className="avianto-menu-button" aria-label="Abrir menú" onClick={onMenu}><Menu size={24} /></button>
      <button type="button" className="avianto-mobile-logo" aria-label="Ir al inicio" onClick={onHome}><BrandLogo variant="color" size="sm" /></button>
      {can("motos.ingresar_taller") && <button type="button" className="avianto-intake-button" onClick={onIntake}><span aria-hidden="true">+</span> Ingresar moto</button>}
    </header>
  );
}

export function BottomNavigation({ page, onPage, onMenu, avisoEnMas = false }: { page: string; onPage: (page: string) => void; onMenu: () => void; avisoEnMas?: boolean }) {
  const can = usePermission();
  const items = [
    { id: "repuestos", label: "Pedidos", artwork: "/brand/avianto-svg/nav-pedidos.svg" },
    { id: "dashboard", label: "Inicio", artwork: "/brand/avianto-svg/nav-home.svg" },
    { id: "profiles", label: "Perfiles", artwork: "/brand/avianto-svg/nav-profiles.svg" },
    { id: "orders", label: "Fichas", artwork: "/brand/avianto-svg/nav-orders.svg" },
  ].filter(({ id }) => !pagePermission[id] || can(pagePermission[id]));
  return (
    <nav className="avianto-bottom-navigation" aria-label="Navegación móvil" style={{ gridTemplateColumns: `repeat(${items.length + 1}, minmax(0, 1fr))` }}>
      <button type="button" className={page === "more" ? "active" : ""} aria-label={avisoEnMas ? "Más opciones, hay services por avisar" : "Más opciones"} aria-current={page === "more" ? "page" : undefined} onClick={onMenu}>
        <span className="avianto-bottom-art" style={{ "--avianto-nav-art": "url('/brand/avianto-svg/nav-more.svg')" } as CSSProperties} aria-hidden="true" />
        <span className="avianto-bottom-label">Más</span>
        {avisoEnMas && <span className="nav-dot" aria-hidden="true" />}
      </button>
      {items.map(({ id, label, artwork }) => <button type="button" key={id} className={page === id ? "active" : ""} aria-label={label} aria-current={page === id ? "page" : undefined} onClick={() => onPage(id)}>
        <span className="avianto-bottom-art" style={{ "--avianto-nav-art": `url('${artwork}')` } as CSSProperties} aria-hidden="true" />
        <span className="avianto-bottom-label">{label}</span>
      </button>)}
    </nav>
  );
}

export function AviantoTabs({ tabs, active, onChange }: { tabs: AviantoTab[]; active: string; onChange: (id: string) => void }) {
  const tabsRef = useRef<HTMLDivElement>(null);
  const activeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const container = tabsRef.current;
    const button = activeButton.current;
    if (!container || !button || tabs[0]?.id === active) return;
    container.scrollTo({ left: button.offsetLeft - (container.clientWidth - button.offsetWidth) / 2, behavior: "smooth" });
  }, [active, tabs]);
  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const buttons = Array.from(tabsRef.current?.querySelectorAll<HTMLButtonElement>("[role=tab]") ?? []);
    const current = buttons.indexOf(event.currentTarget);
    const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 : (current + (event.key === "ArrowRight" ? 1 : buttons.length - 1)) % buttons.length;
    buttons[next]?.focus();
    onChange(tabs[next].id);
  };
  return <div ref={tabsRef} className="avianto-tabs" role="tablist" aria-label="Secciones de la moto">{tabs.map((tab) => <button ref={active === tab.id ? activeButton : undefined} type="button" role="tab" aria-controls="moto-tab-panel" aria-selected={active === tab.id} tabIndex={active === tab.id ? 0 : -1} key={tab.id} className={active === tab.id ? "active" : ""} onClick={() => onChange(tab.id)} onKeyDown={handleTabKeyDown}>{tab.label}</button>)}</div>;
}

export function StatusRail({ items, active, onChange }: { items: { id: string; label: string; count?: number }[]; active: string; onChange: (id: string) => void }) {
  return <nav className="avianto-status-rail" aria-label="Estados"><div className="avianto-status-rail-scroll">{items.map((item) => <button type="button" key={item.id} aria-pressed={active === item.id} className={active === item.id ? "active" : ""} onClick={() => onChange(item.id)}>{item.count !== undefined && <strong>{item.count}</strong>}<span>{item.label}</span></button>)}</div></nav>;
}

export function MetricCard({ label, value, detail, tone = "blue" }: { label: string; value: string; detail?: string; tone?: "blue" | "red" | "neutral" }) {
  return <article className={`avianto-metric-card tone-${tone}`}><span>{label}</span><div className="avianto-metric-value"><strong>{value}</strong><b>Motos</b></div>{detail && <small>{detail}</small>}</article>;
}

export function VehicleField({ label, value, tone, wide }: { label: string; value: ReactNode; tone?: "red" | "blue"; wide?: boolean }) {
  return <dl className={`avianto-vehicle-field${tone ? ` tone-${tone}` : ""}${wide ? " is-wide" : ""}`}><dt>{label}</dt><dd>{value}</dd></dl>;
}

export function VehicleCard({ plate, label, children, action, variant = "dashboard" }: { plate: ReactNode; label?: string; children: ReactNode; action?: ReactNode; variant?: "dashboard" | "profile" | "dossier" | "ficha" | "record" }) {
  return <article className={`avianto-vehicle-card avianto-vehicle-card-${variant}`}><header><strong>{label && <span>{label} </span>}{plate}</strong></header><div className="avianto-vehicle-card-fields">{children}</div>{action && <footer>{action}</footer>}</article>;
}

export function ServiceCard({ date, km, next, nextKm, notes, onEdit }: { date: string; km: string; next?: string; nextKm?: string; notes?: string | null; onEdit?: () => void }) {
  return <article className="avianto-service-card"><div className="avianto-service-card-grid"><VehicleField label="Fecha" value={date} /><VehicleField label="Km" value={km} /><VehicleField label="Próx. service" value={next ?? "—"} /><VehicleField label="Próx. km" value={nextKm ?? "—"} /></div><details><summary>Observaciones <span aria-hidden="true">↓</span></summary><p className="multiline">{notes || "Sin observaciones."}</p></details>{onEdit && <footer className="avianto-service-card-actions"><button type="button" className="text-button" onClick={onEdit}><Pencil size={16} aria-hidden="true" />Editar service</button></footer>}</article>;
}
