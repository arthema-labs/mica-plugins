# Catálogo de plugins de Mica

Los plugins que Mica lista en ⌘K → «Plugins…» → Catálogo, en `mica plugin catalogo` y en la web (`/plugins`). Mica lee `index.json` de este repo, instala cada plugin **fijado a su commit** y comprueba que sus archivos tienen **la huella** publicada; si no coinciden, no lo instala.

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

1. Su código en un repo público (este, en `plugins/<id>`, o el del autor).
2. `mica plugin huella <carpeta del plugin>` en el commit que quieres publicar.
3. Su entrada en `index.json` con ese commit y esa huella. Lo que pida su `mica-plugin.json` en `capabilities` tiene que estar en las de la entrada.
4. PR a este repo. `oficial`: los mantiene Mica; `verificado`: revisado por Mica en ese commit; `comunidad`: sin revisar.
