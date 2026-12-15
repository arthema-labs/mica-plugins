// Lógica pura del plugin «presupuesto» (#202): con lo gastado y los topes, qué avisar y a quién
// pausar. Sin Mica ni red, para probarla con node (app/src/presupuestoPlugin.test.ts).
//
// Tres topes, todos opcionales y en USD:
//   porAgente  lo que lleva gastado cada agente (acumulado, también los ya cerrados)
//   porDia     lo que gasta todo el proyecto en el día (desde las 00:00 de tu hora)
//   porTarea   lo que lleva una tarea reclamada
// Al 80 % se avisa una vez; al 100 %, se avisa y se pausa: el hook niega las herramientas del
// agente (todos los del proyecto, si es el del día) salvo las de Mica.

export const AVISO = 0.8;

const pad = (n) => String(n).padStart(2, "0");
const usd = (n) => `${(Math.round(n * 100) / 100).toFixed(2)} USD`;
const tope = (v) => (typeof v === "number" && Number.isFinite(v) && v > 0 && v <= 100_000 ? Math.round(v * 100) / 100 : null);

/** Los ajustes guardados, saneados: lo que no vale es «sin tope». */
export function ajustes(raw) {
  const r = raw && typeof raw === "object" ? raw : {};
  return {
    porAgente: tope(r.porAgente),
    porDia: tope(r.porDia),
    porTarea: tope(r.porTarea),
    offsetMin: Number.isInteger(r.offsetMin) && Math.abs(r.offsetMin) <= 14 * 60 ? r.offsetMin : 0,
  };
}

/** El día en la hora del humano, «AAAA-MM-DD». */
export function dia(nowMs, offsetMin) {
  const d = new Date(nowMs - offsetMin * 60_000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/**
 * Evalúa un proyecto.
 * - uso: el de usage.read ({agents: [{agent_id, usage: {cost_usd}}]}).
 * - tareas: las de tasks.list.
 * - estado: el guardado ({dia, base, avisados}) o null.
 * Devuelve {estado, avisos: [texto], pausados: {agente: motivo}, resumen}.
 */
export function evaluar({ proyecto, ajustes: raw, uso, tareas = [], estado, nowMs }) {
  const c = ajustes(raw);
  const hoy = dia(nowMs, c.offsetMin);
  const gasto = Object.fromEntries((uso?.agents ?? []).map((a) => [a.agent_id, Number(a.usage?.cost_usd) || 0]));

  // La base del día: lo que llevaba cada agente al empezar. Un agente que no está en ella es de
  // hoy: cuenta entero. El primer día que corre el plugin, desde ese momento.
  const nuevoDia = !estado || estado.dia !== hoy;
  const base = nuevoDia ? { ...gasto } : { ...(estado.base ?? {}) };
  const hoyPor = Object.fromEntries(Object.entries(gasto).map(([a, g]) => [a, Math.max(0, g - (base[a] ?? 0))]));
  const delDia = Object.values(hoyPor).reduce((n, g) => n + g, 0);

  // Los avisos dados, por clave (tope, sujeto, periodo y valor del tope: si lo subes, vuelve a avisar).
  const avisados = new Set(nuevoDia ? (estado?.avisados ?? []).filter((k) => !k.startsWith("dia:")) : (estado?.avisados ?? []));
  const avisos = [];
  const pausados = {};
  const mirar = (clave, sujeto, gastado, limite, pausar) => {
    if (limite == null) return;
    const lleno = gastado >= limite;
    if (lleno) for (const a of pausar) pausados[a] ??= `${sujeto}: ${usd(gastado)} de ${usd(limite)}`;
    const nivel = lleno ? 100 : gastado >= limite * AVISO ? 80 : 0;
    if (!nivel) return;
    const k = `${clave}:${limite}:${nivel}`;
    if (avisados.has(k)) return;
    avisados.add(k);
    avisos.push(
      lleno
        ? `${sujeto} llegó a su tope: ${usd(gastado)} de ${usd(limite)}. ${pausar[0] === "*" ? "Pausados todos sus agentes" : `Pausado: ${pausar.join(", ")}`} (sin herramientas, salvo las de Mica) hasta que subas el tope en el panel de Presupuesto.`
        : `${sujeto} va por el ${Math.round((gastado / limite) * 100)} %: ${usd(gastado)} de ${usd(limite)}. Al llegar, se pausa.`,
    );
  };

  for (const [a, g] of Object.entries(gasto)) mirar(`agente:${a}`, `El agente ${a}`, g, c.porAgente, [a]);
  // El del día pausa a todo el proyecto («*»), también a los agentes que se lancen después.
  mirar(`dia:${hoy}`, `El gasto de hoy en ${proyecto}`, delDia, c.porDia, ["*"]);
  for (const t of tareas.filter((x) => x.status === "claimed" && x.claimed_by)) {
    mirar(`tarea:${t.id}`, `La tarea #${t.id}`, Number(t.usage?.cost_usd) || 0, c.porTarea, [t.claimed_by]);
  }

  // Que no crezca sin fin: solo los de hoy, los de agentes y los de tareas sin entregar.
  const abiertas = new Set(tareas.filter((t) => t.status !== "done").map((t) => `tarea:${t.id}:`));
  const guardar = [...avisados].filter((k) => !k.startsWith("tarea:") || [...abiertas].some((p) => k.startsWith(p))).slice(-500);

  return {
    estado: { dia: hoy, base, avisados: guardar },
    avisos,
    pausados,
    resumen: { hoy, delDia, porAgente: gasto, hoyPorAgente: hoyPor, topes: c },
  };
}

/** ¿Se niega esta herramienta? Las de Mica pasan siempre, para que pueda entregar o avisar. */
export function negar(pausados, agente, herramienta) {
  if (typeof herramienta === "string" && herramienta.startsWith("mcp__mica__")) return null;
  const m = pausados?.[agente] ?? pausados?.["*"];
  return m ? `Presupuesto: ${m}. No uses más herramientas: espera a que el humano suba el tope (le ha llegado a su bandeja). Si no puedes seguir sin gastar, entrega o suelta tu tarea con su traspaso.` : null;
}
