import type { NextServiceResponse } from "./types";
import { formatDateInAr } from "./dates";

export const serviceDue = (row: NextServiceResponse) => row.atrasadoKm || row.atrasadoFecha;

const ANCHO = 1080;
const ALTO = 1350;
const WHATSAPP = "341 263-9357";

const cargarImagen = (src: string) => new Promise<HTMLImageElement>((resolve, reject) => {
  const image = new Image();
  image.onload = () => resolve(image);
  image.onerror = () => reject(new Error("No se pudo cargar el logo para el aviso."));
  image.src = src;
});

// Reparte el texto en renglones que entren en el ancho; corta las palabras que solas no entran.
function renglones(context: CanvasRenderingContext2D, texto: string, ancho: number) {
  const lineas: string[] = [];
  let actual = "";
  for (const palabra of texto.split(/\s+/).filter(Boolean)) {
    const candidata = actual ? `${actual} ${palabra}` : palabra;
    if (context.measureText(candidata).width <= ancho) { actual = candidata; continue; }
    if (actual) lineas.push(actual);
    actual = "";
    for (const letra of palabra) {
      if (context.measureText(actual + letra).width > ancho) { lineas.push(actual); actual = letra; }
      else actual += letra;
    }
  }
  if (actual) lineas.push(actual);
  return lineas;
}

/** Arma el aviso para mandarle al cliente y lo descarga como JPG. */
export async function descargarAvisoService(row: NextServiceResponse) {
  const [logo] = await Promise.all([
    cargarImagen("/brand/avianto-lockup-white.png"),
    document.fonts.load('500 40px "Arboria"'),
    document.fonts.load('700 40px "Arboria"'),
  ]);
  const canvas = document.createElement("canvas");
  canvas.width = ANCHO;
  canvas.height = ALTO;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Este navegador no puede generar la imagen del aviso.");
  const tokens = getComputedStyle(document.documentElement);
  const color = (nombre: string) => tokens.getPropertyValue(nombre).trim();
  const azul = color("--brand-blue");
  const rojo = color("--brand-red");
  const texto = color("--color-text");
  const suave = color("--color-text-muted");

  context.fillStyle = color("--brand-white");
  context.fillRect(0, 0, ANCHO, ALTO);
  context.fillStyle = azul;
  context.fillRect(0, 0, ANCHO, 270);
  context.fillRect(0, ALTO - 130, ANCHO, 130);
  context.fillStyle = rojo;
  context.fillRect(0, 270, ANCHO, 14);
  context.drawImage(logo, (ANCHO - 520) / 2, 270 / 2 - (520 * logo.height) / logo.width / 2, 520, (520 * logo.height) / logo.width);

  context.textAlign = "center";
  context.textBaseline = "alphabetic";
  let y = 400;
  const escribir = (valor: string, peso: number, tamano: number, tinta: string, maximo = 3) => {
    context.font = `${peso} ${tamano}px "Arboria", sans-serif`;
    context.fillStyle = tinta;
    for (const linea of renglones(context, valor, ANCHO - 160).slice(0, maximo)) {
      context.fillText(linea, ANCHO / 2, y);
      y += tamano * 1.25;
    }
  };

  escribir(row.cliente ? `¡Hola, ${row.cliente}!` : "¡Hola!", 700, 58, azul, 2);
  y += 30;
  escribir("Ya llegó la hora del próximo service de tu moto.", 500, 46, texto);
  y += 40;

  const arriba = y - 30;
  const datos = [
    { etiqueta: "MOTO", valor: row.moto },
    { etiqueta: "PATENTE", valor: row.patente },
    ...(row.atrasadoFecha && row.proximaFecha ? [{ etiqueta: "FECHA DEL SERVICE", valor: formatDateInAr(row.proximaFecha) }] : []),
  ];
  y += 40;
  for (const dato of datos) {
    escribir(dato.etiqueta, 700, 26, suave, 1);
    y += 12;
    escribir(dato.valor, 700, 46, texto, 2);
    y += 28;
  }
  context.strokeStyle = azul;
  context.lineWidth = 4;
  context.beginPath();
  context.roundRect(70, arriba, ANCHO - 140, y - arriba - 30, 24);
  context.stroke();

  y += 60;
  escribir("¡Te esperamos!", 700, 68, rojo, 1);
  y = ALTO - 52;
  escribir(`Turnos por WhatsApp: ${WHATSAPP}`, 700, 36, color("--brand-white"), 1);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
  if (!blob) throw new Error("No se pudo generar la imagen del aviso.");
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `aviso-service-${row.patente.replace(/[^A-Za-z0-9-]+/g, "-")}.jpg`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
