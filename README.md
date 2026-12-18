# Catálogo de plugins de Mica

Los plugins que Mica lista en ⌘K → «Plugins…» → Catálogo, en `mica plugin catalogo` y en la web (`/plugins`). Mica lee `index.json` de este repo, instala cada plugin **fijado a su commit** y comprueba que sus archivos tienen **la huella** publicada; si no coinciden, no lo instala.

**¿Quieres crear un plugin?** Empieza por la [guía para crear plugins](https://mica.djvxai.space/plugins/guia/) ([English](https://mica.djvxai.space/plugins/guide/)): tipos de plugin, modelo de seguridad, permisos y un tutorial de principio a fin. La API del worker está en la [referencia](https://mica.djvxai.space/plugins/referencia/) ([English](https://mica.djvxai.space/plugins/reference/)).

## `index.json` (`catalogVersion: 1`)

```jsonc
{
  "catalogVersion": 1,
  "name": "Catálogo de Mica",
  "plugins": [{
    "id": "arena",                     // kebab-case, el mismo que su mica-plugin.json
    "name": "Arena",
    "description": "Un tema claro",
    "type": "tema",                    // contexto, guardian, herramientas, vista, ritual,
                                       // entrada-salida, especialista o tema
    "repo": "https://github.com/…",    // solo https
    "path": "plugins/arena",           // carpeta del plugin en ese repo (opcional)
    "commit": "<40 hex>",              // el commit que se instala
    "contentHash": "<64 hex>",         // mica plugin huella <carpeta>
    "capabilities": ["storage:own"],   // lo que pide: tiene que cubrir las de su manifiesto
    "level": "oficial",                // oficial, verificado o comunidad
    "version": "1.0.0",
    "execution": "data",
    "screenshots": []                  // https o rutas de este repo, hasta 8
  }]
}
```

Una entrada que no cumple el formato se salta (Mica deja el motivo en su registro); un `catalogVersion` distinto de 1 no se lee.

## Añadir un plugin

Con una PR que añade su entrada a `index.json`. El código puede quedarse en tu repo (público, por `https`).

1. Genera la entrada en el commit que quieres publicar, con el `micad` que trae Mica (en macOS, `/Applications/Mica.app/Contents/MacOS/micad`):

   ```sh
   micad catalogo entrada https://github.com/<tú>/<repo> <tag|rama|commit> --tipo <tipo> [--path <carpeta>]
   ```

   Resuelve la ref a su commit completo, calcula la huella y las capacidades que se deducen del manifiesto, y escribe la entrada con nivel `comunidad`. Puedes cambiar a mano `description` y `screenshots` (hasta 8, https o rutas de este repo).

2. Pégala en `plugins` (orden alfabético por `id`) y abre la PR con la plantilla.
3. La CI (`.github/workflows/comprobar.yml`) corre `micad catalogo comprobar` con las mismas comprobaciones que Mica al instalar: formato, commit, huella, manifiesto, capacidades y nivel. El informe sale en el resumen del job.
4. Seguridad revisa la PR y deja su veredicto en ella; un mantenedor la fusiona. Al fusionarla sale en el catálogo de la app en unos 10 minutos y en la web en el siguiente despliegue.

Para actualizar un plugin, otra PR con el commit nuevo y su huella. Uno `verificado` vuelve a pasar por Seguridad: la verificación es de un commit, no del autor.

### Niveles

- `comunidad`: sin revisar. Solo lo que corre aislado: temas, paneles y workers en Deno (manifiesto v2). Ni workers en Node ni servidores MCP.
- `verificado`: Seguridad de Mica revisó ese commit. Cada commit nuevo vuelve a revisarse.
- `oficial`: los mantiene Mica, en `plugins/` de este repo.
