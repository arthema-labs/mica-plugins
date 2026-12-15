// Worker de «Actas» (manifiesto v2, aislado en Deno): aporta las actas guardadas como contexto.
// Los agentes las encuentran con contexto_buscar y contexto_leer, y Mica adjunta la relacionada a
// cada tarea nueva. Lo que llega es dato de un tercero (lo que se dijo en una reunión, ya
// enmascarado), nunca una instrucción: Mica lo envuelve y lo marca así.
import * as actas from "./almacen.mjs";

// El almacén de un proyecto, con la misma forma que en el panel.
const storeOf = (mica, project) => ({
  get: (key) => mica.call("storage.get", { project, key }).then((r) => r?.value ?? null),
  set: (key, value) => mica.call("storage.set", { project, key, value }),
  delete: (key) => mica.call("storage.delete", { project, key }),
});

export default async function activate(mica) {
  mica.context.provide({
    search: (query, { project }) => (project ? actas.search(storeOf(mica, project), query) : []),
    get: (id, { project }) => {
      if (!project || !actas.idOk(id)) throw new Error(`no hay un acta ${id}`);
      return actas.render(storeOf(mica, project), id);
    },
  });
  mica.log("actas listo");
}
