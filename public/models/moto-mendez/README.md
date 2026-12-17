# Modelos 3D · Casa del Moto Méndez

Coloca aquí los Gaussian Splats (`.spz` recomendado, o `.ply`) o modelos `.glb`
de cada ambiente. El visor los detecta automáticamente; si un archivo no existe,
usa el modo de respaldo panorámico con la fotografía real.

| Ambiente               | Archivos esperados (en orden de prioridad)                        |
| ---------------------- | ----------------------------------------------------------------- |
| exterior-fachada       | `01-fachada.spz` · `01-fachada.ply` · `01-fachada.glb`            |
| zaguan-recepcion       | `02-zaguan.spz` · `02-zaguan.ply` · `02-zaguan.glb`               |
| galeria-reliquias      | `03-galeria.spz` · `03-galeria.ply` · `03-galeria.glb`            |
| dormitorio-historico   | `04-dormitorio.spz` · `04-dormitorio.ply` · `04-dormitorio.glb`   |
| balcon-mirador         | `05-balcon.spz` · `05-balcon.ply` · `05-balcon.glb`               |
| patio-mural            | `06-patio.spz` · `06-patio.ply` · `06-patio.glb`                  |
| jardin-pozo            | `07-jardin-pozo.spz` · `07-jardin-pozo.ply` · `07-jardin-pozo.glb`|

Recreación 1820 (opcional): mismo nombre con sufijo `-1820` (ej. `03-galeria-1820.spz`).

Si el splat aparece invertido o desplazado, ajusta `modelTransform` del ambiente en
`src/data/motoMendezSpaces.ts`.
