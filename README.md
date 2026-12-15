# dsh-translate-ui â€” Â«Traductor de pluginsÂ»

Â¿Instalaste un plugin que solo habla chino (o inglÃ©s, o japonÃ©s) y quieres usarlo en espaÃ±ol?
Este plugin monta un **overlay de traducciÃ³n** sobre la interfaz de DSH: detecta textos en
CJK (chino/japonÃ©s/coreano) y los sustituye por su traducciÃ³n al espaÃ±ol **sin tocar el cÃ³digo
del plugin traducido**. Los plugins que ya traen su propio sistema de idiomas siguen igual;
esto cubre a los que aÃºn no tienen espaÃ±ol (o inglÃ©s).

## CÃ³mo funciona

- Un `MutationObserver` vigila el DOM: cuando aparece o cambia un texto con caracteres CJK
  (o inglÃ©s, si lo activas), lo envÃ­a a traducciÃ³n y lo reemplaza en su sitio.
- Motores gratuitos, sin clave, con cadena de respaldo y cachÃ© persistente
  (Microsoft Edge â†’ Google Translate â†’ MyMemory), los mismos de
  [dsh-market-es](https://github.com/ATH-IKI/dsh-market-es).
- Es **idempotente**: el texto espaÃ±ol ya no coincide con el patrÃ³n de origen, asÃ­ que nunca
  se retraduce. Si la interfaz se re-renderiza, el original se reaplica desde cachÃ© sin
  volver a la red.
- **CachÃ© durable en el servidor local** (`~/.dsh/dsh-translate-ui/cache.json`, v0.2.0): la GUI
  cambia de puerto en cada sesiÃ³n y `localStorage` muere con el origen â€” ahora las traducciones
  sobreviven reinicios y se comparten entre sesiones (localStorage queda como espejo de
  emergencia). Estado del toggle en `state.json`.
- Convive con [dsh-market-es](https://github.com/ATH-IKI/dsh-market-es): respeta
  `[data-dshme-es]` y nunca repasa lo que ese plugin ya tradujo.
- Respeta `script`, `style`, `textarea`, `pre`, `code` y `svg` â€” nunca toca
  editores de cÃ³digo, terminales ni campos de entrada (solo sus `placeholder`/`title`/`aria-label`).
  Los menÃºs desplegables nativos (`<select>`) **sÃ­** se traducen: solo cambian las
  etiquetas visibles de las opciones; el `value` interno del control no se toca.

## Pastillas por plugin (v0.3.0) ðŸ­

En la barra lateral de **ConfiguraciÃ³n**, cada secciÃ³n de plugin **descargado** (Claude
Style, Stickers, y los que vengan) carga una mini-pastilla **ES** junto a su nombre â€”
las secciones nativas de la app no la llevan. Es un interruptor de dos estados:
**ON** (azul, por defecto: se traduce todo el plugin, inglÃ©s incluido) â‡„ **OFF**
(gris: intocable; restaura los textos originales al momento). El switch maestro
(botÃ³n flotante) tambiÃ©n restaura los originales al apagarse.
La polÃ­tica se sincroniza con el server
(`state.json`) y sobrevive a reinicios; se aplica solo al panel de contenido de esa
secciÃ³n (la barra lateral queda fuera), nunca a otros plugins. Nuevas secciones de futuros plugins
reciben su pastilla automÃ¡ticamente. Desde consola: `dshTranslate.plugin('memes', 'on')`.

## Control

**Pastilla flotante Â«ESÂ»** (abajo a la derecha, v0.2.0): un clic enciende/apaga; su
tooltip muestra el tamaÃ±o de la cachÃ©. Y para power-users, la consola del navegador (F12):

```js
dshTranslate.status()               // estado actual y entradas en cachÃ©
dshTranslate.off()                  // desactivar (restaura los originales al instante)
dshTranslate.on()                   // reactivar
dshTranslate.engine('gtx')          // forzar motor: auto | ms | gtx | mymemory
dshTranslate.includeEnglish(true)   // beta: traducir tambiÃ©n texto latino
dshTranslate.clear()                // vaciar la cachÃ©
```

Por defecto: **activado**, motor `auto`, solo CJKâ†’espaÃ±ol.

## Historial del fix Â«OFF no restaurabaÂ» (v0.3.7 â†’ v0.4.0) ðŸ©º

La queja: apagar la pastilla dejaba el espaÃ±ol pegado. Eran **tres** bugs apilados:

1. **v0.3.7 â€” carrera del drain**: traducciones en vuelo (esperando al motor) aterrizaban
   *despuÃ©s* del revert. Fix: contador de generaciÃ³n (`drainGen`) + `cancelQueues()`.
2. **v0.3.9 â€” el asesino de memos**: el MutationObserver trataba nuestras propias
   escrituras como re-renders de React y borraba el `nodeMemo` reciÃ©n creado.
   Fix: reconocer la escritura propia (`cur === memo.out`).
3. **v0.4.0 â€” la capa profunda**: el memo guardaba `src` = **cÃ³digo de idioma** en vez del
   texto original; `revertAll` Â«restaurabaÂ» literalmente `en`/`zh` en el DOM.
   Memo ahora `{ src: texto, lang, out }`.

Cada capa tiene regresiÃ³n automatizada en `test/lab/` (Chromium real, sin red):
v0.3.8 reproduce la queja, v0.3.9 muestra la basura `zh`, v0.4.0 â†’ 3/3 y 4/4 PASS.

## InstalaciÃ³n

```
dsh plugin --profile web add github:ATH-IKI/dsh-translate-ui
```

(o desde el mercado de la app cuando estÃ© publicado)

## LÃ­mites honestos

- Traduce **lo que se muestra**, no el contenido que tÃº escribes.
- Traducciones mÃ¡quina: pueden ser imprecisas en jerga muy tÃ©cnica.
- Los textos que se pintan dentro de `<canvas>` o imÃ¡genes no son nodos de texto: invisibles.

## Privacidad

Las Ãºnicas salidas a internet son las consultas de traducciÃ³n a los motores pÃºblicos.
No se envÃ­a nada mÃ¡s; la cachÃ© vive en `localStorage`.

[![](https://img.shields.io/badge/powered_by-dsh-4D6BFE?style=flat-square&logo=deepseek&logoColor=white)](https://github.com/deepseek-ai/deepseek-harness)

## La saga de los cuatro villanos (v0.4.1 → v0.4.4) 🦹

Cuatro causas reales, cada una con su reproduccion en laboratorio antes del fix (suite final 14/14):

1. **v0.4.1 - la pastilla vagabunda**: el FAB ES se creaba al arranque y vivia para siempre. Ahora `syncFab` la crea solo con el nav de Configuracion presente y la destruye al cerrarse.
2. **v0.4.2 - el zombie post-re-render**: el plugin re-renderiza su panel y se lleva el marcador `data-dshtr-plugin` puesto; el barrido juzgaba el ingles recien restaurado como 'full' y lo re-traducia (caja negra: `hosts=0` en cada T3s). Escudos: plantPills abre el barrido, marcadores pegajosos, guard de politica al aterrizar.
3. **v0.4.3 - la huelga de hambre**: con mutaciones cada <300ms (chat en streaming, spinner de sesiones) el debounce del barrido se re-programaba eternamente y nada se traducia: 'el boton falla'. Antidepresion: ningun barrido espera mas de 2s.
4. **v0.4.4 - el veneno de done**: el walker marcaba 'procesado' TODO texto visitado, incluso ingles con politica inconclusa (host aun sin marcar): nodos quemados de por vida y boton ON que 'no hace nada'. Ahora solo queda procesado lo juzcido con politica concluyente; latido de 5s de consistencia.

Nota forense: la extrana falla de lab3 bajo v0.4.1 (panel que nunca se traducia) era el mismo veneno de done: ingles sin host + walker quema. Explicado y cubierto por lab5.
