// Ningún pedido al servidor puede quedar esperando para siempre: el navegador no corta solo
// cuando se cae el Wi-Fi o los datos, y la pantalla queda en "Buscando..." hasta recargar.

export type LimiteDeEspera = { timeoutMs?: number; reintentos?: number };

export class SinRespuestaError extends Error {
  constructor(escritura: boolean) {
    super(escritura
      ? "El servidor no respondió. Revisá la conexión y fijate si el cambio se guardó antes de repetirlo."
      : "El servidor no respondió. Revisá la conexión y volvé a intentar.");
    this.name = "SinRespuestaError";
  }
}

const esLectura = (init: RequestInit) => ["GET", "HEAD"].includes((init.method ?? "GET").toUpperCase());

function limitePorDefecto(init: RequestInit): Required<LimiteDeEspera> {
  // Las lecturas se pueden repetir sin riesgo; una escritura nunca se reenvía sola.
  if (esLectura(init)) return { timeoutMs: 15_000, reintentos: 1 };
  // Las fotos viajan dentro del pedido y tardan más en subir con mala señal.
  const archivo = Boolean(init.body) && (typeof init.body !== "string" || init.body.length > 200_000);
  return { timeoutMs: archivo ? 180_000 : 60_000, reintentos: 0 };
}

export async function fetchConLimite(input: RequestInfo | URL, init: RequestInit = {}, limite: LimiteDeEspera = {}): Promise<Response> {
  const { timeoutMs, reintentos } = { ...limitePorDefecto(init), ...limite };
  const externa = init.signal;
  for (let intento = 0; ; intento += 1) {
    externa?.throwIfAborted();
    const control = new AbortController();
    const sinRespuesta = new SinRespuestaError(!esLectura(init));
    const cancelar = () => control.abort(externa?.reason);
    externa?.addEventListener("abort", cancelar, { once: true });
    // No se limpia al llegar la respuesta: también tiene que cortar un cuerpo que no termina de bajar.
    const timer = setTimeout(() => control.abort(sinRespuesta), timeoutMs);
    try {
      return await fetch(input, { ...init, signal: control.signal });
    } catch (reason) {
      clearTimeout(timer);
      externa?.removeEventListener("abort", cancelar);
      if (externa?.aborted) throw reason;
      if (intento < reintentos) continue;
      throw sinRespuesta;
    }
  }
}
