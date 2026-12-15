// Hooks de ejemplo de Mica. Decide en menos de 2 s y sin llamar a nada antes de decidir:
// una llamada que falle o tarde dejaría pasar la acción (o, con onError: deny, la negaría).
export default function activate(mica) {
  mica.hooks.on("agent.tool.before", ({ tool, input }) => {
    if (tool === "Bash" && /\brm\s+-[a-z]*r[a-z]*f|\brm\s+-[a-z]*f[a-z]*r/i.test(input?.command ?? "")) {
      return { deny: "nada de borrados recursivos forzados: bórralo con cuidado o pídeselo al humano" };
    }
    if (["Write", "Edit", "MultiEdit"].includes(tool) && /(^|\/)\.env(\.|$)/.test(input?.file_path ?? "")) {
      return { deny: "los .env son del humano: dile qué variable hace falta" };
    }
  });

  mica.hooks.on("message.before", ({ body }) => {
    if (/\b(producci[oó]n|prod|deploy|despliega|desplegar)\b/i.test(body ?? "")) {
      return { review: "habla de producción o de desplegar" };
    }
  });
}
