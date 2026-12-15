// Worker de ejemplo de Mica: corre en Node, en un proceso aparte. Recibe `mica` en activate.
export default async function activate(mica) {
  const contar = async () => {
    const { value } = await mica.call("storage.get", { key: "cambios" });
    return typeof value === "number" ? value : 0;
  };

  mica.on("agents.changed", async ({ agent }) => {
    const n = (await contar()) + 1;
    await mica.call("storage.set", { key: "cambios", value: n });
    if (agent?.state === "blocked") {
      await mica.call("notifications.show", { title: `${agent.agent_id} te necesita`, body: "Míralo en Mica." });
    }
  });

  mica.commands.register("resumen", async () => {
    const agentes = await mica.call("agents.list");
    const estados = agentes.map((a) => `${a.id} (${a.state})`).join(", ") || "ninguno";
    return `Agentes vivos: ${estados}. Cambios de estado vistos: ${await contar()}.`;
  });

  mica.log("vigía listo");
}
