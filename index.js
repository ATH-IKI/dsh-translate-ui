// dsh-translate-ui — mitad Host: persistencia y puente para el overlay del cliente.
//
// Por qué existe el servidor si todo el trabajo es de DOM (v0.2.0): la GUI sirve
// en un puerto ALEATORIO cada sesion, y localStorage vive ligado al origen — la
// caché de traducciones MORIA en cada arranque. Aqui vive la verdad persistente:
//   ~/.dsh/dsh-translate-ui/cache.json   (llave "src|texto" → traduccion ES)
//   ~/.dsh/dsh-translate-ui/state.json   ({ on, engine, english })
// y una sola ruta hace de puente (auth = la misma sesion del navegador; curl
// anonimo recibe 401, senal de que la ruta esta montada):
//   GET  /dsh-translate-ui/bridge → { settings, cache }
//   POST /dsh-translate-ui/bridge → { settings?, cachePatch? } → estado actual
//
// Cero dependencias, cero HMR desde los handlers (lección dsh-market-es v2.0.4),
// escrituras atomicas con .tmp+rename y limites duros en el POST para que un
// cliente malito no infle la caché.
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

const DATA_DIR = path.join(homedir(), '.dsh', 'dsh-translate-ui');
const CACHE_FILE = path.join(DATA_DIR, 'cache.json');
const STATE_FILE = path.join(DATA_DIR, 'state.json');
const STATE_SYM = Symbol.for('dsh-translate-ui.state');
const ROUTES_SYM = Symbol.for('dsh-translate-ui.routes');

const ENGINES = new Set(['auto', 'ms', 'gtx', 'mymemory']);
const CACHE_MAX = 50000; // entradas; por encima ya no se aceptan parches

const log = (logger, level, msg) => {
  try {
    if (logger && typeof logger[level] === 'function') logger[level]('dsh-translate-ui: ' + msg);
  } catch {
    /* el logger nunca debe tumbar el plugin */
  }
};

const readJsonSafe = (file, fallback) => {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
};

let writeTimer = null;
const scheduleWrite = (file, obj) => {
  if (writeTimer) clearTimeout(writeTimer);
  writeTimer = setTimeout(() => {
    writeTimer = null;
    try {
      mkdirSync(DATA_DIR, { recursive: true });
      const tmp = file + '.tmp';
      writeFileSync(tmp, JSON.stringify(obj));
      renameSync(tmp, file);
    } catch {
      /* sin disco: sigue en memoria */
    }
  }, 3000);
  writeTimer.unref?.();
};

export function apply(ctx) {
  ctx.effect(() => {
    const logger = ctx.get('logger');
    try {
      mkdirSync(DATA_DIR, { recursive: true });
    } catch {
      /* sin disco: todo en memoria */
    }

    const cache = readJsonSafe(CACHE_FILE, {});
    if (typeof cache !== 'object' || cache === null || Array.isArray(cache)) cache = {};

    const state = readJsonSafe(STATE_FILE, { on: true, engine: 'auto', english: false });
    if (typeof state.on !== 'boolean') state.on = true;
    if (!ENGINES.has(state.engine)) state.engine = 'auto';
    if (typeof state.english !== 'boolean') state.english = false;
    // Política por plugin (v0.3): clave = etiqueta visible → 'on' (traducir todo,
    // inglés incluido) | 'off' (intocable). Sin clave = conducta global.
    if (!state.plugins || typeof state.plugins !== 'object' || Array.isArray(state.plugins)) state.plugins = {};
    globalThis[STATE_SYM] = state;

    const readBody = async (request, cap) => {
      const chunks = [];
      let size = 0;
      for await (const chunk of request) {
        size += chunk.length;
        if (size > cap) break;
        chunks.push(chunk);
      }
      return Buffer.concat(chunks).toString('utf8');
    };

    const snapshot = () => JSON.stringify({
      settings: { on: state.on, engine: state.engine, english: state.english },
      plugins: state.plugins,
      cache,
    });

    const handleBridge = async (request, response) => {
      try {
        if (request.method === 'GET') {
          response.writeHead(200, { 'content-type': 'application/json' });
          response.end(snapshot());
          return;
        }
        if (request.method !== 'POST') {
          response.writeHead(405, { allow: 'GET, POST' });
          response.end();
          return;
        }
        const body = JSON.parse((await readBody(request, 4 * 1024 * 1024)) || '{}');
        if (typeof body.probe === 'string' && body.probe.length > 0 && body.probe.length <= 12000) {
          // autocalibracion: el client nos manda la estructura del nav que ve
          try {
            const latest = path.join(DATA_DIR, 'probe.html');
            writeFileSync(latest, body.probe, 'utf8');
            const logFile = path.join(DATA_DIR, 'probe-log.jsonl');
            try {
              if (existsSync(logFile) && statSync(logFile).size > 400000) writeFileSync(logFile, '');
            } catch {
              /* stat terco */
            }
            appendFileSync(logFile, JSON.stringify({ t: new Date().toISOString(), probe: body.probe }) + '\n', 'utf8');
            log(logger, 'info', 'probe de calibracion guardado (' + body.probe.length + ' chars)');
          } catch {
            /* disco terco */
          }
        }
        if (typeof body.scopeprobe === 'string' && body.scopeprobe.length > 0 && body.scopeprobe.length <= 4000) {
          try {
            writeFileSync(path.join(DATA_DIR, 'scope-probe.txt'), body.scopeprobe, 'utf8');
            log(logger, 'info', 'scopeprobe guardado');
          } catch {
            /* idem */
          }
        }
        if (typeof body.revreport === 'string' && body.revreport.length > 0 && body.revreport.length <= 2000) {
          try {
            const f = path.join(DATA_DIR, 'rev-report.txt');
            let old = '';
            try {
              old = readFileSync(f, 'utf8');
              if (old.length > 20000) old = old.slice(-15000);
            } catch {
              /* primera vez */
            }
            writeFileSync(f, old + new Date().toISOString() + ' ' + body.revreport + '\n', 'utf8');
            log(logger, 'info', 'revreport guardado');
          } catch {
            /* disco terco */
          }
        }
        let cacheDirty = false;
        let added = 0;
        if (body.settings && typeof body.settings === 'object') {
          const s = body.settings;
          if (typeof s.on === 'boolean' && s.on !== state.on) {
            state.on = s.on;
            log(logger, 'info', 'toggle ' + (s.on ? 'ON' : 'OFF'));
          }
          if (ENGINES.has(s.engine)) state.engine = s.engine;
          if (typeof s.english === 'boolean') state.english = s.english;
          scheduleWrite(STATE_FILE, { on: state.on, engine: state.engine, english: state.english, plugins: state.plugins });
        }
        if (body.plugins && typeof body.plugins === 'object' && !Array.isArray(body.plugins)) {
          let changed = false;
          // SYNC COMPLETO: el cliente manda todo su mapa; lo que falte aqui se borra.
          for (const k of Object.keys(state.plugins)) {
            if (!(k in body.plugins)) {
              delete state.plugins[k];
              changed = true;
            }
          }
          for (const k in body.plugins) {
            const v = body.plugins[k];
            if (k.length > 60) continue;
            if (v === 'on' || v === 'off') {
              if (state.plugins[k] !== v) {
                state.plugins[k] = v;
                changed = true;
              }
            } else if (v === null || v === '') {
              if (k in state.plugins) {
                delete state.plugins[k];
                changed = true;
              }
            }
          }
          if (changed) {
            scheduleWrite(STATE_FILE, { on: state.on, engine: state.engine, english: state.english, plugins: state.plugins });
            log(logger, 'info', 'politicas por plugin: ' + JSON.stringify(state.plugins));
          }
        }
        const patch = body.cachePatch;
        if (patch && typeof patch === 'object' && !Array.isArray(patch)) {
          for (const k in patch) {
            const v = patch[k];
            if (typeof v !== 'string' || !v || k.length > 120 || v.length > 4000) continue;
            if (typeof cache[k] === 'string') continue; // la local manda: nunca pisar
            if (Object.keys(cache).length >= CACHE_MAX) break;
            cache[k] = v;
            added += 1;
          }
          if (added > 0) {
            cacheDirty = true;
            scheduleWrite(CACHE_FILE, cache);
          }
        }
        if (body.clearCache === true) {
          for (const k of Object.keys(cache)) delete cache[k];
          scheduleWrite(CACHE_FILE, cache);
          log(logger, 'info', 'cache vaciada por el cliente');
        }
        response.writeHead(200, { 'content-type': 'application/json' });
        response.end(JSON.stringify({ ok: true, added, cacheSize: Object.keys(cache).length, full: cacheDirty && Object.keys(cache).length >= CACHE_MAX }));
      } catch {
        try {
          response.writeHead(400);
          response.end('bad request');
        } catch {
          /* respuesta ya iniciada */
        }
      }
    };

    if (!globalThis[ROUTES_SYM]) {
      globalThis[ROUTES_SYM] = { pending: true };
      const mountRoutes = () => {
        try {
          const webServer = ctx.get('webServer');
          if (!webServer?.register) return false;
          const off = webServer.register({ kind: 'exact', path: '/dsh-translate-ui/bridge', handler: handleBridge });
          const old = globalThis[ROUTES_SYM];
          if (old && old.timer) clearInterval(old.timer);
          globalThis[ROUTES_SYM] = {
            dispose: () => {
              if (old && old.timer) clearInterval(old.timer);
              try {
                if (typeof off === 'function') off();
                else if (off && typeof off.dispose === 'function') off.dispose();
              } catch {
                /* ya desmontada */
              }
            },
          };
          log(logger, 'info', 'ruta /dsh-translate-ui/bridge montada');
          return true;
        } catch {
          return false;
        }
      };
      if (!mountRoutes()) {
        const holder = globalThis[ROUTES_SYM];
        holder.timer = setInterval(() => {
          if (mountRoutes()) clearInterval(holder.timer);
        }, 4000);
        holder.timer.unref?.();
      }
    }

    return () => {
      if (writeTimer) {
        clearTimeout(writeTimer);
        writeTimer = null;
      }
    };
  });
}
