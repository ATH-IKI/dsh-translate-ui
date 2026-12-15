// Escenario Claude-Style de ella: panel marcado, ingles+CJK, clic gris, carrera.
// Resultado en window.__T2.
window.__T2 = 'RUNNING';
(async function () {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const res = [];
  if (!window.dshTranslate) { window.__T2 = 'NOAPI'; return; }
  const stage = document.getElementById('stage');
  const host = document.createElement('div');
  host.setAttribute('data-dshtr-plugin', 'claude-style');
  const en = document.createElement('div');
  en.textContent = 'Theme style';
  const zh = document.createElement('div');
  zh.textContent = '表情包图库管理工具';
  host.appendChild(en);
  host.appendChild(zh);
  stage.appendChild(host);
  const enO = 'Theme style';
  const enT = 'Estilo del tema';
  const zhO = '表情包图库管理工具';
  const zhT = 'Galeria de stickers';
  let ok1 = false;
  for (let i = 0; i < 48; i++) { await wait(250); if (en.textContent === enT && zh.textContent === zhT) { ok1 = true; break; } }
  res.push((ok1 ? 'PASS' : 'FAIL') + ' full-traduce-EN-y-CJK["' + en.textContent + '"]["' + zh.textContent.slice(0, 10) + '"]');
  if (!ok1) { window.__T2 = res.join(' | '); return; }
  await wait(1200); // ventana del asesino de memos
  window.dshTranslate.plugin('claude-style', 'off'); // EL clic gris
  let ok2 = false;
  for (let i = 0; i < 16; i++) { await wait(250); if (en.textContent === enO && zh.textContent === zhO) { ok2 = true; break; } }
  res.push((ok2 ? 'PASS' : 'FAIL') + ' OFF-restaura-ambos["' + en.textContent + '"]["' + zh.textContent.slice(0, 12) + '"]');
  window.dshTranslate.plugin('claude-style', 'on'); // carrera azul→gris
  await wait(60);
  window.dshTranslate.plugin('claude-style', 'off');
  await wait(2500);
  const ok3 = en.textContent === enO && zh.textContent === zhO;
  res.push((ok3 ? 'PASS' : 'FAIL') + ' ON-rapido-OFF-sin-zombie["' + en.textContent + '"]["' + zh.textContent.slice(0, 12) + '"]');
  window.__T2 = res.join(' | ');
})().catch((e) => { window.__T2 = 'ERR ' + String((e && e.stack) || e); });
