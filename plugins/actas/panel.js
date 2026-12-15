// Panel de «Actas». Graba (con el aviso de Mica siempre visible), transcribe en este equipo,
// resume con Claude sin herramientas y guarda el acta en el almacén del proyecto. Todo lo que
// pinta va con textContent: el texto viene de lo que dijo un tercero.
import * as actas from "./almacen.mjs";

const $ = (id) => document.getElementById(id);
const store = {
  get: (key) => mica.call("storage.get", { key }).then((r) => r?.value ?? null),
  set: (key, value) => mica.call("storage.set", { key, value }),
  delete: (key) => mica.call("storage.delete", { key }),
};
const estado = (t, error = false) => {
  $("estado").textContent = t;
  $("estado").className = error ? "estado error" : "estado";
};
const motivo = (e) => (e && e.message) || String(e);
let grabando = null;
let abierta = null;

function li(text, extra, after) {
  const el = document.createElement("li");
  if (extra) {
    const s = document.createElement("span");
    s.className = "fecha";
    s.textContent = extra;
    el.append(s);
  }
  el.append(document.createTextNode(text));
  if (after) {
    const s = document.createElement("span");
    s.className = "destino";
    s.textContent = after;
    el.append(s);
  }
  return el;
}

async function pintarLista() {
  const lista = await actas.index(store).catch(() => []);
  const ul = $("lista");
  ul.replaceChildren();
  if (!lista.length) return ul.append(li("Aún no hay actas en este proyecto."));
  for (const a of lista) {
    const cuenta = [a.decisions.length && `${a.decisions.length} decisiones`, a.actions.length && `${a.actions.length} tareas`].filter(Boolean).join(" · ");
    const el = li(`${a.title}${a.ok ? "" : " · sin resumen"}${a.private ? " · no compartida" : ""}`, new Date(a.at).toLocaleDateString(), cuenta);
    if (a.snippet) {
      const p = document.createElement("div");
      p.className = "snip";
      p.textContent = a.snippet;
      el.append(p);
    }
    el.onclick = () => abrir(a.id);
    ul.append(el);
  }
}

async function abrir(id) {
  const a = await actas.get(store, id);
  if (!a) return pintarLista();
  abierta = a;
  $("detalle").hidden = false;
  $("d-titulo").textContent = `${a.title} · ${new Date(a.at).toLocaleString()}`;
  $("d-resumen").textContent = a.summary;
  $("d-sin").hidden = a.ok;
  $("d-sin").textContent = a.ok ? "" : `Sin resumen: ${a.reason}`;
  $("d-resumir").hidden = a.ok;
  // Qué fue de cada una en la bandeja (#198). Con una Mica sin audio.links, solo el título.
  const links = actas.porPropuesta(await mica.call("audio.links", { id }).catch(() => []));
  if (abierta?.id !== id) return;
  for (const [k, kind, items] of [["decisiones", "decision", a.decisions], ["acciones", "accion", a.actions]]) {
    $(`d-${k}-b`).hidden = !items.length;
    $(`d-${k}`).replaceChildren(...items.map((d) => li(d.title, null, actas.destino(links[kind].get(d.id)))));
  }
  $("d-ocultos").textContent = a.masked ? `${a.masked === 1 ? "Se ocultó 1 secreto" : `Se ocultaron ${a.masked} secretos`} (${a.maskedKinds.join(", ")}): aquí nunca está el valor.` : "";
  $("d-privada").checked = a.private === true;
  $("d-texto").textContent = await actas.transcript(store, a);
}

async function resumir(id, title) {
  estado("Resumiendo con Claude (sin herramientas)…");
  return mica.call("audio.summarize", { id, title }).catch((e) => ({ ok: false, reason: motivo(e) }));
}

async function hacerActa(id) {
  const title = $("titulo").value.trim() || `Reunión del ${new Date().toLocaleDateString()}`;
  let t;
  try {
    estado("Transcribiendo en este equipo… (puede tardar unos minutos)");
    t = await mica.call("audio.transcribe", { id });
  } catch (e) {
    // El audio se queda si la transcripción falla: se puede volver a intentar.
    if (e && e.code === "model_missing") $("modelo").hidden = false;
    estado(`No se pudo transcribir: ${motivo(e)}`, true);
    return;
  }
  const s = t.summarizable ? await resumir(id, title) : { ok: false, reason: "la transcripción no se guardó para resumirla" };
  const a = await actas.save(store, { id, title, t, s, privada: $("privada").checked });
  estado(a.ok ? `Acta guardada: ${a.decisions.length} decisiones y ${a.actions.length} tareas en tu bandeja.` : `Acta guardada sin resumen: ${a.reason}`, !a.ok);
  $("titulo").value = "";
  $("privada").checked = false;
  await pintarLista();
  await abrir(id);
}

$("avisado").onchange = () => ($("empezar").disabled = !$("avisado").checked || !!grabando);
$("empezar").onclick = async () => {
  try {
    const st = await mica.call("audio.status");
    if (!st.available) return estado(`No se puede grabar en este equipo: ${st.reason ?? "sin capturador"}`, true);
    const r = await mica.call("audio.start");
    grabando = r.id;
    $("empezar").hidden = true;
    $("parar").hidden = false;
    estado(st.systemAudio ? "Grabando el micrófono y el audio de la reunión." : "Grabando solo el micrófono (sin audio del sistema en este equipo).");
  } catch (e) {
    estado(`No se pudo grabar: ${motivo(e)}`, true);
  }
};
$("parar").onclick = async () => {
  const id = grabando;
  $("parar").disabled = true;
  try {
    await mica.call("audio.stop");
    grabando = null;
    $("parar").hidden = true;
    $("empezar").hidden = false;
    $("avisado").checked = false;
    $("empezar").disabled = true;
    await hacerActa(id);
  } catch (e) {
    estado(`No se pudo parar: ${motivo(e)}`, true);
  } finally {
    $("parar").disabled = false;
  }
};
$("descargar").onclick = async () => {
  try {
    const m = await mica.call("audio.downloadModel");
    $("modelo").hidden = !!m.downloaded;
    estado(m.downloaded ? "Modelo descargado: vuelve a grabar." : "El modelo no se descargó.");
  } catch (e) {
    estado(`No se pudo descargar: ${motivo(e)}`, true);
  }
};
$("d-resumir").onclick = async () => {
  if (!abierta) return;
  const s = await resumir(abierta.id, abierta.title);
  await actas.setSummary(store, abierta.id, s);
  estado(s.ok ? "Resumida." : `Sigue sin resumen: ${s.reason}`, !s.ok);
  await pintarLista();
  await abrir(abierta.id);
};
$("d-borrar").onclick = async () => {
  if (!abierta) return;
  await mica.call("audio.discard", { id: abierta.id }).catch(() => {});
  await actas.remove(store, abierta.id);
  abierta = null;
  $("detalle").hidden = true;
  estado("Acta borrada.");
  await pintarLista();
};
$("d-privada").onchange = async () => {
  if (!abierta) return;
  const on = $("d-privada").checked;
  await actas.setPrivate(store, abierta.id, on);
  estado(on ? "Esta acta ya no la ven los agentes." : "Los agentes de este proyecto pueden leer esta acta.");
  await pintarLista();
};
$("d-cerrar").onclick = () => {
  abierta = null;
  $("detalle").hidden = true;
};

// Solo en los bundles de prueba de Mica (MICA_PRUEBA_AUTO=acta; nunca en una publicación): hace el
// acta de una grabación que dejó el script de prueba, sin clics.
mica.on("mica.pruebaAuto", (d) => {
  if (d && d.accion === "acta" && actas.idOk(d.id)) {
    $("titulo").value = "Prueba de Actas";
    hacerActa(d.id).catch((e) => estado(`No se pudo hacer el acta: ${motivo(e)}`, true));
  }
});

// Si se abre el panel con una grabación suya en curso, se puede parar desde aquí.
mica
  .call("audio.status")
  .then((st) => {
    if (st.recording?.mine) {
      grabando = st.recording.id;
      $("empezar").hidden = true;
      $("parar").hidden = false;
      estado("Hay una grabación en curso.");
    }
  })
  .catch(() => {});
pintarLista();
