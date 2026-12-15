// Panel de «Presupuesto»: los topes de este proyecto y cómo va el gasto.
import * as topes from "./topes.mjs";

const $ = (id) => document.getElementById(id);
const CAMPOS = ["porAgente", "porDia", "porTarea"];
const store = {
  get: (key) => mica.call("storage.get", { key }).then((r) => r?.value ?? null),
  set: (key, value) => mica.call("storage.set", { key, value }),
};
const pedir = (name) => mica.call("plugin.request", { name, data: {} });
const usd = (n) => `${(Math.round(n * 100) / 100).toFixed(2)} USD`;

function lista(el, items, vacio) {
  el.textContent = "";
  if (!items.length) {
    const li = document.createElement("li");
    li.className = "vacio";
    li.textContent = vacio;
    el.append(li);
  }
  for (const t of items) {
    const li = document.createElement("li");
    li.textContent = t;
    el.append(li);
  }
}

function pintar(r) {
  if (!r) {
    $("hoy").textContent = "Sin topes guardados: el plugin no hace nada en este proyecto.";
    lista($("agentes"), [], "—");
    lista($("pausados"), [], "Nadie");
    return;
  }
  const { resumen: s, pausados } = r;
  $("hoy").textContent = `Hoy (${s.hoy}): ${usd(s.delDia)}${s.topes.porDia ? ` de ${usd(s.topes.porDia)}` : ""}.`;
  const filas = Object.entries(s.porAgente)
    .sort((a, b) => b[1] - a[1])
    .map(([a, g]) => `${a}: ${usd(g)} en total${s.topes.porAgente ? ` de ${usd(s.topes.porAgente)}` : ""}, ${usd(s.hoyPorAgente[a] ?? 0)} hoy`);
  lista($("agentes"), filas, "Sin gasto todavía");
  lista($("pausados"), Object.entries(pausados).map(([a, m]) => `${a === "*" ? "Todos los agentes" : a} — ${m}`), "Nadie");
}

async function refrescar() {
  try {
    pintar(await pedir("estado"));
  } catch (e) {
    $("hoy").textContent = `No se pudo leer: ${e?.message ?? e}`;
  }
}

async function inicio() {
  const c = topes.ajustes(await store.get("ajustes"));
  for (const k of CAMPOS) $(k).value = c[k] ?? "";
  await refrescar();
  setInterval(refrescar, 30_000);
}

$("ajustes").addEventListener("submit", async (e) => {
  e.preventDefault();
  const raw = Object.fromEntries(CAMPOS.map((k) => [k, $(k).value === "" ? null : Number($(k).value)]));
  // La zona horaria la pone el panel: el worker no la conoce.
  const c = topes.ajustes({ ...raw, offsetMin: new Date().getTimezoneOffset() });
  await store.set("ajustes", c);
  $("guardado").textContent = "Guardado.";
  // Que se note ya (despausar al subir un tope), sin esperar a la ronda.
  try {
    pintar(await pedir("aplicar"));
  } catch {
    await refrescar();
  }
});

inicio();
