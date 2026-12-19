import * as THREE from 'three';
import { OrbitControls } from '../vendor/OrbitControls.js';
import { DEFAULTS, partStats } from './core.js';
import { buildGuide } from './guide.js';

const $ = (id) => document.getElementById(id);
const LAB = {
  headWidth: 'Larghezza testa (mm)', wall: 'Spessore parete (mm)', pitch: 'Voxel guscio (0 = auto)', cutZ: 'Taglio calotta z (mm)',
  stroke: 'Corsa mandibola (mm)', rodZ: 'Posizione z asta (auto)', rodR: 'Raggio asta', holeR: 'Raggio foro asta', slack: 'Lasco corda (mm)',
  pulleyUp: 'Puleggia sopra palato', pulleyDz: 'Puleggia dz da asta', capocordaUp: 'Capocorda sopra palato',
  neckZ: 'z asse collo (auto)', neckUp: 'Attacco collo sopra palato', neckR: 'Raggio asta collo', neckBore: 'Raggio foro collo', neckLen: 'Lunghezza asta (mm)',
  handleLen: 'Lunghezza manico', handleR: 'Raggio manico', handleBoreR: 'Raggio sede manico',
  ringIn: 'Anello raggio interno', ringOut: 'Anello raggio esterno', ringH: 'Anello spessore', ringX: 'Anello distanza x', ringDrop: 'Anello sotto l\'uscita',
  cordHole: 'Raggio foro corda', checkSamples: 'Campioni controlli',
};
const KEYS = Object.keys(LAB);
const box = $('params');
for (const k of KEYS) {
  const l = document.createElement('label'); l.textContent = LAB[k];
  const i = document.createElement('input'); i.type = 'number'; i.step = 'any'; i.id = 'p_' + k;
  if (DEFAULTS[k] !== null) i.value = DEFAULTS[k]; else i.placeholder = 'auto';
  l.appendChild(i); box.appendChild(l);
}
const readCfg = () => { const c = {}; for (const k of KEYS) { const v = $('p_' + k).value; c[k] = v === '' ? null : +v; } c.headObject = $('headObject').value || null; c.jawObject = $('jawObject').value || null; return c; };
const writeCfg = (c) => { for (const k of KEYS) if (k in c) $('p_' + k).value = c[k] ?? ''; };
$('cfgSave').onclick = () => download(new Blob([JSON.stringify(readCfg(), null, 2)], { type: 'application/json' }), 'gepetthom_config.json');
$('cfgLoad').onchange = async (e) => { const f = e.target.files[0]; if (f) writeCfg(JSON.parse(await f.text())); };
function download(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }

const log = (s) => { const p = $('log'); p.textContent += s + '\n'; p.scrollTop = p.scrollHeight; };
const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
let lastZip = null, parts = null, res = null;
worker.onmessage = (e) => {
  const m = e.data;
  if (m.type === 'ready') log('motore pronto');
  else if (m.type === 'log') log(m.text);
  else if (m.type === 'progress') { $('prog').hidden = false; $('prog').value = m.p; }
  else if (m.type === 'loaded') {
    for (const id of ['headObject', 'jawObject']) $(id).innerHTML = '';
    const vol = (o) => (o.bounds.max[0] - o.bounds.min[0]) * (o.bounds.max[1] - o.bounds.min[1]) * (o.bounds.max[2] - o.bounds.min[2]);
    const sorted = [...m.objects].sort((a, b) => vol(b) - vol(a));
    for (const o of m.objects) for (const id of ['headObject', 'jawObject']) { const op = document.createElement('option'); op.value = o.name; op.textContent = `${o.name} (${o.tris} tri)`; $(id).appendChild(op); }
    $('headObject').value = sorted[0].name; $('jawObject').value = sorted[sorted.length - 1].name;
    $('objs').hidden = false; $('go').disabled = m.objects.length < 2;
    $('objinfo').textContent = m.objects.length < 2 ? 'Servono almeno due oggetti: testa e mandibola.' : 'Ho scelto testa = oggetto piu\' grande, mandibola = piu\' piccolo: controlla e cambia se serve.';
    log('oggetti: ' + m.objects.map(o => o.name).join(', '));
  } else if (m.type === 'done') { $('go').disabled = false; $('prog').hidden = true; lastZip = m.zip; show(m); }
  else if (m.type === 'error') { $('go').disabled = false; $('prog').hidden = true; log('ERRORE: ' + m.text); }
};
$('file').onchange = (e) => { const files = [...e.target.files]; if (!files.length) return; $('log').textContent = ''; log('carico ' + files.map(f => f.name).join(', ') + ' ...'); worker.postMessage({ type: 'load', files }); };
$('go').onclick = () => { $('go').disabled = true; $('out').hidden = true; log('--- generazione ---'); worker.postMessage({ type: 'build', cfg: readCfg() }); };
$('guide').onclick = () => {
  if (!res) return; const wasRing = +$('ringS').value, sect = $('sect').checked;
  const shot = (pos, tgt, ring, section, cap) => {
    $('sect').checked = section; $('sect').onchange({ target: $('sect') }); applyRing(ring);
    const w = 900, h = 1000; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix();
    cam.position.set(...pos); ctl.target.set(...tgt); ctl.update(); renderer.render(scene, cam);
    return { data: Uint8Array.from(atob(renderer.domElement.toDataURL('image/jpeg', 0.85).split(',')[1]), c => c.charCodeAt(0)), w, h, caption: cap };
  };
  const tr = res.report.numbers.ringTravel;
  const imgs = [shot([330, -20, 330], [0, -110, 20], 0, false, 'Il pupazzo (bocca chiusa).'), shot([330, -20, 330], [0, -110, 20], tr, false, 'Bocca aperta con l\'anello a fine corsa.'), shot([420, -110, 0], [0, -110, 20], tr, true, 'Sezione a x = 0: asta, puleggia e percorso del filo.')];
  // ripristino vista
  $('sect').checked = sect; $('sect').onchange({ target: $('sect') }); applyRing(wasRing); resize();
  const stats = {}; for (const [k, p] of Object.entries(res.parts)) stats[k] = partStats(p.pos, p.tri);
  const pdf = buildGuide({ report: res.report, anchors: res.anchors, cfg: { ...DEFAULTS, ...cleanCfg(readCfg()) }, stats, images: imgs });
  download(new Blob([pdf], { type: 'application/pdf' }), 'gepetthom_guida.pdf');
};
const cleanCfg = (c) => Object.fromEntries(Object.entries(c).filter(([, v]) => v !== null));
$('dl').onclick = () => lastZip && download(new Blob([lastZip], { type: 'application/zip' }), 'gepetthom_pupazzo.zip');

// ------------------------------------------------------------ viewer
const view = $('view');
const renderer = new THREE.WebGLRenderer({ antialias: true }); renderer.setPixelRatio(devicePixelRatio); view.appendChild(renderer.domElement);
renderer.localClippingEnabled = true;
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x0c0e11);
const cam = new THREE.PerspectiveCamera(35, 1, 1, 5000); cam.position.set(420, 60, 380);
const ctl = new OrbitControls(cam, renderer.domElement); ctl.target.set(0, -90, 20);
scene.add(new THREE.HemisphereLight(0xffffff, 0x333344, 1.1)); const dl = new THREE.DirectionalLight(0xffffff, 1.4); dl.position.set(200, 300, 400); scene.add(dl);
const clip = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 0);
const COL = { head: 0xd8b48a, cap: 0xc9a273, jaw: 0xe0b98f, handle: 0x7a8a6a, ring: 0xc65d4f, pulley: 0x333333, capocorda: 0x555555, rod: 0x999999 };
const groups = { fixed: new THREE.Group(), jaw: new THREE.Group(), ring: new THREE.Group() }; Object.values(groups).forEach(g => scene.add(g));
const mats = [];
function resize() { const w = view.clientWidth, h = view.clientHeight; renderer.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();
(function loop() { requestAnimationFrame(loop); ctl.update(); renderer.render(scene, cam); })();

function show(m) {
  res = m; parts = m.parts;
  for (const g of Object.values(groups)) g.clear(); mats.length = 0;
  const grp = { head: 'fixed', cap: 'fixed', handle: 'fixed', pulley: 'fixed', jaw: 'jaw', capocorda: 'jaw', rod: 'jaw', ring: 'ring' };
  for (const [n, p] of Object.entries(parts)) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p.pos, 3)); g.setIndex(new THREE.BufferAttribute(p.tri, 1)); g.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ color: COL[n], roughness: .75, metalness: 0, side: THREE.DoubleSide, clippingPlanes: [] }); mats.push(mat);
    groups[grp[n]].add(new THREE.Mesh(g, mat));
  }
  const r = m.report.numbers; $('ringS').max = r.ringTravel; $('ringS').value = 0; applyRing(0);
  $('vctrl').hidden = false; $('out').hidden = false;
  const tb = ['<table>'];
  tb.push(...Object.entries(r.anchors).map(([k, v]) => `<tr><td>ancora ${k}</td><td>${v}</td></tr>`));
  tb.push(`<tr><td>corsa anello / mandibola</td><td>${r.ringTravel} / ${r.jawStroke} mm</td></tr>`);
  for (const c of m.report.checks) tb.push(`<tr><td>${c.name}</td><td class="${c.ok ? 'ok' : 'no'}">${c.mm3} mm³ ${c.ok ? 'OK' : 'DA CONTROLLARE'}</td></tr>`);
  tb.push('</table>'); if (m.report.warnings.length) tb.push('<p class="no">' + m.report.warnings.join('<br>') + '</p>');
  $('rep').innerHTML = tb.join('');
}
function applyRing(s) {
  const r = res.report.numbers; const jaw = Math.min(r.jawStroke, Math.max(0, r.ringJawRatio * s + r.ringJawOffset));
  groups.ring.position.y = -s; groups.jaw.position.y = -jaw;
}
$('ringS').oninput = (e) => res && applyRing(+e.target.value);
$('sect').onchange = (e) => mats.forEach(m => { m.clippingPlanes = e.target.checked ? [clip] : []; m.needsUpdate = true; });
$('wire').onchange = (e) => mats.forEach(m => { m.wireframe = e.target.checked; });
