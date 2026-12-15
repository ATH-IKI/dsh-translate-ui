// Escenario 6 (lab6.test.js): vida y muerte de la pastilla maestra con la
// maestra APAGADA (el estado real de ella: state.json on:false).
// v0.4.4: off() congela observer y barridos; si ademas se cierra Config, la
// FAB queda huerfana en la esquina para siempre (FAIL paso 3).
// v0.4.5: off/on llaman syncFab y el latido la sincroniza sin importar el ON.
// Resultado en window.__T6.
window.__T6 = 'RUNNING';
(async function () {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const res = [];
  if (!window.dshTranslate) { window.__T6 = 'NOAPI'; return; }
  const fab = () => [...document.querySelectorAll('button[data-dsh-no-translate="true"]')].some(
    (b) => b.textContent === 'ES' && getComputedStyle(b).position === 'fixed');
  const modal = document.createElement('div');
  modal.style.cssText = 'display:flex;width:600px';
  const nav = document.createElement('div');
  nav.setAttribute('data-dsh-claude-part', 'nav-list');
  nav.style.cssText = 'width:100px';
  nav.innerHTML = '<button aria-current="true"><span class="x_navLabel">Claude Style</span></button>';
  const host = document.createElement('div');
  host.style.cssText = 'width:480px';
  host.innerHTML = '<button>go</button><div>Theme style</div>';
  modal.appendChild(nav);
  modal.appendChild(host);
  document.getElementById('stage').appendChild(modal);
  let okA = false;
  for (let i = 0; i < 24; i++) { await wait(250); if (fab()) { okA = true; break; } }
  res.push((okA ? 'PASS' : 'FAIL') + ' fab-vive-con-nav-y-on');
  // maestra OFF con Config abierta: la pastilla DEBE seguir ahi (es el unico
  // boton para volver a encender sin consola)
  window.dshTranslate.off();
  await wait(500);
  res.push((fab() ? 'PASS' : 'FAIL') + ' fab-sigue-accesible-con-off');
  // y AQUI esta la fuga: con maestra OFF se cierra Config (desaparece el nav).
  // v0.4.4: nada despierta a syncFab -> la FAB queda huérfana para siempre.
  modal.remove();
  let gone = false;
  for (let i = 0; i < 32; i++) { await wait(250); if (!fab()) { gone = true; break; } } // hasta 8s
  res.push((gone ? 'PASS' : 'FAIL') + ' fab-muere-sin-nav-aunque-off');
  // re-ON con Config abierta: revive
  document.getElementById('stage').appendChild(modal);
  window.dshTranslate.on();
  let okD = false;
  for (let i = 0; i < 24; i++) { await wait(250); if (fab()) { okD = true; break; } }
  res.push((okD ? 'PASS' : 'FAIL') + ' fab-revive-al-on');
  window.__T6 = res.join(' | ');
})().catch((e) => { window.__T6 = 'ERR ' + String((e && e.stack) || e); });
