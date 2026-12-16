/**
 * dsh-translate-ui — «Traductor de plugins»
 *
 * Overlay genérico de traducción de interfaz: observa el DOM de la app,
 * detecta texto en CJK (chino/japonés/coreano) — y opcionalmente inglés —
 * y lo sustituye por su traducción al español mediante los mismos motores
 * gratuitos usados por dsh-market-es (Microsoft → Google → MyMemory, con
 * caché). No toca el código de los plugins traducidos: reacciona a los
 * re-renders con un MutationObserver y es idempotente (el texto español ya
 * no coincide con el patrón de origen, así que nunca se retraduce).
 *
 * Control rápido desde la consola del navegador:
 *   dshTranslate.off() / dshTranslate.on() / dshTranslate.engine('gtx')
 *   dshTranslate.includeEnglish(true) / dshTranslate.clear()
 */
window.__ModuleLoader__.load({
  id: 'dsh-translate-ui',
  factory(require) {
    'use strict';

    const NS = 'dsh-translate-ui';
    // Version impresa en cada evento de la caja negra y en status(): imposible
    // confundir ya que binario corre la app (leiamos v0.4.0 sin saberlo).
    const VERSION = '0.5.0';
    const LS_ON = NS + '.on';
    const LS_ENG = NS + '.engine';
    const LS_EN = NS + '.english';
    const LS_CACHE = NS + '.cache';

    const readLS = (key, fallback) => {
      try {
        const raw = localStorage.getItem(key);
        return raw === null ? fallback : JSON.parse(raw);
      } catch {
        return fallback;
      }
    };
    const writeLS = (key, value) => {
      try {
        localStorage.setItem(key, JSON.stringify(value));
      } catch {
        /* cuota llena: seguir sin persistir */
      }
    };

    // El servidor local (index.js) es la memoria durable: la GUI cambia de
    // puerto cada sesion y localStorage muere con el origen. localStorage se
    // conserva como espejo de emergencia si el server no contesta.
    const api = (p) => new URL(String(p).replace(/^\/+/, ''), document.baseURI).pathname;
    const BRIDGE = api('dsh-translate-ui/bridge');
    const pushSettings = () => {
      try {
        fetch(BRIDGE, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ settings: { on: settings.on, engine: settings.engine, english: settings.english } }),
        }).catch(() => {});
      } catch {
        /* server caido: LS manda */
      }
    };

    const settings = {
      on: readLS(LS_ON, true),
      engine: readLS(LS_ENG, 'auto'), // auto | ms | gtx | mymemory
      english: readLS(LS_EN, false), // traducir también texto latino (beta)
    };

    /* ------------------------------------------------------------------ *
     * v0.3 — política por plugin (verdad en el server, mapa en memoria)
     *   'on'  → traducir TODO ese plugin, inglés incluido
     *   'off' → intocable; 'ausente' → conducta global
     * El DOM del panel se marca con data-dshtr-plugin="<clave>" y policyFor()
     * consulta el ancestro marcado al decidir cada texto.
     * ------------------------------------------------------------------ */

    const plugins = new Map();
    const pushPlugins = () => {
      try {
        // Purge sin fantasmas: ni 'anon' ni claves nativas viajan al server,
        // y el sync completo las borra de state.json.
        const clean = {};
        for (const [k, v] of plugins) if (k && k !== 'anon' && !CORE_SECTION_KEYS.has(k)) clean[k] = v;
        fetch(BRIDGE, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ plugins: clean }),
        }).catch(() => {});
      } catch {
        /* server caido: la sesión sigue con lo que hay */
      }
    };
    const policyFor = (el) => {
      const host = el && el.closest ? el.closest('[data-dshtr-plugin]') : null;
      if (!host) return null;
      const pol = plugins.get(host.getAttribute('data-dshtr-plugin'));
      // Dos estados: 'off' = intocable; lo demas (incluida la ausencia)
      // = traducir todo el plugin, ingles incluido.
      return pol === 'off' ? 'never' : 'full';
    };

    /* ------------------------------------------------------------------ *
     * Detección de idioma de origen
     * ------------------------------------------------------------------ */

    const CJK_RE = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af]/;
    const KANA_RE = /[\u3040-\u30ff]/;
    const HANGUL_RE = /[\uac00-\ud7af]/;
    const LATIN_RE = /[A-Za-z\u00c0-\u024f]/;

    const detect = (text) => {
      if (CJK_RE.test(text)) return KANA_RE.test(text) ? 'ja' : HANGUL_RE.test(text) ? 'ko' : 'zh';
      // Modo beta: texto latino. Excluyamos lo claramente español (¿ ¡ ñ) para
      // no retraducuir nuestra propia salida ni textos ya en español.
      if (settings.english && LATIN_RE.test(text) && !/[¿¡ñÑ]/.test(text)) return 'en';
      return null;
    };

    // Las marcas son sagradas (autopsia del cache real: 'Claude => Claudio',
    // 'DeepSeek => Busqueda profunda', 'Sodium => sodio'). Un nodo que es
    // exactamente una marca jamas se traduce ni se envia al motor.
    const BRAND_RE = /^(DeepSeek|Claude|Claude Code|Anthropic|OpenAI|ChatGPT|GPT[-\w]*|Gemini|GitHub|GitLab|Roblox|Sodium|Discord|YouTube|Twitch|Twitter|React|TypeScript|JavaScript|Node\.js|Python|Harness|DeepSeek Harness)$/i;

    // Detección con política del plugin dueño del nodo (v0.3).
    const detectFor = (text, el) => {
      if (BRAND_RE.test((text || '').trim())) return null;
      const pol = policyFor(el);
      if (pol === 'never') return null;
      const src = detect(text);
      if (src) return src;
      if (pol === 'full' && LATIN_RE.test(text) && /[A-Za-z]{3}/.test(text) && !/[¿¡ñÑ]/.test(text)) return 'en';
      return null;
    };

    // Nota: los <select> SÍ se traducen (solo sus etiquetas <option>; el valor
    // interno del control es el atributo `value`, que nunca tocamos).
    const SKIP_SELECTOR =
      'script,style,textarea,pre,code,noscript,iframe,svg,[data-dsh-no-translate],[data-dshme-es]';
    const MAX_LEN = 500;

    /* ------------------------------------------------------------------ *
     * Caché de traducciones (localStorage, llave "src|texto")
     * ------------------------------------------------------------------ */

    let cache = (() => {
      try {
        return new Map(Object.entries(readLS(LS_CACHE, {}) || {}));
      } catch {
        return new Map();
      }
    })();
    const dirty = new Map(); // claves nuevas desde el ultimo flush → puente al server
    let saveTimer = null;
    const scheduleSave = () => {
      if (saveTimer) return;
      saveTimer = setTimeout(() => {
        saveTimer = null;
        if (cache.size > 30000) {
          // recorte simple por orden de inserción (y el server lo poda igual)
          let i = 0;
          for (const k of cache.keys()) {
            if (i++ >= 10000) break;
            cache.delete(k);
          }
        }
        writeLS(LS_CACHE, Object.fromEntries(cache));
        if (dirty.size) {
          const patch = Object.fromEntries(dirty);
          dirty.clear();
          try {
            fetch(BRIDGE, {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ cachePatch: patch }),
            }).catch(() => {});
          } catch {
            /* server caido: el espejo LS ya lo guarda */
          }
        }
      }, 3000);
    };

    /* ------------------------------------------------------------------ *
     * Motores (gratuitos, sin clave; los mismos que dsh-market-es,
     * con origen auto-detectado en lugar de inglés fijo)
     * ------------------------------------------------------------------ */

    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const chunks = (text, size) => {
      const out = [];
      for (let i = 0; i < text.length; i += size) out.push(text.slice(i, i + size));
      return out.length ? out : [''];
    };

    const msToken = { value: null, exp: 0 };
    async function getMsToken() {
      if (msToken.value && Date.now() < msToken.exp) return msToken.value;
      const res = await fetch('https://edge.microsoft.com/translate/auth');
      if (!res.ok) throw new Error('ms auth ' + res.status);
      msToken.value = (await res.text()).trim();
      msToken.exp = Date.now() + 8 * 60 * 1000;
      return msToken.value;
    }

    async function trMs(texts, src) {
      const token = await getMsToken();
      const from = src === 'en' ? '' : '&from=' + encodeURIComponent(src);
      const res = await fetch(
        'https://api.cognitive.microsofttranslator.com/translate?api-version=3.0' + from + '&to=es&textType=plain',
        {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
          body: JSON.stringify(texts.map((Text) => ({ Text }))),
        },
      );
      if (!res.ok) throw new Error('ms ' + res.status);
      const data = await res.json();
      return data.map((row) => (row.translations && row.translations[0] && row.translations[0].text) || '');
    }

    async function trGtx(text, src) {
      const url =
        'https://translate.googleapis.com/translate_a/single?client=gtx&sl=' +
        encodeURIComponent(src) +
        '&tl=es&dt=t&q=' +
        encodeURIComponent(text);
      const res = await fetch(url);
      if (!res.ok) throw new Error('gtx ' + res.status);
      const data = await res.json();
      return ((data && data[0]) || []).map((seg) => (seg && seg[0]) || '').join('');
    }

    async function trMyMemory(text, src) {
      const res = await fetch(
        'https://api.mymemory.translated.net/get?q=' + encodeURIComponent(text) + '&langpair=' + src + '|es',
      );
      if (!res.ok) throw new Error('mm ' + res.status);
      const data = await res.json();
      if (!data || data.responseStatus !== 200) throw new Error('mm ' + (data && data.responseStatus));
      return data.responseData.translatedText;
    }

    async function runEngine(eng, text, src) {
      const out = [];
      if (eng === 'ms') {
        for (const part of chunks(text, 900)) out.push((await trMs([part], src))[0]);
      } else if (eng === 'gtx') {
        for (const part of chunks(text, 4200)) out.push(await trGtx(part, src));
      } else {
        const parts = chunks(text, 450);
        for (let i = 0; i < parts.length; i++) {
          if (i) await sleep(1500);
          out.push(await trMyMemory(parts[i], src));
        }
      }
      return out.join(' ').replace(/\s+/g, ' ').trim();
    }

    const ENGINE_ORDER = { auto: ['ms', 'gtx', 'mymemory'], ms: ['ms'], gtx: ['gtx'], mymemory: ['mymemory'] };
    const cooldown = {};

    // Pulido para etiquetas cortas de interfaz: a veces los motores devuelven
    // la primera letra en minúscula ("configuración" → "Configuración").
    function polishLabel(srcText, out) {
      if (!out) return out;
      const src = srcText.trim();
      if (src.length > 40 || /[.。!！?？]$/.test(src)) return out;
      if (/^[a-zà-öø-ÿ]/.test(out)) return out.charAt(0).toUpperCase() + out.slice(1);
      return out;
    }

    async function translateText(text, src) {
      const key = src + '|' + text;
      const hit = cache.get(key);
      if (hit !== undefined) return hit;
      const order = ENGINE_ORDER[settings.engine] || ENGINE_ORDER.auto;
      let error = null;
      for (const eng of order) {
        if ((cooldown[eng] || 0) > Date.now()) continue;
        try {
          let out = await runEngine(eng, text, src);
          out = polishLabel(text, out);
          cache.set(key, out);
          dirty.set(key, out);
          scheduleSave();
          return out;
        } catch (e) {
          error = e;
          cooldown[eng] = Date.now() + 60 * 1000;
        }
      }
      throw error || new Error('sin motores disponibles');
    }

    /* ------------------------------------------------------------------ *
     * Overlay del DOM
     * ------------------------------------------------------------------ */

    let done = new WeakSet(); // nodos de texto ya procesados (renovable para re-escucha)
    const nodeMemo = new WeakMap(); // nodo -> { src, out }  (para reaplicar tras re-render)
    const attrMemo = new WeakMap(); // elemento -> { attr: { src, out } }
    const pending = new Set(); // nodos de texto esperando traducción
    const attrPending = []; // { el, attr, text, src } esperando traducción
    let sweeping = false;
    let drainGen = 0; // cada cambio de politica invalida colas y aterrizajes en vuelo
    function cancelQueues() {
      drainGen++;
      pending.clear();
      attrPending.length = 0;
    }

    const ATTRS = ['placeholder', 'title', 'aria-label'];

    function shouldSkip(el) {
      return !el || !el.closest || !!el.closest(SKIP_SELECTOR);
    }

    function applyToNode(node) {
      const current = node.nodeValue || '';
      const memo = nodeMemo.get(node);
      if (memo && current === memo.out) return; // texto nuestro: nada que hacer
      if (memo && current === memo.src && cache.has(memo.lang + '|' + current)) {
        node.nodeValue = memo.out; // re-render: reaplicar sin red
        return;
      }
      if (current.length < 1 || current.length > MAX_LEN || shouldSkip(node.parentElement)) {
        done.add(node);
        return;
      }
      const src = detectFor(current, node.parentElement);
      if (!src) {
        // Solo marcamos 'procesado' si la politica fue CONCLUYENTE (hay host).
        // Latin sin host es inconcluso: si el panel se marca despues, el nodo
        // sigue vivo y el proximo barrido lo traduce (veneno de done).
        if (node.parentElement && node.parentElement.closest('[data-dshtr-plugin]')) done.add(node);
        return;
      }
      pending.add(node);
    }

    async function drainAttrs() {
      const gen = drainGen;
      const batch = attrPending.splice(0, 200);
      const runOne = async ({ el, attr, text, src }) => {
        try {
          if (detectFor(text, el) !== src) return; // la politica mudo: ni llamar al motor
          const out = await translateText(text, src);
          if (gen !== drainGen) return; // politica cambio durante el await: no aterrizar
          if (out && out !== text && el.getAttribute(attr) === text) {
            const m = attrMemo.get(el) || {};
            m[attr] = { src: text, lang: src, out };
            attrMemo.set(el, m);
            el.setAttribute(attr, out);
          }
        } catch {
          /* ignorar */
        }
      };
      for (let i = 0; i < batch.length; i += 4) {
        await Promise.all(batch.slice(i, i + 4).map(runOne));
        if (gen !== drainGen) return; // politica cambio: tirar resto del lote
      }
      if (attrPending.length) scheduleSweep(500);
    }

    async function drainQueue() {
      const gen = drainGen;
      const queue = [...pending];
      pending.clear();
      const batch = queue.slice(0, 300); // techo por pasada
      for (const node of batch) {
        if (gen !== drainGen) return; // cola vieja: tirar
        const src = detectFor(node.nodeValue || '', node.parentElement);
        const text = node.nodeValue || '';
        if (!src || text.length > MAX_LEN) {
          done.add(node);
          continue;
        }
        try {
          const out = await translateText(text, src);
          if (gen !== drainGen) return; // nos revertieron mientras esperabamos: no aterrizar zombie
          // El marcador pudo morir en vuelo: si ahora la politica dice nunca,
          // no aterrizamos la traduccion (quedaria de zombie sobre el original).
          if (!detectFor(text, node.parentElement)) {
            done.add(node);
            continue;
          }
          if (out && out !== text && (node.nodeValue || '') === text) {
            nodeMemo.set(node, { src: text, lang: src, out });
            node.nodeValue = out;
          }
        } catch {
          /* sin traducción ahora; dejar como está */
        }
        done.add(node);
      }
      if (pending.size) scheduleSweep(500);
      if (attrPending.length) await drainAttrs();
    }

    let drainTimer = null;
    function scheduleDrain() {
      if (drainTimer) return;
      drainTimer = setTimeout(() => {
        drainTimer = null;
        drainQueue();
      }, 60);
    }

    function sweepAttributes(el) {
      if (!el.closest || shouldSkip(el)) return;
      let memo = attrMemo.get(el);
      for (const attr of ATTRS) {
        const current = el.getAttribute && el.getAttribute(attr);
        if (!current) continue;
        const rec = memo && memo[attr];
        if (rec && current === rec.out) continue;
        if (rec && current === rec.src) {
          el.setAttribute(attr, rec.out); // re-render: reaplicar
          continue;
        }
        if (current.length > MAX_LEN || current.length < 2) continue;
        const src = detectFor(current, el);
        if (!src) continue;
        attrPending.push({ el, attr, text: current, src });
      }
    }

    function sweep(root) {
      if (!settings.on || sweeping) return;
      sweeping = true;
      try {
        // El escudo de politicas va PRIMERO: si el panel se re-renderizo y su
        // marcador murio con el nodo viejo, el walker no debe juzgarlo como
        // 'full' (fue la retraduccion zombie post-OFF en produccion).
        plantPills();
        const walker = document.createTreeWalker(root || document.body, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
        let node;
        while ((node = walker.nextNode())) {
          if (node.nodeType === 3) {
            if (!done.has(node)) applyToNode(node); // applyToNode decide quien queda 'procesado'
          } else if (node.nodeType === 1) {
            sweepAttributes(node);
          }
        }
      } finally {
        sweeping = false;
        scheduleDrain();
      }
    }

    let sweepTimer = null;
    let lastSweepAt = 0;
    function scheduleSweep(delay) {
      if (!settings.on) return;
      let wait = delay || 300;
      // Antidepresion: una racha de mutaciones (chat en streaming, spinner de
      // sesiones re-renderizandose) re-programaba el debounce eternamente y el
      // barrido nunca corria: el boton "fallaba" porque nada se traducia.
      // Ningun barrido espera mas de 2s desde el anterior.
      if (Date.now() - lastSweepAt > 2000) wait = 0;
      if (sweepTimer) clearTimeout(sweepTimer);
      sweepTimer = setTimeout(() => {
        sweepTimer = null;
        lastSweepAt = Date.now();
        sweep(document.body);
      }, wait);
    }

    const observer = new MutationObserver((mutations) => {
      if (!settings.on) return;
      for (const m of mutations) {
        if (m.type === 'characterData') {
          const node = m.target;
          const memo = nodeMemo.get(node);
          if (memo && (node.nodeValue || '') === memo.out) continue; // escritura nuestra: no borrar el memo
          if (done.has(node)) {
            // React pudo restaurar el original: reevaluar
            done.delete(node);
            nodeMemo.delete(node);
          }
          applyToNode(node);
        } else if (m.type === 'attributes') {
          if (m.target.nodeType === 1) sweepAttributes(m.target);
        }
      }
      scheduleSweep();
    });

    function start() {
      observer.observe(document.body, {
        subtree: true,
        childList: true,
        characterData: true,
        attributes: true,
        attributeFilter: ATTRS,
      });
      scheduleSweep(100);
    }

    /* ------------------------------------------------------------------ *
     * API de consola + arranque
     * ------------------------------------------------------------------ */

    /* ------------------------------------------------------------------ *
     * Autocalibracion: el caza-nav. Cuando detecta que un modal esta abierto
     * (Configuracion), identifica la columna de botones del nav y manda su
     * estructura al server (probe.html) para calibrar los pills sin DevTools.
     * ------------------------------------------------------------------ */

    let huntedAt = 0;
    function huntReport(force) {
      const btns = [];
      const edge = window.innerWidth * 0.55;
      for (const b of document.querySelectorAll('button')) {
        const r = b.getBoundingClientRect();
        const t = (b.textContent || '').trim();
        if (r.width > 60 && r.height > 14 && r.height < 64 && r.left >= 0 && r.left < edge && t.length > 1 && t.length < 40) {
          // Visibilidad real: si otro panel (modal) tapa al boton, no cuenta.
          // Asi el rail lateral de sesiones pierde cuando Configuracion abre.
          const cx = Math.round(r.left + Math.min(r.width / 2, 30));
          const cy = Math.round(r.top + r.height / 2);
          const top = document.elementFromPoint(cx, cy);
          if (top && (b === top || b.contains(top))) btns.push(b);
        }
      }
      if (btns.length < 3) return 'sin candidatos de nav (' + btns.length + ')';
      let best = null;
      let bestN = 0;
      for (const b of btns) {
        let p = b.parentElement;
        let depth = 0;
        while (p && depth < 7) {
          const r = p.getBoundingClientRect();
          if (r.width > 100 && r.width <= 440 && r.height > 60) {
            let n = 0;
            for (const q of btns) if (p.contains(q)) n++;
            if (n > bestN) {
              bestN = n;
              best = p;
            }
          }
          p = p.parentElement;
          depth++;
        }
      }
      if (!best || bestN < 3) return 'sin columna ganadora';
      const inside = btns.filter((b) => best.contains(b));
      const html =
        '[col ' + bestN + ' btns | modal=' + (best.closest('[role="dialog"], [aria-modal="true"]') ? 'si' : 'no') +
        ' | cls=' + String(best.className).slice(0, 120) + ' | tags=' +
        inside.map((b) => JSON.stringify((b.textContent || '').trim().slice(0, 28))).join(',') + ']\n' +
        best.outerHTML.slice(0, 11000);
      try {
        fetch(BRIDGE, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ probe: html }) }).catch(() => {});
      } catch {
        /* sin bridge: nada que reportar */
      }
      huntedAt = Date.now();
      return 'columna de ' + bestN + ' botones enviada al server (' + String(best.className).slice(0, 60) + ')';
    }
    // El modal oficial es discreto (sin role=dialog): cazamos a pelo. El server
    // guarda TODAS las sondas en un log y yo elijo en disco la que es nav de
    // Configuracion (la que trae los ids/etiquetas de secciones reales).
    document.addEventListener(
      'click',
      () => {
        if (Date.now() - huntedAt < 90000) return;
        setTimeout(huntReport, 500);
      },
      true,
    );
    setInterval(() => {
      if (Date.now() - huntedAt < 40000) return;
      huntReport(true);
    }, 15000);

    window.dshTranslate = {
      status() {
        return {
          on: settings.on,
          engine: settings.engine,
          english: settings.english,
          cached: cache.size,
        };
      },
      on() {
        settings.on = true;
        writeLS(LS_ON, true);
        pushSettings();
        start();
        doneClear();
        syncFab(); // y la pastilla maestra vuelve si el Config esta abierto
        return 'Traductor activado';
      },
      off() {
        settings.on = false;
        writeLS(LS_ON, false);
        pushSettings();
        observer.disconnect();
        cancelQueues();
        revertAll();
        syncFab(); // con el barrido en coma, la pastilla maestra se jubila a si misma
        return 'Traductor desactivado (originales restaurados al instante)';
      },
      engine(name) {
        if (!ENGINE_ORDER[name]) return 'Motores: auto | ms | gtx | mymemory';
        settings.engine = name;
        writeLS(LS_ENG, name);
        pushSettings();
        return 'Motor: ' + name;
      },
      includeEnglish(flag) {
        settings.english = !!flag;
        writeLS(LS_EN, settings.english);
        pushSettings();
        doneClear();
        return 'Traducir texto latino (inglés u otros): ' + (settings.english ? 'sí' : 'no');
      },
      plugin(name, mode) {
        const key = String(name || '').trim().slice(0, 60);
        if (!key) return 'Uso: dshTranslate.plugin("Stickers", "on" | "off" | "reset")';
        if (mode === 'on' || mode === 'off') plugins.set(key, mode);
        else plugins.delete(key);
        pushPlugins();
        doneClear();
        return 'Plugin «' + key + '»: ' + (plugins.get(key) || 'on (por defecto)');
      },
      hunt() {
        return huntReport(true);
      },
      clear() {
        cache.clear();
        writeLS(LS_CACHE, {});
        try {
          fetch(BRIDGE, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ clearCache: true }),
          }).catch(() => {});
        } catch {
          /* server caido */
        }
        doneClear();
        return 'Caché vaciada';
      },
      // Termometro de un vistazo: pega dshTranslate.status() en la consola y
      // manda la foto. Cada campo dice donde esta el problema sin autopsia.
      status() {
        const pluginsArr = {};
        for (const [k, v] of plugins) pluginsArr[k] = v;
        return {
          v: VERSION,
          on: settings.on,
          engine: settings.engine,
          english: settings.english,
          plugins: pluginsArr,
          marks: document.querySelectorAll('[data-dshtr-plugin]').length,
          pills: document.querySelectorAll('.dshtr-pill').length,
          fab: !!fabEl,
          insideConfig: !!document.querySelector(NAV_LIST_SELECTOR),
          cache: cache.size,
          lastRevert: revertStat,
        };
      },
    };

    // Restaura TODO texto traducido a su original (el original vive en
    // nodeMemo.src). Cualquier cambio de politica —pastilla o consola— pasa
    // por aqui: revert real-time y el sweep re-decide con la verdad nueva.
    let revertStat = '';
    function revertAll() {
      let rn = 0;
      try {
        const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let n = tw.nextNode(); n; n = tw.nextNode()) {
          const memo = nodeMemo.get(n);
          if (memo && (n.nodeValue || '') === memo.out) {
            n.nodeValue = memo.src;
            rn++;
          }
          nodeMemo.delete(n);
        }
        const ew = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT);
        for (let el = ew.nextNode(); el; el = ew.nextNode()) {
          const m = attrMemo.get(el);
          if (!m) continue;
          for (const attr of Object.keys(m)) {
            if (el.getAttribute(attr) === m[attr].out) {
              el.setAttribute(attr, m[attr].src);
              rn++;
            }
            delete m[attr];
          }
        }
      } catch {
        /* restauracion best-effort: el sweep ordena */
      }
      revertStat = 'rev=' + rn;
    }
    // Caja negra del clic de pastilla: instantaneas T0 y T+3s del alcance,
    // el server las anexa a rev-report.txt. Cifras = verdad, no fotos.
    function revDiag(key) {
      const build = (tag) => {
        try {
          const hosts = document.querySelectorAll('[data-dshtr-plugin="' + key + '"]');
          const allmarks = document.querySelectorAll('[data-dshtr-plugin]').length;
          let txt = 0;
          let cjk = 0;
          let lat = 0;
          let memo = 0;
          let pol = 'n/a';
          let ej = '';
          let ejn = 0;
          for (const h of hosts) {
            const tw = document.createTreeWalker(h, NodeFilter.SHOW_TEXT);
            for (let n = tw.nextNode(); n; n = tw.nextNode()) {
              const v = (n.nodeValue || '').trim();
              if (v.length < 2) continue;
              txt++;
              if (CJK_RE.test(v)) cjk++;
              else if (/[A-Za-z]{3}/.test(v)) lat++;
              if (nodeMemo.has(n)) memo++;
              if (ejn < 3 && v.length > 3) {
                ejn++;
                ej += ' | ' + v.slice(0, 22);
              }
              if (pol === 'n/a') pol = String(policyFor(n.parentElement));
            }
          }
          return (
            tag + ' v=' + VERSION + ' key=' + key + ' pol=' + (plugins.get(key) || 'on') + ' ' + revertStat +
            ' hosts=' + hosts.length + ' allmarks=' + allmarks + ' fab=' + (fabEl ? 1 : 0) +
            ' txt=' + txt + ' memo=' + memo + ' cjk=' + cjk + ' lat=' + lat +
            ' polFor=' + pol + ' ej="' + ej.slice(1) + '"'
          );
        } catch (e) {
          return tag + ' err ' + String(e).slice(0, 80);
        }
      };
      const send = (msg) => {
        try {
          fetch(BRIDGE, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ revreport: msg.slice(0, 1500) }),
          }).catch(() => {});
        } catch {
          /* sin bridge */
        }
      };
      send(build('T0'));
      setTimeout(() => send(build('T3s')), 3000);
    }
    function doneClear() {
      // revert completo + reevaluacion total de todo lo visible
      cancelQueues();
      revertAll();
      done = new WeakSet();
      sweep(document.body);
    }

    // Revierte (y deja re-decidir al sweep) todo lo traducido DENTRO del
    // alcance de una seccion: los originales viven en nodeMemo.src, asi que
    // OFF restaura el chino/ingles real y ON lo vuelve a traducir completo.
    function revertScope(key) {
      try {
        // Re-marcar primero: si React limpio los atributos, el alcance
        // queda fresco antes de buscar a quien restaurar.
        for (const list of document.querySelectorAll(NAV_LIST_SELECTOR)) markActiveScope(list);
        const sel = '[data-dshtr-plugin="' + key.replace(/["\\]/g, '') + '"]';
        for (const host of document.querySelectorAll(sel)) {
          const tw = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
          for (let n = tw.nextNode(); n; n = tw.nextNode()) {
            const memo = nodeMemo.get(n);
            if (memo && (n.nodeValue || '') === memo.out) n.nodeValue = memo.src;
            done.delete(n);
            nodeMemo.delete(n);
          }
          const ew = document.createTreeWalker(host, NodeFilter.SHOW_ELEMENT);
          for (let el = ew.nextNode(); el; el = ew.nextNode()) {
            const m = attrMemo.get(el);
            if (!m) continue;
            for (const attr of Object.keys(m)) {
              if (el.getAttribute(attr) === m[attr].out) el.setAttribute(attr, m[attr].src);
              delete m[attr];
            }
          }
        }
      } catch {
        /* revert best-effort: el sweep ordena */
      }
      doneClear();
    }

    /* ------------------------------------------------------------------ *
     * Pastillas por plugin (v0.3) — CALIBRADAS con la sonda del caza-nav:
     * el nav oficial es div[data-dsh-claude-part="nav-list"] > button y el
     * label vive en un span class="*_navLabel". La clave se congela en
     * data-dshtr-nav-key la primera vez para que traducir el label no la
     * cambie.
     * ------------------------------------------------------------------ */

    const NAV_LIST_SELECTOR = '[data-dsh-claude-part="nav-list"]';

    const SECTION_ALIASES = {
      cuenta: 'account',
      account: 'account',
      general: 'general',
      modelos: 'models',
      models: 'models',
      'claude style': 'claude-style',
      stickers: 'memes',
      'tarjeta lateral': 'better-sidebar',
      branding: 'dsh-brand-studio',
      'agent presets': 'agent-presets',
    };

    // Secciones nativas de la app: sin pastilla (el usuario solo controla
    // plugins descargados; lo nativo ya se gobierna con el global).
    const CORE_SECTION_KEYS = new Set(['account', 'general', 'models', 'agent-presets']);

    function navKeyFor(btn) {
      const lab = btn.querySelector('[class$="_navLabel"], [class*="navLabel"]') || btn;
      const raw = (lab.textContent || '').trim().toLowerCase().replace(/\s+/g, ' ');
      if (SECTION_ALIASES[raw]) return SECTION_ALIASES[raw];
      if (raw.indexOf('ajustes preestablecidos') === 0) return 'agent-presets';
      const slug = raw.replace(/[^a-z0-9ñ ]/g, '').trim().replace(/\s+/g, '-').slice(0, 48);
      return slug; // vacio = sin etiqueta: no se planta pastilla
    }

    const pillStyle = (mode) =>
      'margin-left:8px;padding:2px 7px;border-radius:999px;font:700 9px/1.4 system-ui,sans-serif;' +
      'cursor:pointer;vertical-align:middle;letter-spacing:.4px;' +
      (mode === 'off'
        ? 'background:#555a63;color:#ddd;border:1px solid transparent;'
        : 'background:var(--dsw-alias-brand-primary, #4f8cc9);color:#fff;border:1px solid transparent;');

    function ensurePill(navEl, key) {
      navEl.dataset.dshtrKey = key;
      const old = navEl.querySelector(':scope > .dshtr-pill');
      if (old) return;
      const pill = document.createElement('button');
      pill.className = 'dshtr-pill';
      pill.type = 'button';
      pill.setAttribute('data-dsh-no-translate', 'true');
      pill.textContent = 'ES';
      const paint = () => {
        const mode = plugins.get(key) === 'off' ? 'off' : 'on';
        pill.style.cssText = pillStyle(mode);
        pill.title =
          'Traductor de este plugin: ' +
          (mode === 'on' ? 'ON: se traduce todo, incluye ingles — clic para OFF' : 'OFF: intocable — clic para ON');
      };
      pill.addEventListener('click', (e) => {
        e.stopPropagation();
        e.preventDefault();
        plugins.set(key, plugins.get(key) === 'off' ? 'on' : 'off');
        pushPlugins();
        doneClear();
        revDiag(key);
        paint();
      });
      navEl.appendChild(pill);
      paint();
    }

    function plantPills() {
      try {
        syncFab();
        for (const list of document.querySelectorAll(NAV_LIST_SELECTOR)) {
          for (const btn of list.querySelectorAll(':scope > button')) {
            if (btn.dataset.dshtrMaster) continue; // la fila maestra jams se auto-pastillea
            let key = btn.dataset.dshtrNavKey;
            if (!key || key === 'anon') {
              key = navKeyFor(btn);
              if (key.length < 2) continue;
              btn.dataset.dshtrNavKey = key;
            }
            if (CORE_SECTION_KEYS.has(key)) continue;
            ensurePill(btn, key);
          }
          markActiveScope(list);
        }
      } catch {
        /* DOM inesperado: los pills solo son decoración del motor */
      }
    }

    // Scope del panel: el padre del nav-list es el body del modal; marcamos
    // todos sus hijos menos la columna del nav con la clave de la seccion
    // activa (aria-current). La columna del nav queda fuera a proposito:
    // las etiquetas de marca ("Claude Style") no se tocan.
    function navColumnOf(list, body) {
      let n = list;
      while (n.parentElement && n.parentElement !== body) n = n.parentElement;
      return n;
    }
    // Autodiagnostico de scope para el dev (el server lo guarda en scope-probe.txt).
    let scopeLast = '';
    let scopeLastAt = 0;
    function scopeReport(info) {
      const now = Date.now();
      if (info === scopeLast && now - scopeLastAt < 30000) return;
      scopeLast = info;
      scopeLastAt = now;
      try {
        fetch(BRIDGE, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ scopeprobe: info.slice(0, 2000) }),
        }).catch(() => {});
      } catch {
        /* sin bridge: sin diagnostico */
      }
    }
    function markActiveScope(list) {
      // Subir hasta un contenedor CLARAMENTE mas ancho que el nav: el body
      // del modal (nav + contenido) mide ~2-3x el nav; la columna propia
      // del nav mide ~1x y seria un body falso (el bug del revert).
      const navW = list.getBoundingClientRect().width || 1;
      let body = list.parentElement;
      let hops = 0;
      while (body && hops < 6) {
        const w = body.getBoundingClientRect().width;
        if (w >= navW * 1.8 && body.children.length >= 2) break;
        body = body.parentElement;
        hops++;
      }
      if (!body || body.children.length < 2) {
        scopeReport('sin-body navW=' + Math.round(navW));
        return;
      }
      let key = '';
      const cur = list.querySelector('[aria-current="true"]');
      if (cur) key = cur.dataset.dshtrNavKey || '';
      // Contenido real = hijo CLARAMENTE mas ancho que el nav (>=1.5x) con
      // sustancia interactiva. Lo angosto (navTitle, cabeceras de marca)
      // jamas se marca, y la columna del nav tampoco (contiene al list).
      for (const child of body.children) {
        if (child.contains(list)) {
          child.removeAttribute('data-dshtr-plugin');
          continue;
        }
        const w = child.getBoundingClientRect().width;
        const meat = child.querySelector('button, input, select, textarea') || child.textContent.length > 30;
        // JAMAS quitamos el marcador a un contenido: aria-current y la geometria
        // fallan transitoriamente durante los re-renders del plugin, y esa
        // muerte de marcador dejaba el OFF sin escudo (retraduccion zombie).
        // El unico que se desmarca es el propio nav (rama de arriba).
        if (key && w >= navW * 1.5 && meat && child.getAttribute('data-dshtr-plugin') !== key) {
          child.setAttribute('data-dshtr-plugin', key);
          scheduleSweep(100); // el re-marcado cambio politicas: barrido pronto
        }
      }
      scopeReport(
        'key=' + (key || '(inactivo)') +
        ' body=' + String(body.className).slice(0, 60) + ' w=' + Math.round(body.getBoundingClientRect().width) +
        ' marcados=[' +
        [...body.children]
          .filter((c) => c.hasAttribute('data-dshtr-plugin'))
          .map((c) => c.tagName + '{' + String(c.className).slice(0, 30) + '} w' + Math.round(c.getBoundingClientRect().width))
          .join(' | ') +
        ']',
      );
    }
    document.addEventListener(
      'click',
      (e) => {
        if (!e.target || !e.target.closest) return;
        if (!e.target.closest(NAV_LIST_SELECTOR)) return;
        const remark = () => {
          for (const list of document.querySelectorAll(NAV_LIST_SELECTOR)) markActiveScope(list);
        };
        setTimeout(remark, 80); // el modal al instante
        setTimeout(remark, 600); // y tras el re-render async del plugin
      },
      true,
    );

    /* ------------------------------------------------------------------ *
     * Control maestro ON/OFF (v0.5.0): fila «Traductor ES» DENTRO del nav
     * de Configuracion, debajo de la ultima seccion, con badge ES igual
     * que las filas de plugin (pedido estetic de ella, 19:37). Jubila la
     * pastilla flotante del rincon. fabEl/ syncFab conservan el nombre: el
     * campo fab= de la caja negra ahora cuenta esta fila.
     * ------------------------------------------------------------------ */

    let fabEl = null; // fila maestra presente (o null)

    function makeMasterRow(list) {
      const template = [...list.querySelectorAll(':scope > button')].filter(
        (b) => !b.dataset.dshtrMaster
      ).pop();
      const row = document.createElement('button');
      row.type = 'button';
      row.dataset.dshtrMaster = '1';
      row.dataset.dshtrNavKey = 'dshtr-master';
      row.setAttribute('data-dsh-no-translate', 'true');
      if (template) row.className = template.className;
      row.style.cssText = 'display:flex;align-items:center;gap:8px;margin-top:10px;';
      const icon = document.createElement('span');
      icon.setAttribute('aria-hidden', 'true');
      icon.style.cssText = 'flex:0 0 auto;display:inline-flex;opacity:.85;';
      icon.innerHTML =
        '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
        'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
        '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/>' +
        '<path d="M12 3c2.6 2.8 4 5.9 4 9s-1.4 6.2-4 9c-2.6-2.8-4-5.9-4-9s1.4-6.2 4-9z"/></svg>';
      const label = document.createElement('span');
      const tLab = template && template.querySelector('[class$="_navLabel"], [class*="navLabel"]');
      if (tLab) label.className = tLab.className;
      label.style.flex = '1';
      label.textContent = 'Traductor ES';
      const pill = document.createElement('span');
      pill.className = 'dshtr-pill';
      pill.textContent = 'ES';
      pill.style.cssText = pillStyle(settings.on ? 'on' : 'off') + 'margin-left:auto;';
      const paint = () => {
        pill.style.cssText = pillStyle(settings.on ? 'on' : 'off') + 'margin-left:auto;';
        row.title =
          'Traductor de plugins: ' + (settings.on ? 'ON' : 'OFF') + ' — clic para alternar (' +
          cache.size + ' traducciones en cache' + (settings.english ? ', modo ingles incluido' : '') + ')';
      };
      const toggle = (e) => {
        e.stopPropagation();
        e.preventDefault();
        if (settings.on) window.dshTranslate.off();
        else window.dshTranslate.on();
        paint();
      };
      row.addEventListener('click', toggle);
      row.append(icon, label, pill);
      list.appendChild(row);
      paint();
      return row;
    }

    // La fila maestra solo existe dentro de Configuracion (su nav esta
    // presente); al cerrar el modal muere con el DOM. plantPills la
    // resincroniza en cada barrido, igual que a las pastillas por plugin.
    function syncFab() {
      try {
        let found = null;
        for (const list of document.querySelectorAll(NAV_LIST_SELECTOR)) {
          let row = list.querySelector(':scope > button[data-dshtr-master="1"]');
          if (!row) row = makeMasterRow(list);
          if (!found) found = row;
        }
        fabEl = found;
      } catch {
        /* DOM inesperado: la API de consola sigue gobernando */
      }
    }

    (async () => {
      try {
        const res = await Promise.race([
          fetch(BRIDGE).then((r) => (r.ok ? r.json() : null)),
          new Promise((r) => setTimeout(r, 2500, null)),
        ]);
        if (res && typeof res === 'object') {
          if (res.settings && typeof res.settings === 'object') {
            // el servidor manda (es la verdad durable entre sesiones)
            if (typeof res.settings.on === 'boolean') settings.on = res.settings.on;
            if (ENGINE_ORDER[res.settings.engine]) settings.engine = res.settings.engine;
            if (typeof res.settings.english === 'boolean') settings.english = res.settings.english;
          }
          if (res.plugins && typeof res.plugins === 'object') {
            plugins.clear();
            for (const k in res.plugins) if (res.plugins[k] === 'on' || res.plugins[k] === 'off') plugins.set(k, res.plugins[k]);
          }
          if (res.cache && typeof res.cache === 'object') {
            for (const k in res.cache) {
              if (typeof res.cache[k] === 'string' && typeof cache.get(k) !== 'string') cache.set(k, res.cache[k]);
            }
            // lo local que el server no conozca se le envia de regalo
            for (const [k, v] of cache) if (typeof res.cache[k] !== 'string') dirty.set(k, v);
            if (dirty.size) scheduleSave();
          }
        }
      } catch {
        /* sin server: localStorage manda, todo sigue igual que en v0.1 */
      }
      start();
      // Purga de herencia: entradas envenenadas de epocas sin escudo de marcas
      // ('Claude => Claudio'). Solo toca claves cuyo texto sea exactamente una
      // marca; el resto del cache queda intacto. La basura viaja en el espejo
      // de localStorage, asi que la purga corre en cada arranque.
      try {
        let purged = 0;
        for (const [k, v] of [...cache]) {
          const txt = k.slice(k.indexOf('|') + 1);
          if (BRAND_RE.test(txt) || BRAND_RE.test(String(v).trim())) { cache.delete(k); purged++; }
        }
        if (purged) scheduleSave();
      } catch { /* nunca bloquear el arranque */ }
      // Latidos de consistencia eventual (independientes del ON): nodos y
      // marcadores se re-evaluan aunque nadie mute, y la pastilla maestra vive
      // solo dentro de Configuracion inclusive con el traductor apagado.
      setInterval(() => {
        if (settings.on) scheduleSweep(0);
        syncFab();
      }, 5000);
    })();

    // Contrato de cliente (DSH 0.3.0-rc.2): la fabrica de __ModuleLoader__ debe
    // devolver un plugin de cordis — funcion u objeto con apply(). En rc.1 el
    // modulo pasaba como efecto secundario; rc.2 valida y rechazaba { NS } con
    // «invalid plugin, expect function or object with an "apply" method».
    // El overlay se auto-arranca arriba (IIFE); este apply es la mitad formal
    // del contrato, sin efectos, e inyecta nada: no depende de slots ni locale.
    return {
      NS,
      apply() {
        /* el observador del DOM ya corre desde la fabrica */
      },
    };
  },
});
