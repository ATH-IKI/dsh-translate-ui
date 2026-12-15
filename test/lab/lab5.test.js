// Escenario 5 (lab5.test.js): veneno de done. Texto ingles visitado por el
// barrido ANTES de que exista el host marcado. v0.4.3: done.add lo quema y ya
// NUNCA se traduce aunque el panel quede marcado y ON (el boton 'no hace nada').
// v0.4.4: politica inconclusa no quema; al marcar, el latido lo atrapa.
// Resultado en window.__T5.
window.__T5 = 'RUNNING';
(async function () {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const res = [];
  if (!window.dshTranslate) { window.__T5 = 'NOAPI'; return; }
  const stage = document.getElementById('stage');
  const wrap = document.createElement('div');
  wrap.innerHTML = '<div>Theme style</div>';
  stage.appendChild(wrap);
  const target = wrap.firstChild;
  await wait(1500); // el barrido lo visita sin host: aqui es donde v0.4.3 lo quema
  wrap.setAttribute('data-dshtr-plugin', 'claude-style'); // el panel queda marcado (ON)
  let ok = false;
  for (let i = 0; i < 40; i++) {
    await wait(250);
    if (target.textContent.indexOf('Estilo') >= 0) { ok = true; break; }
  }
  res.push((ok ? 'PASS' : 'FAIL') + ' marcado-tarde-si-traduce["' + target.textContent.slice(0, 24) + '"]');
  // y el OFF debe restaurar el original en ese mismo nodo recien traducido
  window.dshTranslate.plugin('claude-style', 'off');
  let back = false;
  for (let i = 0; i < 16; i++) {
    await wait(250);
    if (target.textContent === 'Theme style') { back = true; break; }
  }
  res.push((back ? 'PASS' : 'FAIL') + ' OFF-restaura-el-nodo-tardio["' + target.textContent.slice(0, 24) + '"]');
  window.__T5 = res.join(' | ');
})().catch((e) => { window.__T5 = 'ERR ' + String((e && e.stack) || e); });
