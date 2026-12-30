"use client";

import { useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, LogOut, X } from "lucide-react";
import { BrandLogo } from "./brand-logo";
import type { CanPermission } from "./permissions-context";
import {
  aviantoHome,
  aviantoNavigationGroups,
  aviantoPrimaryNavigation,
  type AviantoNavigationItem,
} from "./avianto-navigation";

type AviantoSidebarNavigationProps = {
  page: string;
  can: CanPermission;
  variant: "sidebar" | "drawer";
  collapsed?: boolean;
  onNavigate: (page: string) => void;
  onLogout: () => void | Promise<void>;
  onIntake: () => void;
  onToggleCollapse?: () => void;
  onClose?: () => void;
  servicesPendientes?: number;
};

export function AviantoSidebarNavigation({
  page,
  can,
  variant,
  collapsed = false,
  onNavigate,
  onLogout,
  onIntake,
  onToggleCollapse,
  onClose,
  servicesPendientes = 0,
}: AviantoSidebarNavigationProps) {
  const activeGroup = aviantoNavigationGroups.find((group) => group.items.some((item) => item.id === page))?.id;
  const [groupState, setGroupState] = useState({ page, group: activeGroup ?? "taller" });
  const openGroup = groupState.page === page ? groupState.group : activeGroup ?? groupState.group;
  const isDrawer = variant === "drawer";
  const visible = (item: AviantoNavigationItem) => !item.permission || can(item.permission);

  const go = (target: string) => {
    onNavigate(target);
    onClose?.();
  };

  const renderItem = (item: AviantoNavigationItem) => {
    const Icon = item.icon;
    const active = page === item.id;
    const pendientes = item.id === "services" ? servicesPendientes : 0;
    const etiqueta = pendientes ? `${item.label}, ${pendientes} por avisar` : item.label;
    return (
      <button
        key={item.id}
        type="button"
        className={`avianto-nav-item${active ? " active" : ""}`}
        aria-label={etiqueta}
        aria-current={active ? "page" : undefined}
        onClick={() => go(item.id)}
        title={etiqueta}
      >
        <Icon size={20} aria-hidden="true" />
        <span>{item.label}</span>
        {pendientes > 0 && <b className="nav-badge" aria-hidden="true">{pendientes > 99 ? "99+" : pendientes}</b>}
      </button>
    );
  };

  return (
    <div className={`avianto-sidebar-navigation avianto-sidebar-navigation-${variant}${collapsed ? " is-collapsed" : ""}`}>
      {isDrawer && (
        <button type="button" className="avianto-nav-close" onClick={onClose}>
          <span>Cerrar menú</span>
          <X size={18} aria-hidden="true" />
        </button>
      )}
      <button type="button" className="avianto-nav-brand" onClick={() => go("dashboard")} aria-label="Ir al inicio">
        {!isDrawer && <BrandLogo className="avianto-nav-logo-symbol" variant="white" markOnly size="sm" />}
        <BrandLogo className="avianto-nav-logo-lockup" variant="white" size={isDrawer ? "md" : "sm"} descriptor={isDrawer} />
      </button>
      <nav className="avianto-nav-menu" aria-label={isDrawer ? "Menú principal móvil" : "Menú principal"}>
        {visible(aviantoHome) && renderItem(aviantoHome)}
        {aviantoPrimaryNavigation.filter(visible).map(renderItem)}
        {aviantoNavigationGroups.map((group) => {
          const expanded = openGroup === group.id;
          const visibleItems = group.items.filter(visible);
          if (!visibleItems.length) return null;
          return (
            <section className={`avianto-nav-group${expanded ? " expanded" : ""}`} key={group.id}>
              <button
                type="button"
                className="avianto-nav-group-toggle"
                aria-label={group.label}
                onClick={() => setGroupState({ page, group: openGroup === group.id ? "" : group.id })}
                aria-expanded={expanded}
                title={group.label}
              >
                <span>{group.label}</span>
                <ChevronDown size={17} aria-hidden="true" />
              </button>
              <div className="avianto-nav-group-items">{visibleItems.map(renderItem)}</div>
            </section>
          );
        })}
      </nav>
      <div className="avianto-nav-footer">
        {isDrawer && can("motos.ingresar_taller") && (
          <button type="button" className="button primary avianto-nav-intake" onClick={() => { onIntake(); onClose?.(); }}>
            + Ingresar moto
          </button>
        )}
        <button type="button" className="avianto-nav-utility" onClick={onLogout} aria-label="Cerrar sesión" title="Cerrar sesión">
          <LogOut size={18} aria-hidden="true" />
          <span>Cerrar sesión</span>
        </button>
        {!isDrawer && onToggleCollapse && (
          <button
            type="button"
            className="avianto-nav-utility avianto-nav-collapse"
            onClick={onToggleCollapse}
            aria-label={collapsed ? "Expandir menú" : "Contraer menú"}
            title={collapsed ? "Expandir menú" : "Contraer menú"}
          >
            {collapsed ? <ChevronRight size={18} aria-hidden="true" /> : <ChevronLeft size={18} aria-hidden="true" />}
            <span>{collapsed ? "Expandir" : "Contraer"}</span>
          </button>
        )}
      </div>
    </div>
  );
}
