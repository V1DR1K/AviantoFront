export type ConfirmOption = { value: string; label: string; description: string };

export const opcionesEliminarFicha: ConfirmOption[] = [
  { value: "conservar", label: "Conservar los pagos registrados", description: "Los pagos quedan guardados en la ficha y sus pedidos de repuestos siguen contando en los reportes." },
  { value: "eliminar", label: "Eliminar también los pagos", description: "Se anulan los pagos de la ficha y se dan de baja sus pedidos de repuestos con sus pagos: dejan de contar en totales y reportes. Si recuperás la ficha, vuelven." },
];

export function parametrosEliminarFicha(opcion?: string) {
  return opcion === "eliminar" ? { conservarPagos: false } : undefined;
}
