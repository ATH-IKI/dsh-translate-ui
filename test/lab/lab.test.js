// Test E2E del asesino de memos. Resultado en window.__T.
window.__T = 'RUNNING';
(async function () {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const res = [];
  if (window.__bootError) { window.__T = 'BOOTFAIL ' + window.__bootError; return; }
  if (!window.dshTranslate) { window.__T = 'NOAPI'; return; }
  const stage = document.getElementById('stage');
  const div = document.createElement('div');
  div.id = 't1';
  div.textContent = '表情包图库管理工具';
  stage.appendChild(div);
  const orig = div.textContent;
  let translated = false;
  for (let i = 0; i < 48; i++) { await wait(250); if (div.textContent !== orig) { translated = true; break; } }
  res.push((translated ? 'PASS' : 'FAIL') + ' translate(cjk→es)="' + div.textContent.slice(0, 24) + '"');
  if (!translated) { window.__T = res.join(' | '); return; }
  const out = div.textContent;
  await wait(1200); // ventana de microtasks donde el asesino actuaba
  div.firstChild.nodeValue = orig; // React restaura el original
  let re = false;
  for (let i = 0; i < 16; i++) { await wait(250); if (div.textContent === out) { re = true; break; } }
  res.push((re ? 'PASS' : 'FAIL') + ' re-render-reaplica');
  window.dshTranslate.off(); // THE test: OFF debe restaurar el chino
  let back = false;
  for (let i = 0; i < 16; i++) { await wait(250); if (div.textContent === orig) { back = true; break; } }
  res.push((back ? 'PASS' : 'FAIL') + ' OFF-restaura="' + div.textContent.slice(0, 24) + '"');
  window.dshTranslate.on();
  let re2 = false;
  for (let i = 0; i < 48; i++) { await wait(250); if (div.textContent === out) { re2 = true; break; } }
  res.push((re2 ? 'PASS' : 'FAIL') + ' ON-retraduce');
  window.__T = res.join(' | ');
})().catch((e) => { window.__T = 'ERR ' + String((e && e.stack) || e); });
