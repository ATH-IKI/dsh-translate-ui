// Escenario 7 (lab7.test.js): ensayo general del ritual de ella, en orden:
// abre Config (traduce) -> clic FAB OFF (restaura) -> clic FAB ON (retraduce)
// -> plugin OFF (restaura) -> re-render React (sin zombie) -> plugin ON
// (retraduce) -> FAB OFF + cerrar Config (la pastilla muere). 7 actos verdes =
// altisima probabilidad de que su prueba real pase igual.
// Resultado en window.__T7.
window.__T7 = 'RUNNING';
(async function () {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const res = [];
  if (!window.dshTranslate) { window.__T7 = 'NOAPI'; return; }
  const fabBtn = () => [...document.querySelectorAll('button[data-dsh-no-translate="true"]')]
    .find((b) => b.textContent === 'ES' && getComputedStyle(b).position === 'fixed');
  const poll = async (n, ms, fn) => { for (let i = 0; i < n; i++) { if (fn()) return true; await wait(ms); } return false; };
  const modal = document.createElement('div');
  modal.style.cssText = 'display:flex;width:600px';
  const nav = document.createElement('div');
  nav.setAttribute('data-dsh-claude-part', 'nav-list');
  nav.style.cssText = 'width:100px';
  nav.innerHTML = '<button aria-current="true"><span class="x_navLabel">Claude Style</span></button>';
  const mkPanel = () => { const p = document.createElement('div'); p.style.cssText = 'width:480px'; p.innerHTML = '<button>Aplicar</button><div>Theme style</div>'; return p; };
  let panel = mkPanel();
  modal.appendChild(nav);
  modal.appendChild(panel);
  document.getElementById('stage').appendChild(modal);
  const panelTxt = () => panel.textContent;
  // 1. abrir Config: FAB nace y el panel se traduce
  const a1 = await poll(40, 250, () => fabBtn() && panelTxt().indexOf('Estilo del tema') >= 0);
  res.push((a1 ? 'PASS' : 'FAIL') + ' 1-config-abre-y-traduce["' + panelTxt().slice(0, 20) + '"]');
  // 2. clic FAB: maestra OFF restaura al instante
  fabBtn().click();
  const a2 = await poll(16, 250, () => panelTxt().indexOf('Theme style') >= 0);
  res.push((a2 ? 'PASS' : 'FAIL') + ' 2-clic-fab-restaura["' + panelTxt().slice(0, 20) + '"]');
  // 3. clic FAB: maestra ON retraduce (con FAB presente y nav marcada)
  fabBtn().click();
  const a3 = await poll(40, 250, () => panelTxt().indexOf('Estilo del tema') >= 0);
  res.push((a3 ? 'PASS' : 'FAIL') + ' 3-clic-fab-retraduce["' + panelTxt().slice(0, 20) + '"]');
  // 4. plugin OFF: restaura
  window.dshTranslate.plugin('claude-style', 'off');
  const a4 = await poll(16, 250, () => panelTxt().indexOf('Theme style') >= 0);
  res.push((a4 ? 'PASS' : 'FAIL') + ' 4-plugin-off-restaura["' + panelTxt().slice(0, 20) + '"]');
  // 5. re-render React post-OFF: sin zombie
  const fresh = mkPanel();
  modal.replaceChild(fresh, panel);
  panel = fresh;
  await wait(1800);
  const a5 = panelTxt().indexOf('Estilo') < 0;
  res.push((a5 ? 'PASS' : 'FAIL') + ' 5-rerender-sin-zombie["' + panelTxt().slice(0, 20) + '"]');
  // 6. plugin ON: retraduce el panel nuevo
  window.dshTranslate.plugin('claude-style', 'on');
  const a6 = await poll(40, 250, () => panelTxt().indexOf('Estilo del tema') >= 0);
  res.push((a6 ? 'PASS' : 'FAIL') + ' 6-plugin-on-retraduce["' + panelTxt().slice(0, 20) + '"]');
  // 7. maestra OFF via FAB + cerrar Config: panel restaurado y pastilla muerta
  fabBtn().click();
  modal.remove();
  const a7 = await poll(36, 250, () => !fabBtn());
  res.push((a7 ? 'PASS' : 'FAIL') + ' 7-off-y-cerrar-matan-fab');
  window.__T7 = res.join(' | ');
})().catch((e) => { window.__T7 = 'ERR ' + String((e && e.stack) || e); });
