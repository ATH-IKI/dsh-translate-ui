// Escenario 3 (produccion de ella): OFF -> React re-renderiza el panel entero
// (marcador incluido). Sin los fixes, el sweep ve el ingles recien restaurado
// sin escudo, lo juzga 'full' y lo re-traduce: ESPAÑOL ZOMBIE post-OFF.
// Resultado en window.__T3.
window.__T3 = 'RUNNING';
(async function () {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const res = [];
  if (!window.dshTranslate) { window.__T3 = 'NOAPI'; return; }
  const stage = document.getElementById('stage');
  const modal = document.createElement('div');
  modal.style.cssText = 'display:flex;width:600px';
  const navcol = document.createElement('div');
  navcol.style.cssText = 'width:100px';
  const list = document.createElement('div');
  list.setAttribute('data-dsh-claude-part', 'nav-list');
  const b1 = document.createElement('button');
  b1.setAttribute('aria-current', 'true');
  b1.innerHTML = '<span class="x_navLabel">Claude Style</span>';
  list.appendChild(b1);
  navcol.appendChild(list);
  modal.appendChild(navcol);
  const mkPanel = () => {
    const p = document.createElement('div');
    p.style.cssText = 'width:480px';
    p.innerHTML = '<button>Aplicar</button><div>Theme style</div>';
    return p;
  };
  let panel = mkPanel();
  modal.appendChild(panel);
  stage.appendChild(modal);
  let ok1 = false;
  for (let i = 0; i < 48; i++) { await wait(250); if (panel.textContent.indexOf('Estilo del tema') >= 0) { ok1 = true; break; } }
  res.push((ok1 ? 'PASS' : 'FAIL') + ' full-repro-nav["' + panel.textContent.slice(0, 22) + '"]');
  if (!ok1) { window.__T3 = res.join(' | '); return; }
  window.dshTranslate.plugin('claude-style', 'off');
  let ok2 = false;
  for (let i = 0; i < 16; i++) { await wait(250); if (panel.textContent.indexOf('Theme style') >= 0) { ok2 = true; break; } }
  res.push((ok2 ? 'PASS' : 'FAIL') + ' OFF-restaura-panel["' + panel.textContent.slice(0, 22) + '"]');
  // RE-RENDER React: reemplaza el panel ENTERO (el marcador muere con el nodo)
  const fresh = mkPanel();
  modal.replaceChild(fresh, panel);
  panel = fresh;
  await wait(1800); // barridos + drains con el marcador muerto
  res.push((panel.textContent.indexOf('Estilo') < 0 ? 'PASS' : 'FAIL') + ' sin-retraduccion-post-render["' + panel.textContent.slice(0, 22) + '"]');
  window.__T3 = res.join(' | ');
})().catch((e) => { window.__T3 = 'ERR ' + String((e && e.stack) || e); });
