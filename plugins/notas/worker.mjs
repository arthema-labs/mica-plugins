// Worker de ejemplo de Mica (manifiesto v2): corre aislado en Deno. Solo lee su carpeta, no
// tiene red y no puede ejecutar programas. Aporta contexto con ctx.context.provide y escucha
// los eventos del tablero que declaró.
const carpeta = new URL("./notas/", import.meta.url);

async function leerNotas() {
  const notas = [];
  for await (const e of Deno.readDir(carpeta)) {
    if (!e.isFile || !e.name.endsWith(".md")) continue;
    const texto = await Deno.readTextFile(new URL(e.name, carpeta));
    const titulo = (texto.match(/^#\s+(.+)$/m)?.[1] ?? e.name).trim();
    notas.push({ id: e.name.replace(/\.md$/, ""), titulo, texto });
  }
  return notas;
}

// Quita tildes y mayúsculas para comparar palabras.
const normal = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const palabras = (s) => normal(s).split(/[^a-z0-9ñ]+/).filter((p) => p.length > 2);

export default async function activate(mica) {
  const notas = await leerNotas();
  let vistas = { creadas: 0, entregadas: 0 };

  mica.context.provide({
    // Lo más parecido primero: cuántas palabras de la consulta salen en la nota (el título cuenta doble).
    search(query) {
      const q = palabras(query);
      return notas
        .map((n) => {
          const t = palabras(n.titulo);
          const cuerpo = new Set(palabras(n.texto));
          const puntos = q.reduce((a, p) => a + (t.includes(p) ? 2 : 0) + (cuerpo.has(p) ? 1 : 0), 0);
          return { n, puntos };
        })
        .filter((x) => x.puntos > 0)
        .sort((a, b) => b.puntos - a.puntos)
        .map(({ n }) => ({ id: n.id, title: n.titulo, snippet: n.texto.replace(/^#.*$/m, "").trim().slice(0, 200) }));
    },
    get(id) {
      const n = notas.find((x) => x.id === id);
      if (!n) throw new Error(`no hay una nota ${id}`);
      return { title: n.titulo, text: n.texto };
    },
  });

  mica.on("task.created", ({ project, id, title }) => {
    vistas.creadas++;
    mica.log(`tarea creada en ${project}: #${id} «${title}»`);
  });
  mica.on("task.done", ({ project, id, title }) => {
    vistas.entregadas++;
    mica.log(`tarea entregada en ${project}: #${id} «${title}»`);
  });

  mica.commands.register("resumen", () => `${notas.length} notas (${notas.map((n) => n.titulo).join(", ")}). Tareas vistas: ${vistas.creadas} creadas, ${vistas.entregadas} entregadas.`);

  mica.log(`notas listo: ${notas.length} notas`);
}
