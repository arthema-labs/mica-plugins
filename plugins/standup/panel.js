// Panel de «Standup»: los ajustes de este proyecto, ver el parte y mandarlo ya.
import * as parte from "./parte.mjs";

const $ = (id) => document.getElementById(id);
const NOMBRES = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const store = {
  get: (key) => mica.call("storage.get", { key }).then((r) => r?.value ?? null),
  set: (key, value) => mica.call("storage.set", { key, value }),
};
const pedir = (name) => mica.call("plugin.request", { name, data: {} });
const fecha = (s) => new Date(s * 1000).toLocaleString();

function pintarUltimo(u, titulo = "Último parte") {
  $("titulo-parte").textContent = u?.at ? `${titulo} · ${fecha(u.at)}${u.enviado === false ? " (sin novedades: no se mandó)" : ""}` : titulo;
  $("parte").textContent = u?.texto ?? "Todavía no hay ninguno.";
}

async function inicio() {
  const guardados = await store.get("ajustes");
  const c = parte.ajustes(guardados ?? { ...parte.DEFAULTS, activo: false });
  $("activo").checked = c.activo;
  $("hora").value = c.hora;
  for (const d of [1, 2, 3, 4, 5, 6, 0]) {
    const l = document.createElement("label");
    const i = document.createElement("input");
    i.type = "checkbox";
    i.value = String(d);
    i.checked = c.dias.includes(d);
    l.append(i, ` ${NOMBRES[d]}`);
    $("dias").append(l);
  }
  pintarUltimo(await store.get("ultimo"));
}

$("ajustes").addEventListener("submit", async (e) => {
  e.preventDefault();
  const dias = [...$("dias").querySelectorAll("input:checked")].map((i) => Number(i.value));
  // La zona horaria la pone el panel: el worker no la conoce.
  const c = parte.ajustes({ activo: $("activo").checked, hora: $("hora").value, dias, offsetMin: new Date().getTimezoneOffset() });
  await store.set("ajustes", c);
  $("guardado").textContent = c.activo ? `Guardado: ${c.dias.map((d) => NOMBRES[d]).join(", ")} a las ${c.hora}.` : "Guardado: desactivado.";
});

$("ver").addEventListener("click", async () => {
  try {
    const v = await pedir("vista");
    pintarUltimo({ texto: v.texto }, "Así saldría ahora (no se ha mandado)");
  } catch (e) {
    $("parte").textContent = `No se pudo componer: ${e?.message ?? e}`;
  }
});

$("enviar").addEventListener("click", async () => {
  $("enviar").disabled = true;
  try {
    pintarUltimo(await pedir("enviar"));
  } catch (e) {
    const m = String(e?.message ?? e);
    // El botón y el parte automático comparten el tope de Mica: 6 partes por hora.
    $("parte").textContent = /partes en la última hora/.test(m) ? "Ya se han mandado 6 partes en la última hora (es el tope de Mica). Prueba un poco más tarde." : `No se pudo mandar: ${m}`;
  } finally {
    $("enviar").disabled = false;
  }
});

inicio();
