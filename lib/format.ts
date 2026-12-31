export const money = (value: number) => new Intl.NumberFormat("es-AR", { style:"currency", currency:"ARS", maximumFractionDigits:0 }).format(value);
export const foreignMoney = (value: number, currency: "USD" | "ARS" = "USD") => new Intl.NumberFormat("es-AR", { style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
export const roundMoney = (value: number) => {
  if (!Number.isFinite(value)) return value;
  const sign = Math.sign(value);
  const amount = Math.abs(value);
  return sign * Math.round((amount + Number.EPSILON * Math.max(1, amount)) * 100) / 100;
};
// Cents are shown only when the amount has them, matching the designer's "$ 70.000" amounts.
export const paymentAmount = (value: number) => new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", minimumFractionDigits: Math.round(value * 100) % 100 === 0 ? 0 : 2, maximumFractionDigits: 2 }).format(value);
export const priceInput = (value: number | string | boolean | null | undefined) => {
  if (typeof value === "string") return value;
  const parsed = typeof value === "number" ? value : parsePrice(String(value ?? ""));
  return Number.isFinite(parsed) ? new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2 }).format(parsed) : "";
};
// El cero no se muestra al editar: lo que se escribe quedaría detrás (010000).
export const priceDraft = (value: number) => Number.isFinite(value) && value !== 0 ? new Intl.NumberFormat("es-AR", { useGrouping: false, maximumFractionDigits: 2 }).format(value) : "";
// Los importes se escriben solo con dígitos, punto de miles y coma decimal: sin signo ni letras.
export const amountText = (value: string) => value.replace(/[^\d.,]/g, "");
export const parsePrice = (value: string) => {
  const trimmed = value.trim();
  const normalized = trimmed.includes(",") || /^\d{1,3}(\.\d{3})+$/.test(trimmed)
    ? trimmed.replace(/\./g, "").replace(",", ".")
    : trimmed;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : 0;
};
export const integerInput = (value: number | string | null | undefined) => {
  if (value === null || value === undefined || value === "") return "";
  const parsed = typeof value === "number" ? value : Number(String(value).replace(/\D/g, ""));
  return Number.isFinite(parsed) ? Math.trunc(parsed).toLocaleString("es-AR") : "";
};
export const yearInput = (value: number | string | null | undefined) => {
  if (value === null || value === undefined || value === "") return "";
  const parsed = typeof value === "number" ? value : Number(String(value).replace(/\D/g, ""));
  return Number.isFinite(parsed) ? String(Math.trunc(parsed)) : "";
};
export const parseIntegerInput = (value: string) => {
  const normalized = value.trim().replace(/\D/g, "");
  return normalized ? Number(normalized) : 0;
};
export const initials = (value: string) => value.split(" ").map(part=>part[0]).join("").slice(0,2);
// Ganancia sobre el precio de costo de los repuestos; el backend es quien fija el valor guardado.
export const GANANCIA_REPUESTOS_PCT = 20;
export const precioFinal = (costo: number) => Math.round(costo * (100 + GANANCIA_REPUESTOS_PCT)) / 100;

export const montoEn = (value: number, moneda?: "ARS" | "USD") => moneda === "USD" ? foreignMoney(value) : money(value);
/** Importe de un documento con dos cuentas: las muestra por separado y nunca convierte entre monedas. */
export const pesosYDolares = (pesos: number, dolares = 0) => dolares > 0 ? (pesos > 0 ? `${money(pesos)} + ${foreignMoney(dolares)}` : foreignMoney(dolares)) : money(pesos);

/** Primera letra en mayúscula; el resto queda como se escribió. */
export const capitalizeFirst = (text: string) => text.replace(/^(\s*)(\p{L})/u, (_, space: string, letter: string) => space + letter.toLocaleUpperCase("es-AR"));
