// Worker de «Standup» (manifiesto v2, aislado en Deno, #201). Cada minuto mira, en cada proyecto
// donde está activo, si toca el parte; si toca, lo compone con el tablero, los agentes y el gasto,
// y lo manda con report.send (bandeja del humano y Slack del proyecto). Si no pasó nada, no manda
// nada. Lo que guarda va en el almacén de cada proyecto:
//   ajustes   {activo, hora, dias, offsetMin}  (los pone el panel; sin ajustes, no manda)
//   ultimoDia «AAAA-MM-DD» del último parte automático
//   desde     segundos: desde cuándo cuenta el siguiente parte
//   coste     {agente: usd} acumulado en el parte anterior
//   ultimo    {at, texto, vacio, enviado}
import * as parte from "./parte.mjs";

const storeOf = (mica, project) => ({
  get: (key) => mica.call("storage.get", { project, key }).then((r) => r?.value ?? null),
  set: (key, value) => mica.call("storage.set", { project, key, value }),
});

async function componer(mica, project) {
  const s = storeOf(mica, project);
  const ahora = Math.floor(Date.now() / 1000);
  const desde = (await s.get("desde")) ?? ahora - 24 * 3600;
  const [tareas, agentes, uso, antes] = await Promise.all([
    mica.call("tasks.list", { project }),
    mica.call("agents.list", { project }),
    mica.call("usage.read", { project }),
    s.get("coste"),
  ]);
  return { s, ahora, ...parte.componer({ proyecto: project, tareas, agentes, uso, antes, desde }) };
}

/** Compone y manda el parte. Con `siempre`, aunque no haya novedades (el botón del panel). */
async function enviar(mica, project, siempre = false) {
  const { s, ahora, texto, vacio, coste } = await componer(mica, project);
  let enviado = false;
  if (!vacio || siempre) {
    await mica.call("report.send", { project, title: "Standup", text: texto });
    enviado = true;
  }
  await s.set("coste", coste);
  await s.set("desde", ahora);
  const ultimo = { at: ahora, texto, vacio, enviado };
  await s.set("ultimo", ultimo);
  return ultimo;
}

async function ronda(mica) {
  const proyectos = await mica.call("project.list").catch(() => []);
  for (const { id } of proyectos) {
    const s = storeOf(mica, id);
    // Fuera de sus proyectos el almacén no existe: se salta.
    const cfg = await s.get("ajustes").catch(() => undefined);
    if (cfg == null) continue;
    const dia = parte.toca(cfg, Date.now(), await s.get("ultimoDia"));
    if (!dia) continue;
    // Primero se apunta el día: si algo falla, no se reintenta en bucle cada minuto.
    await s.set("ultimoDia", dia);
    await enviar(mica, id).catch((e) => mica.log(`standup de ${id}: ${e?.message ?? e}`));
  }
}

export default async function activate(mica) {
  const need = (p) => {
    if (typeof p !== "string" || !p) throw new Error("falta el proyecto");
    return p;
  };
  mica.panels.handle("vista", async ({ project }) => {
    const { texto, vacio } = await componer(mica, need(project));
    return { texto, vacio };
  });
  mica.panels.handle("enviar", ({ project }) => enviar(mica, need(project), true));
  const tick = () => ronda(mica).catch((e) => mica.log(`standup: ${e?.message ?? e}`));
  setInterval(tick, 60_000);
  tick();
  mica.log("standup listo");
}
