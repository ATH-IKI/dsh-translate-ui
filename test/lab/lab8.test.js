// Escenario 8 (lab8.test.js): escudo de marcas. Dentro de un panel marcado
// (politica full que traduce ingles), un nodo que es EXACTAMENTE una marca
// (Claude/DeepSeek/GitHub) jamas debe traducirse; el resto del ingles si.
// Resultado en window.__T8.
window.__T8 = 'RUNNING';
(async function () {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const res = [];
  if (!window.dshTranslate) { window.__T8 = 'NOAPI'; return; }
  window.dshTranslate.on(); // autonivel: cada ensayo fija SUS condiciones (la maestra puede venir OFF del espejo LS)
  const host = document.createElement('div');
  host.setAttribute('data-dshtr-plugin', 'claude-style');
  host.style.cssText = 'width:480px';
  host.innerHTML = '<button>go</button><div>Follow theme</div><span>Claude</span><span>DeepSeek</span><span>GitHub</span>';
  document.getElementById('stage').appendChild(host);
  const [label, claude, deep, gh] = [...host.querySelectorAll('div,span')];
  let okA = false;
  for (let i = 0; i < 40; i++) { await wait(250); if (label.textContent.indexOf('ZZ') >= 0) { okA = true; break; } }
  res.push((okA ? 'PASS' : 'FAIL') + ' ingles-del-panel-si-traduce["' + label.textContent.slice(0, 24) + '"]');
  await wait(1200);
  const brandsOk = claude.textContent === 'Claude' && deep.textContent === 'DeepSeek' && gh.textContent === 'GitHub';
  res.push((brandsOk ? 'PASS' : 'FAIL') + ' marcas-intactas["' + claude.textContent + '"]["' + deep.textContent + '"]["' + gh.textContent + '"]');
  window.__T8 = res.join(' | ');
})().catch((e) => { window.__T8 = 'ERR ' + String((e && e.stack) || e); });
