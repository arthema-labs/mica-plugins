// Plugin oficial de voz de Deepgram (#251, docs/design/voz.md §17.3.3). Corre aislado en Deno y
// sin red: la frase va a Deepgram por la puerta de Mica (ctx.api.fetch), que pone la clave del
// humano. El plugin no la ve, y solo funciona si el humano le dio acceso a su clave de Deepgram en
// ese proyecto (ajuste «Voz»). Si la puerta lo rechaza (sin acceso, sin clave, límite del mes),
// speak falla con el motivo y Mica lee esa respuesta con la voz del sistema.
//
// API de Deepgram: POST /v1/speak?model=aura-2-<voz>-<es|en>&encoding=mp3&bit_rate=48000, con
// el cuerpo {"text": "..."} (hasta 2000 caracteres) y audio/mpeg (22 050 Hz) de respuesta.

// Lista fija (no se pide a Deepgram): nombre corto, idioma (BCP 47), género y si también lee en
// inglés. Mica la sanea igual (60 caracteres, BCP 47, solo los idiomas del manifiesto, 50 como mucho).
const ES = [
  ["agustina", "es-ES", "female"], ["alvaro", "es-ES", "male"], ["carina", "es-ES", "female", true],
  ["diana", "es-ES", "female", true], ["nestor", "es-ES", "male"], ["silvia", "es-ES", "female"],
  ["estrella", "es-MX", "female"], ["javier", "es-MX", "male", true], ["luciano", "es-MX", "male"],
  ["olivia", "es-MX", "female"], ["sirio", "es-MX", "male"], ["valerio", "es-MX", "male"],
  ["celeste", "es-CO", "female"], ["gloria", "es-CO", "female"], ["antonia", "es-AR", "female"],
  ["aquila", "es-419", "male", true], ["selena", "es-419", "female", true],
];
const EN = [
  ["thalia", "en-US", "female"], ["andromeda", "en-US", "female"], ["helena", "en-US", "female"],
  ["apollo", "en-US", "male"], ["arcas", "en-US", "male"], ["aries", "en-US", "male"],
  ["asteria", "en-US", "female"], ["athena", "en-US", "female"], ["atlas", "en-US", "male"],
  ["aurora", "en-US", "female"], ["hera", "en-US", "female"], ["hermes", "en-US", "male"],
  ["iris", "en-US", "female"], ["juno", "en-US", "female"], ["luna", "en-US", "female"],
  ["minerva", "en-US", "female"], ["odysseus", "en-US", "male"], ["orion", "en-US", "male"],
  ["orpheus", "en-US", "male"], ["zeus", "en-US", "male"],
  ["draco", "en-GB", "male"], ["pandora", "en-GB", "female"], ["hyperion", "en-AU", "male"], ["theia", "en-AU", "female"],
];
const ACENTO = { "es-ES": "España", "es-MX": "México", "es-CO": "Colombia", "es-AR": "Argentina", "es-419": "Latinoamérica", "en-US": "US", "en-GB": "UK", "en-AU": "Australia" };
const VOCES = [
  ...ES.map(([id, language, gender, bilingue = false]) => [id, language, gender, bilingue, "es"]),
  ...EN.map(([id, language, gender]) => [id, language, gender, false, "en"]),
].map(([id, language, gender, bilingue, sufijo]) => ({
  id,
  language,
  gender,
  model: `aura-2-${id}-${sufijo}`,
  name: `${id[0].toUpperCase()}${id.slice(1)} (${ACENTO[language]}${bilingue ? ", también en inglés" : ""})`,
}));
// La voz de cada idioma si el humano no eligió una (o eligió una que ya no está).
const POR_DEFECTO = { "es-ES": "carina", "es-MX": "estrella", "es-CO": "celeste", "es-AR": "antonia", "es-419": "selena", "en-US": "thalia", "en-GB": "pandora", "en-AU": "theia" };
const MAX_TEXTO = 2000;

function elegir(voice, language) {
  const v = VOCES.find((x) => x.id === voice);
  if (v) return v;
  const id = POR_DEFECTO[language] ?? (String(language).startsWith("en") ? "thalia" : "carina");
  return VOCES.find((x) => x.id === id);
}

function base64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

// El motivo de un error de Deepgram, corto (Mica lo enmascara igual antes de enseñarlo).
async function motivo(r) {
  let t = "";
  try {
    const j = await r.json();
    t = j.err_msg || j.reason || j.message || "";
  } catch {
    // sin cuerpo JSON
  }
  t = String(t).replace(/[\u0000-\u001f]/g, " ").slice(0, 160);
  return `Deepgram respondió ${r.status}${t ? `: ${t}` : ""}`;
}

export default function activate(mica) {
  mica.voice.provide({
    voices: () => VOCES.map(({ id, name, language, gender }) => ({ id, name, language, gender })),
    async speak({ text, language, voice }, ctx) {
      // Mica manda una frase cada vez (mucho menos de 2000 caracteres); por si acaso, no se corta.
      if (text.length > MAX_TEXTO) throw new Error(`la frase pasa de ${MAX_TEXTO} caracteres, el máximo de Deepgram`);
      const v = elegir(voice, language);
      // La velocidad (rate) no se pasa: Deepgram aún no la admite en todos los idiomas.
      const path = `/v1/speak?model=${encodeURIComponent(v.model)}&encoding=mp3&bit_rate=48000`;
      const r = await ctx.api.fetch("deepgram", path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) });
      if (!r.ok) throw new Error(await motivo(r));
      const tipo = r.headers.get("content-type") || "";
      if (!tipo.startsWith("audio/mpeg")) throw new Error(`Deepgram no devolvió mp3 (${tipo.slice(0, 40) || "sin tipo"})`);
      const audio = new Uint8Array(await r.arrayBuffer());
      if (!audio.length) throw new Error("Deepgram devolvió un audio vacío");
      return { format: "mp3", sampleRate: 22050, chunk: base64(audio) };
    },
  });
  mica.log("voz-deepgram lista");
}
