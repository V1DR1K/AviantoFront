"use client";
import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import type { ConfirmOption } from "../lib/ficha-eliminacion";
import { AlertTriangle, Check, CheckCircle2, ChevronDown, Clock3, FileSearch, Info, Search, SlidersHorizontal, X, type LucideIcon } from "lucide-react";
import { createPortal } from "react-dom";
import type { AutocompleteResponse } from "../lib/types";
import { matchesSearchText } from "../lib/search";

export type ToastTone = "success" | "error" | "warning" | "info";
export type ToastState = { message: string; tone: ToastTone };
export type Notify = (message: string, tone?: ToastTone) => void;

export type ButtonVariant = "primary" | "secondary" | "danger" | "danger-outline" | "tertiary";

export function Button({
  variant = "primary",
  size,
  loading = false,
  loadingLabel = "Cargando...",
  className = "",
  children,
  disabled,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: "default" | "large";
  loading?: boolean;
  loadingLabel?: string;
}) {
  const classes = ["button", variant, size === "large" ? "large" : "", className].filter(Boolean).join(" ");
  return (
    <button {...props} className={classes} disabled={disabled || loading} aria-busy={loading || undefined}>
      {loading ? loadingLabel : children}
    </button>
  );
}

function statusToneValue(status: string) {
  const s = status.toLowerCase();
  if (s.includes("cancel") || s.includes("no pag") || s.includes("correc")) return "danger";
  if (s === "al día" || s === "revisado" || s.includes("aprob") || s.includes("pag") || s.includes("terminada") || s.includes("entreg") || s.includes("realiz") || s.includes("recibido") || s.includes("finalizada")) return "success";
  if (s.includes("ingresada") || s === "pendiente" || s === "disponible") return "info";
  if (s.includes("atrasad")) return "danger";
  if (s.includes("sin service")) return "warning";
  if (s.includes("revisi")) return "violet";
  if (s.includes("parcial") || s.includes("para ") || s.includes("pedido") || s.includes("curso") || s.includes("taller") || s.includes("trabaj") || s.includes("proc")) return "warning";
  return "neutral";
}
const statusTone = (status: string) => `status-${statusToneValue(status)}`;

function StatusIcon({ status }: { status: string }) {
  const tone = statusToneValue(status);
  if (tone === "danger") return <AlertTriangle size={14} />;
  if (tone === "success") return <CheckCircle2 size={14} />;
  return <Clock3 size={14} />;
}

function useModalFocus(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLElement>(null);
  const prior = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!open) return;
    prior.current = document.activeElement as HTMLElement;
    const frame = requestAnimationFrame(() =>
      ref.current
        ?.querySelector<HTMLElement>(
          "button, input, select:not(.select-native), textarea, [tabindex]:not([tabindex='-1'])",
        )
        ?.focus(),
    );
    return () => {
      cancelAnimationFrame(frame);
      prior.current?.focus();
    };
  }, [open]);
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === "Escape") {
      // Con un desplegable abierto, Escape cierra solo el desplegable.
      if ((event.target as HTMLElement).matches('.select-trigger[aria-expanded="true"]')) return;
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key !== "Tab") return;
    const focusable = [
      ...(ref.current?.querySelectorAll<HTMLElement>(
        "button:not([disabled]), input:not([disabled]), select:not(.select-native):not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])",
      ) ?? []),
    ];
    if (!focusable.length) return;
    const first = focusable[0],
      last = focusable.at(-1)!;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };
  return [ref, onKeyDown] as const;
}
export function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`status ${statusTone(status)}`} data-status={status.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}>
      <StatusIcon status={status} />
      {status}
    </span>
  );
}

export function FilterBar({
  children,
  primary,
  activeCount = 0,
  label = "Filtros",
}: {
  children: ReactNode;
  primary?: ReactNode;
  activeCount?: number;
  label?: string;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const controlsId = `filter-bar-${useId()}`;

  useEffect(() => {
    const media = window.matchMedia("(max-width: 767px)");
    const syncWithViewport = () => setCollapsed(media.matches);
    syncWithViewport();
    media.addEventListener("change", syncWithViewport);
    return () => media.removeEventListener("change", syncWithViewport);
  }, []);

  return (
    <div className={`filter-bar${collapsed ? " is-collapsed" : " is-expanded"}`}>
      <div className="filter-bar-head">
        {primary && <div className="filter-bar-primary">{primary}</div>}
        <button
          type="button"
          className="filter-bar-toggle"
          aria-controls={controlsId}
          aria-expanded={!collapsed}
          onClick={() => setCollapsed((value) => !value)}
        >
          <span className="filter-bar-toggle-label"><SlidersHorizontal size={17} aria-hidden="true" />{label}</span>
          {activeCount > 0 && <span className="filter-bar-count" aria-label={`${activeCount} filtros activos`}>{activeCount}</span>}
          <ChevronDown className="filter-bar-chevron" size={17} aria-hidden="true" />
        </button>
      </div>
      <div id={controlsId} className="filter-bar-controls" hidden={collapsed}>
        {children}
      </div>
    </div>
  );
}

export function SearchBox({
  value,
  onChange,
  placeholder = "Buscar...",
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <label className="search">
      <Search size={18} />
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
      />
      {value && (
        <button
          type="button"
          aria-label="Limpiar búsqueda"
          onClick={() => onChange("")}
        >
          <X size={16} />
        </button>
      )}
    </label>
  );
}

export type SelectOption = { value: string; label: string; disabled?: boolean };

export function SelectField({
  value,
  onChange,
  options,
  placeholder,
  label,
  icon: Icon,
  disabled = false,
  required = false,
  className = "",
  ariaLabel,
}: {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  label?: ReactNode;
  icon?: LucideIcon;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  ariaLabel?: string;
}) {
  const controlRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [menuPosition, setMenuPosition] = useState<CSSProperties | null>(null);
  const fieldId = useId();
  const menuId = `${fieldId}-options`;
  const selectedOption = options.find((option) => option.value === value);
  const firstEnabledIndex = options.findIndex((option) => !option.disabled);
  const selectedIndex = options.findIndex((option) => option.value === value && !option.disabled);
  const optionId = (index: number) => `${menuId}-${index}`;
  const moveHighlight = (direction: 1 | -1) => {
    if (!options.length) return;
    let next = highlightedIndex;
    for (let step = 0; step < options.length; step += 1) {
      next = (next + direction + options.length) % options.length;
      if (!options[next].disabled) {
        setHighlightedIndex(next);
        return;
      }
    }
  };
  const openMenu = () => {
    if (disabled || !options.length) return;
    setHighlightedIndex(selectedIndex >= 0 ? selectedIndex : firstEnabledIndex >= 0 ? firstEnabledIndex : 0);
    setOpen(true);
  };
  const closeMenu = (restoreFocus = false) => {
    setOpen(false);
    if (restoreFocus) requestAnimationFrame(() => triggerRef.current?.focus());
  };
  const choose = (index: number) => {
    const option = options[index];
    if (!option || option.disabled) return;
    onChange(option.value);
    closeMenu(true);
  };

  useEffect(() => {
    if (!open) return;
    const updateMenuPosition = () => {
      const trigger = triggerRef.current;
      if (!trigger) return;
      const rect = trigger.getBoundingClientRect();
      const estimatedHeight = Math.min(280, options.length * 42 + 10);
      const openAbove = window.innerHeight - rect.bottom < estimatedHeight && rect.top > estimatedHeight;
      setMenuPosition({
        position: "fixed",
        left: rect.left,
        width: Math.max(rect.width, 190),
        top: openAbove ? "auto" : rect.bottom + 7,
        bottom: openAbove ? window.innerHeight - rect.top + 7 : "auto",
      });
    };
    updateMenuPosition();
    window.addEventListener("resize", updateMenuPosition);
    window.addEventListener("scroll", updateMenuPosition, true);
    return () => {
      window.removeEventListener("resize", updateMenuPosition);
      window.removeEventListener("scroll", updateMenuPosition, true);
      setMenuPosition(null);
    };
  }, [open, options.length]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!controlRef.current?.contains(target) && !menuRef.current?.contains(target)) closeMenu();
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector<HTMLElement>(`[data-option-index="${highlightedIndex}"]`)?.scrollIntoView({ block: "nearest" });
  }, [highlightedIndex, open]);

  const onTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) return openMenu();
      moveHighlight(event.key === "ArrowDown" ? 1 : -1);
    } else if (event.key === "Home" && open) {
      event.preventDefault();
      if (firstEnabledIndex >= 0) setHighlightedIndex(firstEnabledIndex);
    } else if (event.key === "End" && open) {
      event.preventDefault();
      const lastEnabledIndex = options.findLastIndex((option) => !option.disabled);
      if (lastEnabledIndex >= 0) setHighlightedIndex(lastEnabledIndex);
    } else if ((event.key === "Enter" || event.key === " ") && !open) {
      event.preventDefault();
      openMenu();
    } else if ((event.key === "Enter" || event.key === " ") && open) {
      event.preventDefault();
      choose(highlightedIndex);
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      closeMenu(true);
    } else if (event.key === "Tab") {
      closeMenu();
    }
  };

  const control = (
    <div ref={controlRef} className={`select-control${open ? " is-open" : ""}${disabled ? " is-disabled" : ""}`}>
      {Icon && <Icon size={16} aria-hidden="true" />}
      <button
        ref={triggerRef}
        type="button"
        className="select-trigger"
        role="combobox"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-haspopup="listbox"
        aria-label={ariaLabel}
        aria-activedescendant={open ? optionId(highlightedIndex) : undefined}
        aria-required={required}
        disabled={disabled}
        onClick={() => open ? closeMenu() : openMenu()}
        onKeyDown={onTriggerKeyDown}
      >
        <span className={!selectedOption ? "select-placeholder" : undefined}>{selectedOption?.label ?? placeholder ?? "Seleccionar"}</span>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      <select
        className="select-native"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        required={required}
        tabIndex={-1}
        aria-hidden="true"
        onInvalid={(event) => {
          event.preventDefault();
          triggerRef.current?.focus();
          setOpen(true);
        }}
      >
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((option) => (
          <option key={option.value} value={option.value} disabled={option.disabled}>
            {option.label}
          </option>
        ))}
      </select>
      {open && menuPosition && typeof document !== "undefined" && createPortal(
        <div ref={menuRef} id={menuId} className="select-menu suggestions" style={menuPosition} role="listbox" aria-label={ariaLabel}>
          {options.map((option, index) => (
            <button
              key={option.value}
              type="button"
              role="option"
              tabIndex={-1}
              data-option-index={index}
              id={optionId(index)}
              aria-selected={option.value === value}
              disabled={option.disabled}
              className={`${option.value === value ? "selected" : ""}${index === highlightedIndex ? " highlighted" : ""}`}
              onMouseEnter={() => setHighlightedIndex(index)}
              onClick={() => choose(index)}
            >
              <span>{option.label}</span>
              {option.value === value && <Check size={16} aria-hidden="true" />}
            </button>
          ))}
        </div>,
        document.body,
      )}
    </div>
  );
  return label ? <div className={`select-field ${className}`}><span className="select-label">{label}</span>{control}</div> : control;
}

export function AutocompleteField({
  value,
  onChange,
  onSelect,
  onClear,
  options,
  loadOptions,
  selected = null,
  placeholder = "Buscar...",
  minChars = 2,
  disabled = false,
  emptyText = "Sin coincidencias.",
  loadingText = "Buscando...",
  emptyAction,
  className = "",
  ariaLabel,
}: {
  value: string;
  onChange: (value: string) => void;
  onSelect: (option: AutocompleteResponse) => void;
  onClear?: () => void;
  options?: AutocompleteResponse[];
  loadOptions?: (query: string, signal: AbortSignal) => Promise<AutocompleteResponse[]>;
  selected?: AutocompleteResponse | null;
  placeholder?: string;
  minChars?: number;
  disabled?: boolean;
  emptyText?: string;
  loadingText?: string;
  emptyAction?: ReactNode;
  className?: string;
  ariaLabel?: string;
}) {
  // El resultado recuerda a qué texto responde: mientras no coincida con lo escrito se está
  // buscando, así no queda un "Buscando..." prendido por una respuesta que ya no interesa.
  const [result, setResult] = useState<{ query: string; items: AutocompleteResponse[]; error: string | null } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [activeIndex, setActiveIndex] = useState(-1);
  const query = value.trim();
  const localSuggestions = !selected && !loadOptions && query.length >= minChars
    ? (options ?? []).filter((item) => matchesSearchText(`${item.label} ${item.secondary ?? ""}`, query)).slice(0, 10)
    : [];
  const current = result?.query === query ? result : null;
  const loading = Boolean(loadOptions) && !current;
  const error = current?.error ?? null;
  const visibleSuggestions = loadOptions ? current?.items ?? [] : localSuggestions;
  const dismiss = () => { setResult({ query, items: [], error: null }); setActiveIndex(-1); };
  const listboxId = useId();

  useEffect(() => {
    if (selected || query.length < minChars || !loadOptions) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void loadOptions(query, controller.signal)
        .then((items) => { if (!controller.signal.aborted) setResult({ query, items, error: null }); })
        .catch((reason) => { if (!controller.signal.aborted) setResult({ query, items: [], error: reason instanceof Error ? reason.message : "No se pudo buscar." }); });
    }, 180);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [attempt, loadOptions, minChars, query, selected]);

  const clear = () => {
    onClear?.();
    onChange("");
    setResult(null);
  };
  return (
    <div className={`autocomplete-field ${className}`}>
      <Search size={17} aria-hidden="true" />
      <input
        value={value}
        onChange={(event) => { setActiveIndex(-1); onChange(event.target.value); }}
        placeholder={placeholder}
        autoComplete="off"
        disabled={disabled}
        aria-label={ariaLabel}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={!selected && query.length >= minChars && (loading || visibleSuggestions.length > 0 || Boolean(loadOptions) || Boolean(options))}
        aria-controls={listboxId}
        aria-activedescendant={activeIndex >= 0 ? `${listboxId}-option-${activeIndex}` : undefined}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" && visibleSuggestions.length) { event.preventDefault(); setActiveIndex((index) => Math.min(index + 1, visibleSuggestions.length - 1)); }
          if (event.key === "ArrowUp" && visibleSuggestions.length) { event.preventDefault(); setActiveIndex((index) => Math.max(index - 1, 0)); }
          if (event.key === "Enter" && activeIndex >= 0 && visibleSuggestions[activeIndex]) { event.preventDefault(); const item = visibleSuggestions[activeIndex]; onSelect(item); setResult(null); setActiveIndex(-1); }
          if (event.key === "Escape") dismiss();
        }}
      />
      {value && <button type="button" className="icon-button" aria-label="Limpiar selección" onClick={clear}><X size={16} /></button>}
      {!selected && query.length >= minChars && (loading || visibleSuggestions.length > 0 || Boolean(loadOptions) || Boolean(options)) && (
        <div id={listboxId} className="suggestions" role="listbox">
          {loading ? <p className="suggestions-empty">{loadingText}</p> : error ? <div className="suggestions-empty" role="status"><p>{error}</p><button type="button" className="autocomplete-empty-action" onClick={() => { setResult(null); setAttempt((value) => value + 1); }}>Reintentar</button></div> : visibleSuggestions.length ? visibleSuggestions.map((item, index) => (
             <button type="button" id={`${listboxId}-option-${index}`} key={item.id} role="option" aria-selected={activeIndex === index} onMouseEnter={() => setActiveIndex(index)} onClick={() => { onSelect(item); setResult(null); setActiveIndex(-1); }}>
              <span>{item.label}</span>
              <small>{item.secondary ?? ""}</small>
            </button>
          )) : <div className="suggestions-empty"><p>{emptyText}</p>{emptyAction}</div>}
        </div>
      )}
    </div>
  );
}
export function ConfirmModal({
  open,
  title,
  body,
  confirmLabel,
  options,
  variant = "danger",
  onConfirm,
  onClose,
  className = "",
}: {
  open: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  options?: ConfirmOption[];
  variant?: "danger" | "success";
  onConfirm: (option?: string) => void | Promise<unknown>;
  onClose: () => void;
  className?: string;
}) {
  const [modalRef, onModalKeyDown] = useModalFocus(open, onClose);
  const [pending, setPending] = useState(false);
  const titleId = useId();
  const [selected, setSelected] = useState<string>();
  const option = selected ?? options?.[0]?.value;
  // La elección vuelve a la primera opción (la que no borra nada) cada vez que el diálogo se cierra.
  if (!open && selected !== undefined) setSelected(undefined);
  if (!open || typeof document === "undefined") return null;
  const run = () => {
    if (pending) return;
    setPending(true);
    void Promise.resolve().then(() => onConfirm(option)).catch(() => undefined).finally(() => setPending(false));
  };
  return createPortal(
    <div className="modal-backdrop">
      <section
        ref={modalRef}
        onKeyDownCapture={onModalKeyDown}
        className={`modal confirm-modal${className ? ` ${className}` : ""}`}
        data-size="sm"
        data-tone={variant === "success" ? "success" : "danger"}
        role="dialog"
        tabIndex={-1}
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <header className="modal-header">
          <div className="modal-heading">
            <h2 id={titleId}>{title}</h2>
          </div>
          <button type="button" className="dialog-close" onClick={onClose} aria-label="Cerrar" disabled={pending}>
            <X size={19} aria-hidden="true" />
          </button>
        </header>
        <div className="modal-content">
          <p>{body}</p>
          {options && <fieldset className="confirm-options" aria-label={title} disabled={pending}>
            {options.map((item) => <label key={item.value}><input type="radio" name={`${titleId}-option`} value={item.value} checked={option === item.value} onChange={() => setSelected(item.value)} /><span><strong>{item.label}</strong><small>{item.description}</small></span></label>)}
          </fieldset>}
          <div className="modal-actions">
            <button type="button" className="button secondary" onClick={onClose} disabled={pending}>
              Cancelar
            </button>
            <button type="button" className={`button ${variant}`} onClick={run} disabled={pending}>
              {pending ? "Esperando..." : confirmLabel}
            </button>
          </div>
        </div>
      </section>
    </div>, document.body
  );
}
export type DialogSize = "sm" | "md" | "lg" | "xl";
export type DialogTone = "brand" | "danger" | "success";

// Modal estándar de la app. Estilos en components/modal.css:
// size = ancho (sm 440px, md 560px, lg 780px, xl 980px); tone = color de la cabecera.
export function Dialog({
  open,
  title,
  description,
  children,
  onClose,
  size = "md",
  tone = "brand",
  className = "",
  dirty = false,
}: {
  open: boolean;
  title: string;
  description?: ReactNode;
  children: ReactNode;
  onClose: () => void;
  size?: DialogSize;
  tone?: DialogTone;
  className?: string;
  dirty?: boolean;
}) {
  const [discardOpen, setDiscardOpen] = useState(false);
  const requestClose = () => {
    if (dirty) {
      setDiscardOpen(true);
      return;
    }
    onClose();
  };
  const [modalRef, onModalKeyDown] = useModalFocus(open, requestClose);
  const titleId = useId();
  if (!open || typeof document === "undefined") return null;
  return createPortal(
    <div role="presentation" className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) requestClose(); }}>
      <section
        ref={modalRef}
        onKeyDownCapture={(event) => {
          if ((event.target as HTMLElement).closest(".confirm-modal")) {
            event.stopPropagation();
            return;
          }
          onModalKeyDown(event);
        }}
        className={`modal${className ? ` ${className}` : ""}`}
        data-size={size}
        data-tone={tone}
        role="dialog"
        tabIndex={-1}
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <header className="modal-header">
          <div className="modal-heading">
            <h2 id={titleId}>{title}</h2>
            {description && <p>{description}</p>}
          </div>
          <button type="button" className="dialog-close" onClick={requestClose} aria-label="Cerrar">
            <X size={19} aria-hidden="true" />
          </button>
        </header>
        <div className="modal-content">{children}</div>
      </section>
      <ConfirmModal
        open={discardOpen}
        title="¿Descartar cambios?"
        body="Si cerrás ahora, se perderán los cambios que todavía no guardaste."
        confirmLabel="Descartar cambios"
        onClose={() => setDiscardOpen(false)}
        onConfirm={() => { setDiscardOpen(false); onClose(); }}
      />
    </div>, document.body
  );
}

export type ActionNotice = {
  title: string;
  reason: string;
  nextStep: string;
  actionLabel?: string;
  onAction?: () => void;
};

export function ActionNoticeDialog({ notice, onClose }: { notice: ActionNotice | null; onClose: () => void }) {
  return (
    <Dialog open={notice !== null} title={notice?.title ?? "Acción no disponible"} onClose={onClose} size="sm">
      {notice && <>
        <div className="modal-section">
          <p>{notice.reason}</p>
          <p><strong>Cómo seguir:</strong> {notice.nextStep}</p>
        </div>
        <div className="modal-actions">
          {notice.actionLabel && notice.onAction && <button type="button" className="button secondary" onClick={() => { onClose(); notice.onAction?.(); }}>{notice.actionLabel}</button>}
          <button type="button" className="button primary" onClick={onClose}>Entendido</button>
        </div>
      </>}
    </Dialog>
  );
}
export function Toast({
  notification,
  onClose,
}: {
  notification: ToastState | null;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!notification) return;
    const timer = window.setTimeout(onClose, 4000);
    return () => window.clearTimeout(timer);
  }, [notification, onClose]);
  if (!notification) return null;
  const Icon = notification.tone === "success"
    ? CheckCircle2
    : notification.tone === "error"
      ? AlertTriangle
      : notification.tone === "warning"
        ? Clock3
        : Info;
  return (
    <div className={`toast toast-${notification.tone}`} role={notification.tone === "error" ? "alert" : "status"}>
      <Icon size={18} aria-hidden="true" />
      <span>{notification.message}</span>
      <button onClick={onClose} aria-label="Cerrar notificación">
        <X size={16} />
      </button>
    </div>
  );
}
export function EmptyState({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <div className="empty-mark"><FileSearch size={28} aria-hidden="true" /></div>
      <h3>{title}</h3>
      <p>{body}</p>
      {action}
    </div>
  );
}
export function LoadingState({ label = "Cargando registros..." }: { label?: string }) {
  return <div className="avianto-loading" role="status" aria-busy="true">
    <p>{label}</p>
    <div className="avianto-skeleton-list" aria-hidden="true">{[0, 1, 2].map((row) => <div key={row}><span /><span /><span /></div>)}</div>
  </div>;
}
export function Pagination({
  page,
  total,
  onPage,
}: {
  page: number;
  total: number;
  onPage: (page: number) => void;
}) {
  return (
    <div className="pagination">
      <span>
        Página {page} de {total}
      </span>
      <div>
        <button disabled={page === 1} onClick={() => onPage(page - 1)}>
          Anterior
        </button>
        <button disabled={page === total} onClick={() => onPage(page + 1)}>
          Siguiente
        </button>
      </div>
    </div>
  );
}
