// Lógica pura del plugin «standup» (#201): cuándo toca el parte y qué dice. Sin Mica ni red, para
// probarla con node (app/src/standupPlugin.test.ts) y usarla igual en el worker y en el panel.

export const DEFAULTS = Object.freeze({ activo: true, hora: "09:00", dias: [1, 2, 3, 4, 5], offsetMin: 0 });

const pad = (n) => String(n).padStart(2, "0");

/** «09:30» → 570; null si no vale. */
export function minutos(hora) {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(hora ?? ""));
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/** Los ajustes guardados, saneados: lo que no vale vuelve al de por defecto. */
export function ajustes(raw) {
  const r = raw && typeof raw === "object" ? raw : {};
  const dias = Array.isArray(r.dias) ? [...new Set(r.dias.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort() : DEFAULTS.dias;
  return {
    activo: typeof r.activo === "boolean" ? r.activo : DEFAULTS.activo,
    hora: minutos(r.hora) == null ? DEFAULTS.hora : r.hora,
    dias,
    // getTimezoneOffset del navegador del panel: el worker en Deno no lee la zona horaria.
    offsetMin: Number.isInteger(r.offsetMin) && Math.abs(r.offsetMin) <= 14 * 60 ? r.offsetMin : 0,
  };
}

/** La fecha y el día de la semana en la hora del humano. */
export function local(nowMs, offsetMin) {
  const d = new Date(nowMs - offsetMin * 60_000);
  return { dia: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`, semana: d.getUTCDay(), min: d.getUTCHours() * 60 + d.getUTCMinutes() };
}

/** ¿Toca hoy y no se ha mandado ya? Devuelve el día (para apuntarlo) o null. */
export function toca(cfg, nowMs, ultimoDia) {
  const c = ajustes(cfg);
  if (!c.activo) return null;
  const l = local(nowMs, c.offsetMin);
  if (!c.dias.includes(l.semana) || l.min < minutos(c.hora) || ultimoDia === l.dia) return null;
  return l.dia;
}

const usd = (n) => `${(Math.round(n * 100) / 100).toFixed(2)} USD`;
const linea = (s, n) => {
  const t = String(s ?? "").replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

/**
 * El parte de un proyecto desde `desde` (segundos).
 * - tareas: las de tasks.list; agentes: los de agents.list; uso: el de usage.read.
 * - antes: el coste por agente del parte anterior ({agente: usd}), o null en el primero.
 * Devuelve {texto, vacio, coste}: `coste` se guarda para el siguiente.
 */
export function componer({ proyecto, tareas = [], agentes = [], uso = null, antes = null, desde }) {
  // Hecho: lo entregado desde el parte anterior, por quien lo entregó.
  const hechas = tareas.filter((t) => t.status === "done" && t.updated_at >= desde);
  const porAgente = new Map();
  for (const t of hechas) {
    const quien = t.handoff?.by || t.claimed_by || t.assignee || "sin agente";
    if (!porAgente.has(quien)) porAgente.set(quien, []);
    const resumen = linea(t.handoff?.done?.split("\n")[0], 160);
    porAgente.get(quien).push(`#${t.id} ${linea(t.title, 100)}${resumen ? ` — ${resumen}` : ""}`);
  }

  // Bloqueado: agentes esperando al humano o con error, y tareas que no avanzan.
  const bloqueos = [];
  for (const a of agentes) {
    if (a.state === "blocked") bloqueos.push(`${a.id} espera una decisión tuya`);
    if (a.state === "error") bloqueos.push(`${a.id} está con error`);
  }
  for (const t of tareas.filter((x) => x.status !== "done")) {
    if (t.blocked) bloqueos.push(`#${t.id} ${linea(t.title, 100)}: espera a ${t.depends_on?.length ? t.depends_on.map((d) => `#${d}`).join(", ") : "otra tarea"}`);
    else if (t.unclaimed_since) bloqueos.push(`#${t.id} ${linea(t.title, 100)}: sin recoger`);
    else if (t.warning) bloqueos.push(`#${t.id} ${linea(t.title, 100)}: ${linea(t.warning, 120)}`);
  }

  // Coste: lo gastado por cada agente desde el parte anterior.
  const coste = {};
  const gasto = [];
  for (const a of uso?.agents ?? []) {
    const total = Number(a.usage?.cost_usd) || 0;
    coste[a.agent_id] = total;
    const d = Math.max(0, total - (antes?.[a.agent_id] ?? 0));
    if (d >= 0.005) gasto.push([a.agent_id, d]);
  }
  gasto.sort((x, y) => y[1] - x[1]);
  const totalGasto = gasto.reduce((n, [, d]) => n + d, 0);

  const enMarcha = agentes.filter((a) => a.state === "working").map((a) => a.id);
  const vacio = !hechas.length && !bloqueos.length && !gasto.length;

  const partes = [];
  if (porAgente.size) {
    partes.push(["Hecho", [...porAgente].flatMap(([quien, ls]) => [`${quien}:`, ...ls.map((l) => `  - ${l}`)])]);
  }
  if (bloqueos.length) partes.push(["Bloqueado", bloqueos.map((b) => `- ${b}`)]);
  if (enMarcha.length) partes.push(["En marcha", [`- ${enMarcha.join(", ")}`]]);
  if (gasto.length) {
    const titulo = antes ? `Coste desde el parte anterior: ${usd(totalGasto)}` : `Coste acumulado (primer parte): ${usd(totalGasto)}`;
    partes.push([titulo, gasto.slice(0, 10).map(([q, d]) => `- ${q}: ${usd(d)}`)]);
  }
  const texto = partes.map(([t, ls]) => [t, ...ls].join("\n")).join("\n\n");
  return { texto: vacio ? `Sin novedades en ${proyecto}.` : texto, vacio, coste };
}
