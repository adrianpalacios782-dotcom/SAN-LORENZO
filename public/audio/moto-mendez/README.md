# Narraciones · Guía Virtual

Coloca aquí los audios `.mp3` de cada ambiente. Si un archivo falta, la guía usa
síntesis de voz (Web Speech API) en español con los mismos subtítulos.

`exterior-fachada.mp3`, `zaguan-recepcion.mp3`, `galeria-reliquias.mp3`,
`dormitorio-historico.mp3`, `balcon-mirador.mp3`, `patio-mural.mp3`, `jardin-pozo.mp3`

Los subtítulos se reparten proporcionalmente a la duración del audio según el
texto de `guide.cues` en `src/data/motoMendezSpaces.ts`; si quieres sincronía
exacta, define `start` (segundos) en cada cue.
