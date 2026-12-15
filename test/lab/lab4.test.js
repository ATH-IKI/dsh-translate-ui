// Escenario 4 (lab4.test.js): tormenta de mutaciones estilo chat en streaming.
// Un nodo muta cada 100ms mientras una frase nueva espera traduccion. Con el
// debounce puro, el barrido se re-programa eternamente y NADA se traduce
// mientras dure la tormenta (v0.4.2 FAIL; v0.4.3 antidepresion PASS).
// Resultado en window.__T4.
window.__T4 = 'RUNNING';
(async function () {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const res = [];
  if (!window.dshTranslate) { window.__T4 = 'NOAPI'; return; }
  await wait(1200); // deja asentarse el arranque
  const stage = document.getElementById('stage');
  const storm = document.createElement('div');
  stage.appendChild(storm);
  const target = document.createElement('div');
  target.setAttribute('data-dshtr-plugin', 'claude-style'); // host marked: latin solo se traduce con politica full
  target.textContent = 'Theme style';
  stage.appendChild(target);
  const iv = setInterval(() => {
    const d = document.createElement('span');
    d.textContent = 'x' + Date.now();
    storm.appendChild(d);
    if (storm.children.length > 40) storm.removeChild(storm.firstChild);
  }, 100);
  let landed = false;
  for (let i = 0; i < 10; i++) {
    await wait(250);
    if (target.textContent.indexOf('Estilo') >= 0) { landed = true; break; }
  }
  res.push((landed ? 'PASS' : 'FAIL') + ' traduccion-en-tormenta["' + target.textContent.slice(0, 20) + '"]');
  clearInterval(iv);
  storm.remove();
  let finalOk = landed;
  if (!finalOk) {
    for (let i = 0; i < 10; i++) {
      await wait(250);
      if (target.textContent.indexOf('Estilo') >= 0) { finalOk = true; break; }
    }
  }
  res.push((finalOk ? 'PASS' : 'FAIL') + ' aterriza-al-cesar-la-tormenta["' + target.textContent.slice(0, 20) + '"]');
  window.__T4 = res.join(' | ');
})().catch((e) => { window.__T4 = 'ERR ' + String((e && e.stack) || e); });
