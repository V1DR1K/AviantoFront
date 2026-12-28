import { authenticatedFetch, apiBase } from "./auth";

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
  ) {
    super(message);
  }
}

export const apiUrl = (path: string, params?: Record<string, string | number | boolean | undefined>) => {
  const query = new URLSearchParams();
  Object.entries(params ?? {}).forEach(([key, value]) => {
    if (value !== undefined && value !== "") query.set(key, String(value));
  });
  return `${apiBase}${path}${query.size ? `?${query}` : ""}`;
};

async function errorFor(response: Response): Promise<{ message: string; code?: string }> {
  try {
    const body = (await response.json()) as { message?: string; detail?: string; code?: string };
    return { message: body.message ?? body.detail ?? "No fue posible completar la operación.", code: body.code };
  } catch {
    return { message: "No fue posible completar la operación." };
  }
}
const messageFor = async (response: Response) => (await errorFor(response)).message;

function notifyApiError(message: string, status: number) {
  if (status !== 401 && typeof window !== "undefined")
    window.dispatchEvent(new CustomEvent("avianto:api-error", { detail: { message, status } }));
}

export async function api<T>(
  path: string,
  init: RequestInit = {},
  params?: Record<string, string | number | boolean | undefined>,
): Promise<T> {
  const response = await authenticatedFetch(apiUrl(path, params), {
    ...init,
    headers: {
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...init.headers,
    },
  });
  if (!response.ok) {
    const { message, code } = await errorFor(response);
    // El conflicto de ficha abre su propio diálogo, sin aviso suelto.
    if (code !== "FICHA_MODIFICADA") notifyApiError(message, response.status);
    throw new ApiError(message, response.status, code);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export async function download(
  path: string,
  filename: string,
  params?: Record<string, string | number | boolean | undefined>,
) {
  // Armar un Excel o PDF puede tardar bastante más que una consulta.
  const response = await authenticatedFetch(apiUrl(path, params), {}, { timeoutMs: 180_000, reintentos: 0 });
  if (!response.ok) {
    const message = await messageFor(response);
    notifyApiError(message, response.status);
    throw new ApiError(message, response.status);
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
  if (typeof window !== "undefined")
    window.dispatchEvent(new CustomEvent("avianto:download-success", { detail: { filename } }));
}

export async function objectUrl(path: string) {
  const response = await authenticatedFetch(apiUrl(path), {}, { timeoutMs: 60_000 });
  if (!response.ok) throw new ApiError(await messageFor(response), response.status);
  return URL.createObjectURL(await response.blob());
}
