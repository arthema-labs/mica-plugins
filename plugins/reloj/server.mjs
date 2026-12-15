// Servidor MCP mínimo por stdio (JSON-RPC, un mensaje por línea), sin dependencias.
import { createInterface } from "node:readline";

const tools = [
  {
    name: "hora",
    description: "Hora actual en una zona horaria IANA (por ejemplo America/Bogota).",
    inputSchema: { type: "object", properties: { zona: { type: "string" } }, required: [] },
  },
];

const send = (msg) => process.stdout.write(JSON.stringify(msg) + "\n");

function call(name, args) {
  if (name !== "hora") throw new Error(`herramienta desconocida: ${name}`);
  const zona = args?.zona || Intl.DateTimeFormat().resolvedOptions().timeZone;
  const hora = new Intl.DateTimeFormat("es", { timeZone: zona, dateStyle: "full", timeStyle: "long" }).format(new Date());
  return { content: [{ type: "text", text: `${hora} (${zona})` }] };
}

createInterface({ input: process.stdin }).on("line", (line) => {
  let req;
  try {
    req = JSON.parse(line);
  } catch {
    return;
  }
  if (req.id === undefined) return; // notificaciones
  try {
    if (req.method === "initialize") {
      send({ jsonrpc: "2.0", id: req.id, result: { protocolVersion: req.params?.protocolVersion ?? "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "reloj", version: "1.0.0" } } });
    } else if (req.method === "tools/list") {
      send({ jsonrpc: "2.0", id: req.id, result: { tools } });
    } else if (req.method === "tools/call") {
      send({ jsonrpc: "2.0", id: req.id, result: call(req.params.name, req.params.arguments) });
    } else {
      send({ jsonrpc: "2.0", id: req.id, error: { code: -32601, message: `método desconocido: ${req.method}` } });
    }
  } catch (e) {
    send({ jsonrpc: "2.0", id: req.id, result: { content: [{ type: "text", text: String(e.message ?? e) }], isError: true } });
  }
});
