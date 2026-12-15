// Worker de «Presupuesto» (manifiesto v2, aislado en Deno, #202). Cada 30 s evalúa los topes de
// cada proyecto donde está activo: avisa al 80 % y al 100 % (report.send: bandeja y Slack) y
// guarda en memoria a quién pausar. El hook agent.tool.before niega las herramientas de esos
// agentes, salvo las de Mica. No toca el presupuesto del proyecto (el de los límites de Mica).
//
// En el almacén de cada proyecto:
//   ajustes  {porAgente, porDia, porTarea, offsetMin}  (los pone el panel; sin ajustes, nada)
//   estado   {dia, base, avisados}
import * as topes from "./topes.mjs";

const storeOf = (mica, project) => ({
  get: (key) => mica.call("storage.get", { project, key }).then((r) => r?.value ?? null),
  set: (key, value) => mica.call("storage.set", { project, key, value }),
});

// proyecto → {agente: motivo}. Si el worker se reinicia, se recalcula en la primera ronda.
const pausados = new Map();

async function evaluar(mica, project, { guardar }) {
  const s = storeOf(mica, project);
  const cfg = await s.get("ajustes");
  if (cfg == null) {
    pausados.delete(project);
    return null;
  }
  const [uso, tareas, estado] = await Promise.all([mica.call("usage.read", { project }), mica.call("tasks.list", { project }), s.get("estado")]);
  const r = topes.evaluar({ proyecto: project, ajustes: cfg, uso, tareas, estado, nowMs: Date.now() });
  if (guardar) {
    pausados.set(project, r.pausados);
    // Primero el estado: si el aviso falla, no se repite cada 30 s.
    await s.set("estado", r.estado);
    if (r.avisos.length) {
      await mica.call("report.send", { project, title: "Presupuesto", text: r.avisos.map((a) => `- ${a}`).join("\n") }).catch((e) => mica.log(`presupuesto de ${project}: ${e?.message ?? e}`));
    }
  }
  return r;
}

async function ronda(mica) {
  const proyectos = await mica.call("project.list").catch(() => []);
  const vivos = new Set(proyectos.map((p) => p.id));
  for (const p of pausados.keys()) if (!vivos.has(p)) pausados.delete(p);
  for (const { id } of proyectos) await evaluar(mica, id, { guardar: true }).catch((e) => mica.log(`presupuesto de ${id}: ${e?.message ?? e}`));
}

export default async function activate(mica) {
  mica.hooks.on("agent.tool.before", (ev) => {
    const why = topes.negar(pausados.get(ev?.project), ev?.agent, ev?.tool);
    return why ? { deny: why } : undefined;
  });
  const need = (p) => {
    if (typeof p !== "string" || !p) throw new Error("falta el proyecto");
    return p;
  };
  // El panel: el estado sin avisar ni guardar, y «Aplicar» tras guardar los ajustes.
  mica.panels.handle("estado", async ({ project }) => {
    const r = await evaluar(mica, need(project), { guardar: false });
    return r ? { resumen: r.resumen, pausados: r.pausados } : null;
  });
  mica.panels.handle("aplicar", async ({ project }) => {
    const r = await evaluar(mica, need(project), { guardar: true });
    return r ? { resumen: r.resumen, pausados: r.pausados } : null;
  });
  const tick = () => ronda(mica).catch((e) => mica.log(`presupuesto: ${e?.message ?? e}`));
  setInterval(tick, 30_000);
  tick();
  mica.log("presupuesto listo");
}
