// Cada pantalla abre a las demás pasándoles de dónde salen (returnTo), para poder volver a ese mismo lugar.
const NIVELES = 5;

function recortar(ruta: string, niveles: number): string {
  const [path, search = ""] = ruta.split("?");
  const query = new URLSearchParams(search);
  const anterior = query.get("returnTo");
  if (anterior) {
    if (niveles <= 1) query.delete("returnTo");
    else query.set("returnTo", recortar(anterior, niveles - 1));
  }
  return query.size ? `${path}?${query}` : path;
}

/** Ruta de la pantalla actual, con su propio returnTo y, si se indica, la pestaña a reabrir. */
export function rutaDeVuelta(pathname: string, search: string, tab?: string): string {
  const query = new URLSearchParams(search);
  if (tab) query.set("tab", tab);
  return recortar(query.size ? `${pathname}?${query}` : pathname, NIVELES);
}

/** Texto del botón «Volver» según a dónde lleva. */
export function etiquetaVolver(returnTo: string | undefined, porDefecto: string): string {
  if (!returnTo) return porDefecto;
  const path = returnTo.split("?")[0];
  if (path.startsWith("/motos/")) return "Volver a perfil";
  if (path.startsWith("/fichas/")) return "Volver a la ficha";
  if (path.startsWith("/ventas/")) return "Volver a la venta";
  if (path.startsWith("/repuestos/")) return "Volver al pedido";
  const listas: Record<string, string> = {
    "/fichas": "Volver a fichas",
    "/perfiles": "Volver a perfiles",
    "/app": "Volver al inicio",
    "/taller": "Volver a taller",
    "/ventas": "Volver a ventas",
    "/repuestos": "Volver a pedidos",
    "/services": "Volver a services",
    "/motos": "Volver a motos",
    "/transferencias": "Volver a transferencias",
  };
  return listas[path] ?? "Volver";
}
