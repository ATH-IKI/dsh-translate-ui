# Regression Lab (Chromium real, sin red)

Prueba E2E del revert del traductor sin tocar la app de nadie. Caza condiciones de
carrera y bugs de memo que la inspeccion de codigo no ve.

1. Copia el binario a probar al lab con numero de version:
   `Copy-Item client.js test\lab\client10.js`
2. Abre `test/lab/lab.html?v=10` en Chrome (o `agent-browser open file:///...`).
   El `?v=` elige el binario `clientN.js`.
3. Inyecta la prueba y lee el resultado:
   `agent-browser eval "(function(){var s=document.createElement('script');s.src='lab.test.js';document.body.appendChild(s);return 'go';})()"`
   ... esperar ~12 s ... `agent-browser eval "window.__T"`

El stub de fetch imita el JSON de gtx con un diccionario fijo; todo lo demas
(MutationObserver, memos, drain, revertAll, politicas) es el client.js real.

Linea base historica:

| version | OFF-restaura | nota |
| ------- | ------------ | ---- |
| v0.3.8  | FAIL (persiste el ES) | el observer borraba el nodeMemo en nuestras propias escrituras |
| v0.3.9  | FAIL (escribe `zh`)   | memo guardaba src=codigo de idioma, no el texto original |
| v0.4.0  | ALL PASS              | memo={src:texto, lang, out}; guard de escritura propia |

## Escenario 2 (lab2.test.js): replica de la queja original

Panel marcado data-dshtr-plugin=claude-style con texto ingles y CJK, clic gris via
plugin(name,'off') y carrera on->off a 60 ms. v0.3.8: FAIL restaura (basura).
v0.4.0: 3/3 PASS con originales exactos.


## Escenario 3 (lab3.test.js): OFF + re-render React del panel

Modal con nav data-dsh-claude-part + pestana aria-current; tras el OFF se
reemplaza el panel entero (marcador incluido). v0.4.1: el walker juzga el
ingles recien restaurado sin escudo y lo re-traduce (zombie). v0.4.2: 3/3
PASS - plantPills abre el barrido, marcadores pegajosos, guard en el aterrizaje.


## Escenario 4 (lab4.test.js): tormenta de mutaciones (streaming)

Nodos nuevos cada 100ms con una frase marcada esperando traduccion. El
debounce puro del barrido se re-programaba eternamente: v0.4.2 FAIL en
tormenta / PASS al cesar. v0.4.3 (antidepresion, max 2s sin barrido): 2/2 PASS.


## Escenario 5 (lab5.test.js): veneno de done (marcado tardio)

Ingles visitado por el walker antes de existir el host marcado: el walker lo
marcaba procesado para siempre y el ON nunca lo traducia (boton no hace nada).
v0.4.3 FAIL / v0.4.4 PASS: el walker ya no quema; done solo con politica concluyente,
marcado solo si cambia (+barrido), y latido de 5s como red de consistencia.


## Escenario 6 (lab6.test.js): FAB huerfana con la maestra apagada

off() congela observer y barridos; si se cierra Config despues, nada llama a
syncFab y la pastilla ES queda en la esquina para siempre (el estado on:false de
ellas). v0.4.4 FAIL paso 3 / v0.4.5 4/4: on/off llaman syncFab y el latido de 5s
sincroniza la pastilla sin importar el estado del ON.


## Escenario 7 (lab7.test.js): ensayo general del ritual de ella

Una pagina, siete actos en orden real de uso: abrir Config (traduce+FAB), clic
FAB OFF (restaura), clic FAB ON (retraduce), plugin OFF, re-render React (sin
zombie), plugin ON, y FAB OFF + cerrar Config (la pastilla muere). v0.4.5: 7/7.
Es la apuesta: si esto pasa en una pagina, su prueba real pasa igual.


## Escenario 8 (lab8.test.js): escudo de marcas

Autopsia del cache real de produccion: 'Claude => Claudio', 'DeepSeek =>'Busqueda profunda'. En un panel con politica full, un nodo que es exactamente una marcajno debe traducirse jamas. v0.4.7 BRAND_RE + purga de herencia al arrancar: 2/2.

