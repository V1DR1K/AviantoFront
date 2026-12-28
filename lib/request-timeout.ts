/** Sin límite de tiempo, una consulta que se pierde en la red deja la pantalla esperando para siempre. */

export const READ_TIMEOUT_MS = 12_000;
export const AUTH_TIMEOUT_MS = 20_000;

export class ConnectionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConnectionError";
  }
}

const bodyless = new Set([101, 103, 204, 205, 304]);

/**
 * `fetch` con tiempo máximo, que incluye la descarga de la respuesta, y reintentos.
 * Usar `retries` solo en lecturas: repetir un guardado podría duplicar datos.
 * Con `timeoutMs` en 0 no hay límite.
 */
export async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit = {},
  { timeoutMs = 0, retries = 0 }: { timeoutMs?: number; retries?: number } = {},
): Promise<Response> {
  if (!timeoutMs) return fetch(input, init);
  const caller = init.signal;
  for (let attempt = 0; ; attempt += 1) {
    caller?.throwIfAborted();
    const controller = new AbortController();
    let timedOut = false;
    const cancel = () => controller.abort(caller?.reason);
    caller?.addEventListener("abort", cancel, { once: true });
    const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
    try {
      const response = await fetch(input, { ...init, signal: controller.signal });
      const body = await response.arrayBuffer();
      return new Response(bodyless.has(response.status) ? null : body, {
        status: response.status,
        statusText: response.statusText,
        headers: response.headers,
      });
    } catch (error) {
      if (caller?.aborted) throw error;
      if (attempt < retries) continue;
      throw new ConnectionError(timedOut
        ? "La conexión tardó demasiado. Revisá internet y probá de nuevo."
        : "No se pudo conectar con el servidor. Revisá internet y probá de nuevo.");
    } finally {
      clearTimeout(timer);
      caller?.removeEventListener("abort", cancel);
    }
  }
}
