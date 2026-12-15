# dsh-translate-ui — «Traductor de plugins»

¿Instalaste un plugin que solo habla chino (o inglés, o japonés) y quieres usarlo en español?
Este plugin monta un **overlay de traducción** sobre la interfaz de DSH: detecta textos en
CJK (chino/japonés/coreano) y los sustituye por su traducción al español **sin tocar el código
del plugin traducido**. Los plugins que ya traen su propio sistema de idiomas siguen igual;
esto cubre a los que aún no tienen español (o inglés).

## Cómo funciona

- Un `MutationObserver` vigila el DOM: cuando aparece o cambia un texto con caracteres CJK
  (o inglés, si lo activas), lo envía a traducción y lo reemplaza en su sitio.
- Motores gratuitos, sin clave, con cadena de respaldo y caché persistente
  (Microsoft Edge → Google Translate → MyMemory), los mismos de
  [dsh-market-es](https://github.com/ATH-IKI/dsh-market-es).
- Es **idempotente**: el texto español ya no coincide con el patrón de origen, así que nunca
  se retraduce. Si la interfaz se re-renderiza, el original se reaplica desde caché sin
  volver a la red.
- **Caché durable en el servidor local** (`~/.dsh/dsh-translate-ui/cache.json`, v0.2.0): la GUI
  cambia de puerto en cada sesión y `localStorage` muere con el origen — ahora las traducciones
  sobreviven reinicios y se comparten entre sesiones (localStorage queda como espejo de
  emergencia). Estado del toggle en `state.json`.
- Convive con [dsh-market-es](https://github.com/ATH-IKI/dsh-market-es): respeta
  `[data-dshme-es]` y nunca repasa lo que ese plugin ya tradujo.
- Respeta `script`, `style`, `textarea`, `pre`, `code` y `svg` — nunca toca
  editores de código, terminales ni campos de entrada (solo sus `placeholder`/`title`/`aria-label`).
  Los menús desplegables nativos (`<select>`) **sí** se traducen: solo cambian las
  etiquetas visibles de las opciones; el `value` interno del control no se toca.

## Pastillas por plugin (v0.3.0) 🍭

En la barra lateral de **Configuración**, cada sección de plugin **descargado** (Claude
Style, Stickers, y los que vengan) carga una mini-pastilla **ES** junto a su nombre —
las secciones nativas de la app no la llevan. Es un interruptor de dos estados:
**ON** (azul, por defecto: se traduce todo el plugin, inglés incluido) ⇄ **OFF**
(gris: intocable; restaura los textos originales al momento). El switch maestro
(botón flotante) también restaura los originales al apagarse.
La política se sincroniza con el server
(`state.json`) y sobrevive a reinicios; se aplica solo al panel de contenido de esa
sección (la barra lateral queda fuera), nunca a otros plugins. Nuevas secciones de futuros plugins
reciben su pastilla automáticamente. Desde consola: `dshTranslate.plugin('memes', 'on')`.

## Control

**Pastilla flotante «ES»** (abajo a la derecha, v0.2.0): un clic enciende/apaga; su
tooltip muestra el tamaño de la caché. Y para power-users, la consola del navegador (F12):

```js
dshTranslate.status()               // estado actual y entradas en caché
dshTranslate.off()                  // desactivar (restaura los originales al instante)
dshTranslate.on()                   // reactivar
dshTranslate.engine('gtx')          // forzar motor: auto | ms | gtx | mymemory
dshTranslate.includeEnglish(true)   // beta: traducir también texto latino
dshTranslate.clear()                // vaciar la caché
```

Por defecto: **activado**, motor `auto`, solo CJK→español.

## Historial del fix «OFF no restauraba» (v0.3.7 → v0.4.0) 🩺

La queja: apagar la pastilla dejaba el español pegado. Eran **tres** bugs apilados:

1. **v0.3.7 — carrera del drain**: traducciones en vuelo (esperando al motor) aterrizaban
   *después* del revert. Fix: contador de generación (`drainGen`) + `cancelQueues()`.
2. **v0.3.9 — el asesino de memos**: el MutationObserver trataba nuestras propias
   escrituras como re-renders de React y borraba el `nodeMemo` recién creado.
   Fix: reconocer la escritura propia (`cur === memo.out`).
3. **v0.4.0 — la capa profunda**: el memo guardaba `src` = **código de idioma** en vez del
   texto original; `revertAll` «restauraba» literalmente `en`/`zh` en el DOM.
   Memo ahora `{ src: texto, lang, out }`.

Cada capa tiene regresión automatizada en `test/lab/` (Chromium real, sin red):
v0.3.8 reproduce la queja, v0.3.9 muestra la basura `zh`, v0.4.0 → 3/3 y 4/4 PASS.

## Instalación

```
dsh plugin --profile web add github:ATH-IKI/dsh-translate-ui
```

(o desde el mercado de la app cuando esté publicado)

## Límites honestos

- Traduce **lo que se muestra**, no el contenido que tú escribes.
- Traducciones máquina: pueden ser imprecisas en jerga muy técnica.
- Los textos que se pintan dentro de `<canvas>` o imágenes no son nodos de texto: invisibles.

## Privacidad

Las únicas salidas a internet son las consultas de traducción a los motores públicos.
No se envía nada más; la caché vive en `localStorage`.

[![](https://img.shields.io/badge/powered_by-dsh-4D6BFE?style=flat-square&logo=deepseek&logoColor=white)](https://github.com/deepseek-ai/deepseek-harness)
