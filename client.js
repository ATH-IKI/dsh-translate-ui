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

    const settings = {
      on: readLS(LS_ON, true),
      engine: readLS(LS_ENG, 'auto'), // auto | ms | gtx | mymemory
      english: readLS(LS_EN, false), // traducir también texto latino (beta)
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

    // Nota: los <select> SÍ se traducen (solo sus etiquetas <option>; el valor
    // interno del control es el atributo `value`, que nunca tocamos).
    const SKIP_SELECTOR =
      'script,style,textarea,pre,code,noscript,iframe,svg,[data-dsh-no-translate]';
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
    let saveTimer = null;
    const scheduleSave = () => {
      if (saveTimer) return;
      saveTimer = setTimeout(() => {
        saveTimer = null;
        if (cache.size > 3000) {
          // recorte simple por orden de inserción
          let i = 0;
          for (const k of cache.keys()) {
            if (i++ >= 1000) break;
            cache.delete(k);
          }
        }
        writeLS(LS_CACHE, Object.fromEntries(cache));
      }, 2000);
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

    const done = new WeakSet(); // nodos de texto ya procesados
    const nodeMemo = new WeakMap(); // nodo -> { src, out }  (para reaplicar tras re-render)
    const attrMemo = new WeakMap(); // elemento -> { attr: { src, out } }
    const pending = new Set(); // nodos de texto esperando traducción
    const attrPending = []; // { el, attr, text, src } esperando traducción
    let sweeping = false;

    const ATTRS = ['placeholder', 'title', 'aria-label'];

    function shouldSkip(el) {
      return !el || !el.closest || !!el.closest(SKIP_SELECTOR);
    }

    function applyToNode(node) {
      const current = node.nodeValue || '';
      const memo = nodeMemo.get(node);
      if (memo && current === memo.out) return; // texto nuestro: nada que hacer
      if (memo && current === memo.src && cache.has(memo.src + '|' + current)) {
        node.nodeValue = memo.out; // re-render: reaplicar sin red
        return;
      }
      if (current.length < 1 || current.length > MAX_LEN || shouldSkip(node.parentElement)) {
        done.add(node);
        return;
      }
      const src = detect(current);
      if (!src) {
        done.add(node);
        return;
      }
      pending.add(node);
    }

    async function drainAttrs() {
      const batch = attrPending.splice(0, 200);
      const runOne = async ({ el, attr, text, src }) => {
        try {
          const out = await translateText(text, src);
          if (out && out !== text && el.getAttribute(attr) === text) {
            const m = attrMemo.get(el) || {};
            m[attr] = { src, out };
            attrMemo.set(el, m);
            el.setAttribute(attr, out);
          }
        } catch {
          /* ignorar */
        }
      };
      for (let i = 0; i < batch.length; i += 4) {
        await Promise.all(batch.slice(i, i + 4).map(runOne));
      }
      if (attrPending.length) scheduleSweep(500);
    }

    async function drainQueue() {
      const queue = [...pending];
      pending.clear();
      const batch = queue.slice(0, 300); // techo por pasada
      for (const node of batch) {
        const src = detect(node.nodeValue || '');
        const text = node.nodeValue || '';
        if (!src || text.length > MAX_LEN) {
          done.add(node);
          continue;
        }
        try {
          const out = await translateText(text, src);
          if (out && out !== text && (node.nodeValue || '') === text) {
            nodeMemo.set(node, { src, out });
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
        const src = detect(current);
        if (!src) continue;
        attrPending.push({ el, attr, text: current, src });
      }
    }

    function sweep(root) {
      if (!settings.on || sweeping) return;
      sweeping = true;
      try {
        const walker = document.createTreeWalker(root || document.body, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
        let node;
        while ((node = walker.nextNode())) {
          if (node.nodeType === 3) {
            if (!done.has(node)) {
              done.add(node);
              applyToNode(node);
            }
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
    function scheduleSweep(delay) {
      if (!settings.on) return;
      if (sweepTimer) clearTimeout(sweepTimer);
      sweepTimer = setTimeout(() => {
        sweepTimer = null;
        sweep(document.body);
      }, delay || 300);
    }

    const observer = new MutationObserver((mutations) => {
      if (!settings.on) return;
      for (const m of mutations) {
        if (m.type === 'characterData') {
          const node = m.target;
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
        start();
        return 'Traductor activado';
      },
      off() {
        settings.on = false;
        writeLS(LS_ON, false);
        observer.disconnect();
        return 'Traductor desactivado (recarga para ver los textos originales)';
      },
      engine(name) {
        if (!ENGINE_ORDER[name]) return 'Motores: auto | ms | gtx | mymemory';
        settings.engine = name;
        writeLS(LS_ENG, name);
        return 'Motor: ' + name;
      },
      includeEnglish(flag) {
        settings.english = !!flag;
        writeLS(LS_EN, settings.english);
        doneClear();
        return 'Traducir texto latino (inglés u otros): ' + (settings.english ? 'sí' : 'no');
      },
      clear() {
        cache.clear();
        writeLS(LS_CACHE, {});
        doneClear();
        return 'Caché vaciada';
      },
    };

    function doneClear() {
      // fuerza una reevaluación completa de todo lo visible
      sweep(document.body);
    }

    start();
    return { NS };
  },
});
