// Panel de ejemplo de Mica: usa window.mica (call, on) con las capacidades del manifiesto.
const $ = (id) => document.getElementById(id);
const lista = (el, items, pintar) => {
  el.textContent = "";
  if (!items.length) {
    const li = document.createElement("li");
    li.className = "vacio";
    li.textContent = "Nada por ahora";
    el.append(li);
  }
  for (const it of items) el.append(pintar(it));
};

async function agentes() {
  const list = await mica.call("agents.list");
  lista($("agentes"), list, (a) => {
    const li = document.createElement("li");
    li.textContent = a.id;
    const s = document.createElement("span");
    s.className = "estado";
    s.textContent = a.state;
    li.append(s);
    return li;
  });
}

async function tareas() {
  const list = (await mica.call("tasks.list")).filter((t) => t.status !== "done");
  lista($("tareas"), list, (t) => {
    const li = document.createElement("li");
    li.textContent = `#${t.id} ${t.title}`;
    return li;
  });
}

async function inicio() {
  const p = await mica.call("project.current");
  $("proyecto").textContent = p ? p.name : "Sin proyecto";
  await Promise.all([agentes(), tareas()]);
  const { value } = await mica.call("storage.get", { key: "nota" });
  $("nota").value = value ?? "";
  let t;
  $("nota").addEventListener("input", () => {
    clearTimeout(t);
    t = setTimeout(() => mica.call("storage.set", { key: "nota", value: $("nota").value }), 400);
  });
  mica.on("agents.changed", agentes);
  mica.on("tasks.changed", tareas);
}

inicio().catch((e) => {
  $("proyecto").textContent = `Error: ${e.code ?? ""} ${e.message}`;
});
