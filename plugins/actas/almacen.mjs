// Cómo guarda «Actas» sus actas en el almacén del plugin, que es por proyecto. Lo usan el panel
// (guardar, listar, borrar) y el worker (contexto para los agentes). Sin dependencias: corre en el
// panel, en Deno y en las pruebas de Node.
//
//   actas            → índice: [{ id, title, at, ok, decisions, actions, snippet }], lo último primero
//   acta:<id>        → el acta: resumen, decisiones, acciones, ocultos y cuántos trozos de texto
//   acta:<id>:t<n>   → la transcripción enmascarada, en trozos (cada valor va hasta 64 KiB)

export const MAX_ACTAS = 50;
/// Caracteres por trozo: 20 000 caben con holgura en 64 KiB aunque todo lleve tildes.
export const CHUNK = 20000;
/// Lo que se da a un agente como mucho (Mica recorta en 16 KiB).
export const MAX_GET = 15000;

const INDEX = "actas";
const key = (id) => `acta:${id}`;
const chunkKey = (id, n) => `acta:${id}:t${n}`;

/// Un id como los de Actas (`<segundos>-<hex>`): sin él no se toca nada.
export const idOk = (id) => typeof id === "string" && /^[0-9a-z-]{1,64}$/.test(id);

/// Lo que hace falta del almacén: `get(key)`, `set(key, value)` y `delete(key)`, con promesas.
/// En el panel es `mica.call("storage.*")`; en el worker, lo mismo con el proyecto.
export async function index(store) {
  const v = await store.get(INDEX);
  return Array.isArray(v) ? v.filter((a) => a && idOk(a.id)) : [];
}

/// Guarda un acta. `t` es lo que devuelve audio.transcribe y `s` lo de audio.summarize (o null).
/// Si ya hay `MAX_ACTAS`, borra las más antiguas. Devuelve el acta guardada.
export async function save(store, { id, title, t, s, at, privada = false }) {
  if (!idOk(id)) throw new Error("id de acta no válido");
  const text = String(t?.text ?? "");
  const chunks = [];
  for (let i = 0; i < text.length; i += CHUNK) chunks.push(text.slice(i, i + CHUNK));
  const acta = {
    id,
    title: String(title || "Reunión").slice(0, 200),
    at: at ?? Date.now(),
    language: t?.language ?? null,
    seconds: t?.audioSeconds ?? null,
    ok: s?.ok === true,
    reason: s?.ok ? "" : String(s?.reason ?? "sin resumen"),
    summary: s?.ok ? String(s.summary ?? "") : "",
    decisions: s?.ok ? (s.decisions ?? []).map((d) => ({ id: d.id, title: String(d.title) })) : [],
    actions: s?.ok ? (s.actions ?? []).map((d) => ({ id: d.id, title: String(d.title) })) : [],
    // Cuántos y de qué tipo, nunca el valor.
    masked: Math.max(text.split("[secreto oculto:").length - 1, Number(s?.masked ?? 0)),
    maskedKinds: [...new Set([...(Array.isArray(t?.masked) ? t.masked : []), ...(s?.maskedKinds ?? [])])],
    chunks: chunks.length,
    // Seguridad #109: una reunión delicada se guarda sin dársela a los agentes del proyecto.
    private: privada === true,
  };
  // El almacén tiene topes (8 MiB entre todos los proyectos, 500 claves): si no cabe, se borran
  // las actas más antiguas de este proyecto y se vuelve a intentar.
  const put = async (k, v) => {
    for (;;) {
      try {
        return await store.set(k, v);
      } catch (e) {
        const list = (await index(store)).filter((x) => x.id !== id);
        if (!/MiB|claves/.test(String(e?.message ?? e)) || !list.length) throw e;
        await remove(store, list[list.length - 1].id);
      }
    }
  };
  try {
    for (let n = 0; n < chunks.length; n++) await put(chunkKey(id, n), chunks[n]);
    await put(key(id), acta);
  } catch (e) {
    // Si no cabe ni borrando las antiguas, no quedan trozos huérfanos ocupando cuota (QA #110).
    for (let n = 0; n < chunks.length; n++) await store.delete(chunkKey(id, n)).catch(() => {});
    throw e;
  }
  const list = (await index(store)).filter((a) => a.id !== id);
  list.unshift(entry(acta));
  for (const old of list.splice(MAX_ACTAS)) await remove(store, old.id, { keepIndex: true });
  await store.set(INDEX, list);
  return acta;
}

/// Una entrada del índice: lo que hace falta para listar y buscar sin leer el acta entera.
function entry(a) {
  return {
    id: a.id,
    title: a.title,
    at: a.at,
    ok: a.ok,
    decisions: a.decisions.map((d) => d.title),
    actions: a.actions.map((d) => d.title),
    snippet: (a.summary || a.reason).slice(0, 300),
    private: a.private === true,
  };
}

/// Cambia el resumen de un acta ya guardada (al volver a resumir).
export async function setSummary(store, id, s) {
  const a = await get(store, id);
  if (!a) throw new Error(`no hay un acta ${id}`);
  a.ok = s?.ok === true;
  a.reason = a.ok ? "" : String(s?.reason ?? "sin resumen");
  a.summary = a.ok ? String(s.summary ?? "") : "";
  a.decisions = a.ok ? (s.decisions ?? []).map((d) => ({ id: d.id, title: String(d.title) })) : [];
  a.actions = a.ok ? (s.actions ?? []).map((d) => ({ id: d.id, title: String(d.title) })) : [];
  a.maskedKinds = [...new Set([...(a.maskedKinds ?? []), ...(s?.maskedKinds ?? [])])];
  a.masked = Math.max(a.masked ?? 0, Number(s?.masked ?? 0));
  await store.set(key(id), a);
  const list = (await index(store)).map((x) => (x.id === id ? entry(a) : x));
  await store.set(INDEX, list);
  return a;
}

/// Comparte o no un acta con los agentes del proyecto (contexto_buscar, contexto_leer y los
/// adjuntos de las tareas nuevas).
export async function setPrivate(store, id, on) {
  const a = await get(store, id);
  if (!a) throw new Error(`no hay un acta ${id}`);
  a.private = on === true;
  await store.set(key(id), a);
  await store.set(INDEX, (await index(store)).map((x) => (x.id === id ? entry(a) : x)));
  return a;
}

export async function get(store, id) {
  if (!idOk(id)) return null;
  const a = await store.get(key(id));
  return a && typeof a === "object" ? a : null;
}

/// La transcripción enmascarada, juntando los trozos.
export async function transcript(store, a) {
  let out = "";
  for (let n = 0; n < (a?.chunks ?? 0); n++) out += String((await store.get(chunkKey(a.id, n))) ?? "");
  return out;
}

export async function remove(store, id, { keepIndex = false } = {}) {
  if (!idOk(id)) return;
  const a = await get(store, id);
  for (let n = 0; n < (a?.chunks ?? 0); n++) await store.delete(chunkKey(id, n));
  await store.delete(key(id));
  if (!keepIndex) await store.set(INDEX, (await index(store)).filter((x) => x.id !== id));
}

// Quita tildes y mayúsculas para comparar palabras.
const normal = (s) => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const words = (s) => normal(s).split(/[^a-z0-9ñ]+/).filter((p) => p.length > 2);
const fecha = (ms) => new Date(ms).toISOString().slice(0, 10);

/// Las actas que más se parecen a `query`: el título y las decisiones cuentan doble. Como mucho 8.
export async function search(store, query) {
  const q = words(query);
  if (!q.length) return [];
  return (await index(store))
    .filter((a) => !a.private)
    .map((a) => {
      const strong = new Set(words([a.title, ...a.decisions].join(" ")));
      const weak = new Set(words([a.snippet, ...a.actions].join(" ")));
      return { a, score: q.reduce((n, w) => n + (strong.has(w) ? 2 : 0) + (weak.has(w) ? 1 : 0), 0) };
    })
    .filter((x) => x.score > 0)
    .sort((x, y) => y.score - x.score || y.a.at - x.a.at)
    .slice(0, 8)
    .map(({ a }) => ({ id: a.id, title: `Acta del ${fecha(a.at)}: ${a.title}`, snippet: a.snippet }));
}

/// El acta entera como texto para un agente: resumen, decisiones y tareas (propuestas, que el
/// humano aprueba o no en la bandeja) y la transcripción, recortada.
export async function render(store, id) {
  const a = await get(store, id);
  // Una privada no existe para los agentes: el mismo error que si no estuviera.
  if (!a || a.private) throw new Error(`no hay un acta ${id}`);
  const lines = [`# Acta del ${fecha(a.at)}: ${a.title}`, ""];
  lines.push(a.ok ? a.summary : `Sin resumen (${a.reason}).`, "");
  if (a.decisions.length) lines.push("## Decisiones (propuestas a la memoria del proyecto)", ...a.decisions.map((d) => `- ${d.title}`), "");
  if (a.actions.length) lines.push("## Acciones (propuestas como tareas)", ...a.actions.map((d) => `- ${d.title}`), "");
  if (a.masked) lines.push(`${a.masked === 1 ? "Se ocultó 1 secreto" : `Se ocultaron ${a.masked} secretos`} (${a.maskedKinds.join(", ")}).`, "");
  lines.push("## Transcripción (enmascarada)");
  let text = lines.join("\n") + "\n" + (await transcript(store, a));
  if (text.length > MAX_GET) text = text.slice(0, MAX_GET) + "\n… (recortada)";
  return { title: `Acta del ${fecha(a.at)}: ${a.title}`, text };
}

const ESTADO_TAREA = { open: "abierta", claimed: "en curso", done: "hecha" };

/// Qué fue de una decisión o tarea propuesta en la bandeja (#198), en una frase, a partir de lo
/// que da audio.links. Sin enlace (una Mica anterior a 0.138, o una propuesta que no cupo): null.
export function destino(link) {
  if (!link || typeof link !== "object") return null;
  if (link.state === "descartado") return "descartada";
  if (link.state === "propuesto") return "pendiente en tu bandeja";
  if (link.kind === "decision") return link.memory ? `en la memoria: ${link.memory}` : "aprobada";
  if (link.task == null) return "aprobada";
  const st = ESTADO_TAREA[link.taskStatus] ?? "en el tablero";
  return `tarea #${link.task} (${st})`;
}

/// Los enlaces por id de propuesta y tipo, para pintarlos al lado de cada decisión y tarea.
export function porPropuesta(links) {
  const out = { decision: new Map(), accion: new Map() };
  for (const l of Array.isArray(links) ? links : []) if (out[l?.kind]) out[l.kind].set(l.proposal, l);
  return out;
}
