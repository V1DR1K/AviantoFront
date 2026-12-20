import type { FichaResponse } from "./types";

export function plazoFicha(ficha: Pick<FichaResponse, "estado" | "fechaCierre">, admin: boolean, ahora = Date.now()) {
  if (admin || ficha.estado !== "Entregada") return null;
  const cierre = ficha.fechaCierre ? Date.parse(ficha.fechaCierre) : NaN;
  if (!Number.isFinite(cierre)) return "No se pudo verificar la fecha de entrega.";
  return ahora < cierre ? null : "Venció el plazo de 15 días desde la entrega para editar o eliminar esta ficha.";
}
