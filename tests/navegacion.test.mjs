import assert from "node:assert/strict";
import test from "node:test";
import { etiquetaVolver, rutaDeVuelta } from "../lib/navegacion.ts";

const parametro = (ruta) => new URLSearchParams(ruta.split("?")[1]).get("returnTo");

test("vuelve a la ficha y desde ella al perfil del que se venía", () => {
  const perfil = rutaDeVuelta("/motos/7", "?returnTo=%2Fapp", "fichas");
  assert.equal(parametro(perfil), "/app");
  const ficha = rutaDeVuelta("/fichas/3", `?${new URLSearchParams({ returnTo: perfil })}`);
  assert.equal(parametro(ficha), perfil);
  assert.equal(etiquetaVolver(perfil, "Volver"), "Volver a perfil");
  assert.equal(etiquetaVolver(ficha, "Volver"), "Volver a la ficha");
});

test("no deja crecer sin límite la cadena de pantallas anteriores", () => {
  let ruta = "/motos/1";
  for (let i = 0; i < 20; i++) ruta = rutaDeVuelta("/fichas/2", `?${new URLSearchParams({ returnTo: ruta })}`);
  let niveles = 0;
  for (let actual = ruta; parametro(actual); actual = parametro(actual)) niveles++;
  assert.equal(niveles, 4);
});
