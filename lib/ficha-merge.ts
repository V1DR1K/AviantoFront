import type { FichaRequest, FichaResponse, FichaTrabajoRequest } from "./types";

/**
 * Combina una ficha que dos personas cambiaron a la vez. Se compara contra lo que había al abrirla:
 * lo que cambió una sola persona se conserva, y solo lo que cambiaron las dos se pregunta.
 * Si no se elige nada, queda lo que ya estaba guardado.
 */
export type Eleccion = "mia" | "guardada";
export type Conflicto = { id: string; titulo: string; mia: string; guardada: string };
export type Combinacion = { request: FichaRequest; conflictos: Conflicto[]; suyos: string[]; mios: string[] };

export function draftDeFicha(ficha: FichaResponse): FichaRequest {
  return {
    clienteId: ficha.clienteId,
    motoId: ficha.motoId,
    fechaIngreso: ficha.fechaIngreso.slice(0, 10),
    fechaEntregaEstimada: ficha.fechaEntregaEstimada ?? undefined,
    kilometrajeIngreso: ficha.kilometrajeIngreso ?? undefined,
    observaciones: ficha.observaciones ?? undefined,
    descuentoGlobal: Number(ficha.descuentoGlobal ?? 0),
    iva: ficha.iva,
    revision: ficha.revision,
    trabajos: ficha.trabajos.map((t) => {
      const usd = t.monedaOrigen === "USD";
      return {
        id: t.id,
        descripcion: t.descripcion,
        precioUnitario: t.precioUnitario,
        descuento: t.descuento,
        descuentoPorcentaje: t.descuentoPorcentaje ?? undefined,
        monedaOrigen: t.monedaOrigen ?? "ARS",
        precioOrigen: usd ? (t.precioOrigen ?? t.precioUnitario) : t.precioUnitario,
        descuentoOrigen: usd ? (t.descuentoOrigen ?? t.descuento) : t.descuento,
        cotizacionUsd: t.cotizacionUsd ?? undefined,
        referenciaCotizacion: t.referenciaCotizacion ?? undefined,
        fechaCotizacion: t.fechaCotizacion ?? undefined,
        estadoTrabajo: t.estadoTrabajo,
        observacionTrabajo: t.observacionTrabajo ?? undefined,
      };
    }),
  };
}

const numero = (value?: number | null) => Math.round(Number(value ?? 0) * 100) / 100;
const texto = (value: unknown) => String(value ?? "").trim();
const importe = (value: number | undefined, moneda = "ARS") =>
  `${moneda === "USD" ? "US$" : "$"} ${numero(value).toLocaleString("es-AR")}`;

const campos = [
  { key: "fechaIngreso", nombre: "Fecha de ingreso" },
  { key: "fechaEntregaEstimada", nombre: "Entrega estimada" },
  { key: "kilometrajeIngreso", nombre: "Kilometraje de ingreso" },
  { key: "observaciones", nombre: "Observaciones" },
  { key: "descuentoGlobal", nombre: "Descuento global" },
  { key: "iva", nombre: "IVA" },
] as const;

const mostrarCampo = (key: (typeof campos)[number]["key"], value: unknown) => {
  if (key === "iva") return value ? "Con IVA" : "Sin IVA";
  if (key === "descuentoGlobal") return importe(value as number);
  return texto(value) || "Vacío";
};

type Grupo = {
  nombre: string;
  claves: (keyof FichaTrabajoRequest)[];
  firma: (t: FichaTrabajoRequest) => string;
  mostrar: (t: FichaTrabajoRequest) => string;
};

const grupos: Grupo[] = [
  { nombre: "descripción", claves: ["descripcion"], firma: (t) => texto(t.descripcion), mostrar: (t) => texto(t.descripcion) },
  {
    nombre: "precio",
    claves: ["precioUnitario", "descuento", "descuentoPorcentaje", "monedaOrigen", "precioOrigen", "descuentoOrigen", "cotizacionUsd", "referenciaCotizacion", "fechaCotizacion"],
    firma: (t) => [t.monedaOrigen ?? "ARS", numero(t.precioOrigen), numero(t.descuentoOrigen), numero(t.descuentoPorcentaje), texto(t.referenciaCotizacion)].join("|"),
    mostrar: (t) => `${importe(t.precioOrigen, t.monedaOrigen)}${numero(t.descuentoOrigen) ? ` con descuento de ${importe(t.descuentoOrigen, t.monedaOrigen)}` : ""}`,
  },
  { nombre: "estado", claves: ["estadoTrabajo"], firma: (t) => t.estadoTrabajo ?? "Pendiente", mostrar: (t) => t.estadoTrabajo ?? "Pendiente" },
  { nombre: "observación", claves: ["observacionTrabajo"], firma: (t) => texto(t.observacionTrabajo), mostrar: (t) => texto(t.observacionTrabajo) || "Vacía" },
];

const iguales = (a: FichaTrabajoRequest, b: FichaTrabajoRequest) => grupos.every((grupo) => grupo.firma(a) === grupo.firma(b));
const resumen = (t: FichaTrabajoRequest) => grupos.slice(1, 3).map((grupo) => grupo.mostrar(t)).join(", ");

export function combinarFicha(
  base: FichaRequest,
  mia: FichaRequest,
  guardada: FichaRequest,
  elecciones: Record<string, Eleccion> = {},
): Combinacion {
  const conflictos: Conflicto[] = [];
  const suyos: string[] = [];
  const mios: string[] = [];
  const elegir = (conflicto: Conflicto) => {
    conflictos.push(conflicto);
    return elecciones[conflicto.id] ?? "guardada";
  };
  const request: FichaRequest = { ...guardada, trabajos: [] };

  for (const { key, nombre } of campos) {
    const [antes, ahoraMia, ahoraGuardada] = [base[key], mia[key], guardada[key]].map(texto);
    if (ahoraMia === ahoraGuardada) continue;
    if (ahoraMia === antes) {
      suyos.push(`${nombre}: ${mostrarCampo(key, guardada[key])}`);
      continue;
    }
    if (ahoraGuardada !== antes) {
      const eleccion = elegir({ id: key, titulo: nombre, mia: mostrarCampo(key, mia[key]), guardada: mostrarCampo(key, guardada[key]) });
      if (eleccion === "guardada") continue;
    } else mios.push(`${nombre}: ${mostrarCampo(key, mia[key])}`);
    Object.assign(request, { [key]: mia[key] });
  }

  const porId = (draft: FichaRequest) => new Map(draft.trabajos.filter((t) => t.id).map((t) => [t.id as string, t]));
  const antesPorId = porId(base);
  const miosPorId = porId(mia);
  const agregadosPorOtro: FichaTrabajoRequest[] = [];
  const agregadosMios: FichaTrabajoRequest[] = [];

  for (const suyo of guardada.trabajos) {
    const id = suyo.id as string;
    const antes = antesPorId.get(id);
    const mio = miosPorId.get(id);
    if (!antes) {
      request.trabajos.push(suyo);
      agregadosPorOtro.push(suyo);
      suyos.push(`Agregó «${suyo.descripcion}» (${resumen(suyo)})`);
      continue;
    }
    if (!mio) {
      // Lo quité del formulario.
      let quitar = true;
      if (!iguales(suyo, antes)) {
        quitar = elegir({ id: `${id}:quitado`, titulo: `Quitaste «${antes.descripcion}» y la otra persona lo cambió`, mia: "Quitarlo", guardada: `Dejarlo: ${resumen(suyo)}` }) === "mia";
      } else mios.push(`Quitaste «${antes.descripcion}»`);
      // Al no enviarlo, el backend lo quita.
      if (!quitar) request.trabajos.push(suyo);
      continue;
    }
    const combinado: FichaTrabajoRequest = { ...suyo };
    for (const grupo of grupos) {
      const [previo, mioValor, suyoValor] = [antes, mio, suyo].map(grupo.firma);
      if (mioValor === suyoValor) continue;
      if (mioValor === previo) {
        suyos.push(`«${suyo.descripcion}», ${grupo.nombre}: ${grupo.mostrar(suyo)}`);
        continue;
      }
      if (suyoValor !== previo) {
        const eleccion = elegir({ id: `${id}:${grupo.nombre}`, titulo: `«${antes.descripcion}», ${grupo.nombre}`, mia: grupo.mostrar(mio), guardada: grupo.mostrar(suyo) });
        if (eleccion === "guardada") continue;
      } else mios.push(`«${mio.descripcion}», ${grupo.nombre}: ${grupo.mostrar(mio)}`);
      for (const clave of grupo.claves) Object.assign(combinado, { [clave]: mio[clave] });
    }
    request.trabajos.push(combinado);
  }

  // Los que la otra persona quitó ya no vienen en la ficha guardada.
  const guardadosPorId = porId(guardada);
  for (const [id, mio] of miosPorId) {
    const antes = antesPorId.get(id);
    if (!antes || guardadosPorId.has(id)) continue;
    if (iguales(mio, antes)) {
      suyos.push(`Quitó «${antes.descripcion}»`);
      continue;
    }
    // Un trabajo quitado no se reactiva: si gana lo mío, se carga de nuevo.
    const eleccion = elegir({ id: `${id}:cancelado`, titulo: `La otra persona quitó «${antes.descripcion}» y vos lo cambiaste`, mia: `Cargarlo de nuevo: ${resumen(mio)}`, guardada: "Dejarlo quitado" });
    if (eleccion === "mia") agregadosMios.push({ ...mio, id: undefined });
  }

  for (const mio of mia.trabajos.filter((t) => !t.id)) {
    // Si los dos cargaron exactamente lo mismo, queda una sola vez.
    if (agregadosPorOtro.some((suyo) => iguales(suyo, mio))) continue;
    agregadosMios.push(mio);
    mios.push(`Agregaste «${mio.descripcion}» (${resumen(mio)})`);
  }
  request.trabajos.push(...agregadosMios);
  return { request, conflictos, suyos, mios };
}
