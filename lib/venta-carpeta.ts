import type { VentaFichaItemResponse } from "./types";

type Requisito = Pick<VentaFichaItemResponse, "obligatorio" | "variable">;

export function tipoRequisito({ obligatorio, variable }: Requisito) {
  return obligatorio ? "Obligatorio" : variable ? "Variable" : "Opcional";
}

/** Requisitos sin resolver de la carpeta. Los opcionales y los "No aplica" no faltan. */
export function faltantesCarpeta<T extends Requisito & Pick<VentaFichaItemResponse, "estado">>(items: T[]) {
  const pendientes = items.filter((item) => item.estado === "Pendiente");
  return {
    obligatorios: pendientes.filter((item) => item.obligatorio),
    variables: pendientes.filter((item) => !item.obligatorio && item.variable),
  };
}
