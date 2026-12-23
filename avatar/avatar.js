import * as THREE from 'three';
import { RUOLI, leggiGLB, leggiOBJ, ruoliDaiNomi, costruisci, muoviSopracciglio, ricorda, ricordato, dimentica } from './modello.js';
import { posaDemo } from './demo.js';
import { analizza, pianifica, posaAudio } from './audio.js';

const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm';
const MODELLO = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const MM_PER_UNITA = 125;                          // ipotesi: capelli larghi 0,80 unità = 100 mm
const PERNO = new THREE.Vector3(0, -0.35, -0.05);  // centro di rotazione, vicino alla base del cranio

const $ = id => document.getElementById(id);
const num = id => parseFloat($(id).value);
const stato = t => { $('stato').textContent = t; };

// ---------- overlay per OBS: ?overlay=1&sfondo=00ff00&corsa=…&soglia=…&pieno=…&tau=…&specchio=0 ----------
const REGOLAZIONI = ['scala', 'sens', 'corsa', 'soglia', 'pieno', 'tau', 'occhi', 'sopr', 'soprg', 'ombra', 'ombras', 'ombrad', 'ombrat'];
const query = new URLSearchParams(location.search);
const overlay = query.get('overlay') === '1';
const sfondo = /^[0-9a-f]{6}$/i.test(query.get('sfondo') ?? '') ? '#' + query.get('sfondo') : null;
for (const id of REGOLAZIONI) if (query.has(id) && Number.isFinite(+query.get(id))) $(id).value = query.get(id);
if (query.has('specchio')) $('specchio').checked = query.get('specchio') !== '0';
if (query.has('demo')) $('demo').checked = query.get('demo') !== '0';
// Regolazioni fatte dai comandi dell'overlay (OBS: Interagisci). Valgono per questo link: con un link diverso si riparte dai suoi valori.
const MEMORIA = 'geppetthom-overlay';
let webcamVoluta = true;
if (overlay) try {
  const m = JSON.parse(localStorage.getItem(MEMORIA));
  if (m?.link === location.search) {
    for (const id of REGOLAZIONI) if (Number.isFinite(+m.valori[id])) $(id).value = m.valori[id];
    $('specchio').checked = m.specchio; $('demo').checked = m.demo; webcamVoluta = m.webcam;
  }
} catch { }                                                  // memoria assente o illeggibile: valgono i valori del link
function salvaOverlay() {
  if (overlay) try {
    localStorage.setItem(MEMORIA, JSON.stringify({ link: location.search, valori: Object.fromEntries(REGOLAZIONI.map(id => [id, $(id).value])),
      specchio: $('specchio').checked, demo: $('demo').checked, webcam: webcamVoluta }));
  } catch { }
}
if (overlay) {
  document.documentElement.classList.add('overlay');
  if (sfondo) document.documentElement.style.setProperty('--sfondo', sfondo);
}

// ---------- scena ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
$('vista').append(renderer.domElement);
const scena = new THREE.Scene();
// il canvas resta sempre trasparente: lo sfondo del sito e' nel CSS, cosi' l'ombra si vede anche li'
const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 20);
camera.position.set(0, -0.12, 3.5);
camera.lookAt(0, -0.12, 0);
scena.add(new THREE.HemisphereLight(0xffffff, 0x6b5a50, 1.6));
const luce = new THREE.DirectionalLight(0xffffff, 2.2);
luce.position.set(-1.5, 2, 3);
scena.add(luce);
const testa = new THREE.Group();                   // ruota tutto attorno al PERNO
testa.position.copy(PERNO);
scena.add(testa);

// Ombra lungo il contorno dell'avatar. Sfocatura e distanza sono in % dell'altezza, quindi uguali a ogni dimensione della fonte;
// cade in basso a destra, dalla parte opposta alla luce.
function ombreggia() {
  const h = $('vista').clientHeight / 100, d = num('ombrad') * h * Math.SQRT1_2, t = Math.round(num('ombrat') * 255);
  renderer.domElement.style.filter = num('ombra') > 0
    ? `drop-shadow(${d.toFixed(1)}px ${d.toFixed(1)}px ${(num('ombras') * h).toFixed(1)}px rgb(${t} ${t} ${t} / ${num('ombra')}))` : '';
}
for (const id of ['ombra', 'ombras', 'ombrad', 'ombrat']) $(id).addEventListener('input', ombreggia);

function ridimensiona() {
  const { clientWidth: w, clientHeight: h } = $('vista');
  if (!w || !h) return;
  renderer.setSize(w, h);
  ombreggia();
  camera.aspect = w / h;
  camera.zoom = num('scala');                        // ingrandisce attorno al centro della vista
  camera.updateProjectionMatrix();
}
$('scala').addEventListener('input', ridimensiona);
new ResizeObserver(ridimensiona).observe($('vista'));
ridimensiona();

let modello = null;                                 // vedi modello.js

// ---------- stato del movimento ----------
const misura = { q: new THREE.Quaternion(), jaw: 0, occX: 0, occY: 0, sopr: [0, 0, 0, 0] };   // ultima misura (soggetto, non specchiata)
const neutro = new THREE.Quaternion();                     // inverso della posa neutra
const sguardo0 = { x: 0, y: 0 };                           // sguardo nella posa neutra
let sopr0 = [0, 0, 0, 0];                                  // sopracciglia nella posa neutra: [alza sin., inclina sin., alza des., inclina des.]
const attuale = { q: new THREE.Quaternion(), jaw: 0, occX: 0, occY: 0, sopr: [0, 0, 0, 0] };  // valori smorzati
let attivo = false, voltoVisto = false, daCalibrare = 0;
let agganciato = false;                                    // la webcam comanda solo dopo aver trovato (e in overlay calibrato) il volto
let sorgente = null, passaggio = 0;                        // chi muove l'avatar; passaggio 1 -> 0 ammorbidisce il cambio

const corsaDaJaw = j => THREE.MathUtils.clamp((j - num('soglia')) / (num('pieno') - num('soglia')), 0, 1);

const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
function leggi(risultato) {
  voltoVisto = risultato.faceBlendshapes?.length > 0 && risultato.facialTransformationMatrixes?.length > 0;
  if (!voltoVisto) return false;                           // volto perso: resta l'ultima posa
  const b = Object.fromEntries(risultato.faceBlendshapes[0].categories.map(c => [c.categoryName, c.score]));
  misura.jaw = b.jawOpen;
  // sguardo coniugato, media dei due occhi, da -1 a 1: x > 0 verso la sinistra del soggetto (+X), y > 0 verso l'alto
  misura.occX = (b.eyeLookOutLeft - b.eyeLookInLeft + b.eyeLookInRight - b.eyeLookOutRight) / 2;
  misura.occY = (b.eyeLookUpLeft - b.eyeLookDownLeft + b.eyeLookUpRight - b.eyeLookDownRight) / 2;
  _m.fromArray(risultato.facialTransformationMatrixes[0].data).decompose(_p, misura.q, _s);
  const alza = lato => (b.browInnerUp + b['browOuterUp' + lato]) / 2 - b['browDown' + lato];
  const inclina = lato => b.browInnerUp - b['browOuterUp' + lato] - b['browDown' + lato];   // > 0: estremita' interna piu' alta
  misura.sopr = [alza('Left'), inclina('Left'), alza('Right'), inclina('Right')];
  return true;
}

const _t = new THREE.Quaternion(), _e = new THREE.Euler();
function applica(dt) {
  let jaw, ox, oy, so;
  const suona = parlato && !audio.paused && !audio.ended;
  const ora = suona ? 'audio' : agganciato ? 'webcam' : $('demo').checked ? 'demo' : 'manuale';
  if (ora !== sorgente) { if (sorgente) passaggio = 1; sorgente = ora; }
  passaggio = Math.max(0, passaggio - dt / 1.2);
  const r = THREE.MathUtils.degToRad;
  if (ora === 'audio') {
    const d = posaAudio(parlato, pose, audio.currentTime + num('tau') / 1000, num('sens'));   // anticipo pari allo smorzamento
    _t.setFromEuler(_e.set(r(d.pitch), r(d.yaw), r(d.roll), 'YXZ'));
    jaw = num('soglia') + d.bocca * (num('pieno') - num('soglia')); [ox, oy] = d.occhi; so = d.sopr;
  } else if (ora === 'webcam') {
    _t.copy(misura.q).multiply(neutro);
    if ($('specchio').checked) _t.set(_t.x, -_t.y, -_t.z, _t.w);   // riflessione sul piano sagittale
    jaw = misura.jaw;
    ox = (misura.occX - sguardo0.x) * ($('specchio').checked ? -1 : 1); oy = misura.occY - sguardo0.y;
    so = misura.sopr.map((v, i) => v - sopr0[i]);
    if ($('specchio').checked) so = [so[2], so[3], so[0], so[1]];
  } else if (ora === 'demo') {
    const d = posaDemo(performance.now() / 1000);
    _t.setFromEuler(_e.set(r(d.pitch), r(d.yaw), r(d.roll), 'YXZ'));
    jaw = num('soglia') + d.bocca * (num('pieno') - num('soglia')); [ox, oy] = d.occhi; so = d.sopr;
  } else {
    _t.setFromEuler(_e.set(r(num('pPitch')), r(num('pYaw')), r(num('pRoll')), 'YXZ'));
    jaw = num('pJaw'); ox = num('pOcX'); oy = num('pOcY');
    so = [num('pSoA'), num('pSoI'), num('pSoA'), num('pSoI')];
  }
  const quota = tau => tau > 0 ? 1 - Math.exp(-dt / tau) : 1;
  const a = quota(Math.max(num('tau') / 1000, 0.3 * passaggio));
  attuale.q.slerp(_t, a);
  attuale.jaw += (corsaDaJaw(jaw) - attuale.jaw) * (ora === 'audio' ? quota(num('tau') / 1000) : a);   // con l'audio la bocca non aspetta il passaggio
  testa.quaternion.copy(attuale.q);
  const lim = v => THREE.MathUtils.clamp(v, -1, 1), max = THREE.MathUtils.degToRad(num('occhi'));
  attuale.occX += (lim(ox) - attuale.occX) * a;
  attuale.occY += (lim(oy) - attuale.occY) * a;
  for (const o of modello?.occhi ?? []) o.rotation.set(-attuale.occY * max, attuale.occX * max, 0, 'YXZ');
  $('mOcchi').textContent = [attuale.occX, attuale.occY].map(v => Math.round(v * num('occhi')) + '°').join(' / ');
  const corsa = attuale.jaw * num('corsa');
  for (const m of modello?.mascelle ?? []) m.position.y = -corsa / modello.scala;
  attuale.sopr = attuale.sopr.map((v, i) => v + (THREE.MathUtils.clamp(so[i], -1, 1) - v) * a);
  for (const s of modello?.sopracciglia ?? []) {
    const k = s.lato > 0 ? 0 : 2;
    muoviSopracciglio(s, attuale.sopr[k] * num('sopr'), attuale.sopr[k + 1] * num('soprg'), modello.scala);
  }
  $('mSopr').textContent = [0, 2].map(k => (attuale.sopr[k] * num('sopr') * MM_PER_UNITA).toFixed(1) + ' mm').join(' / ');

  $('mJaw').textContent = jaw.toFixed(2);
  $('mCorsa').textContent = (corsa * MM_PER_UNITA).toFixed(1) + ' mm';
  _e.setFromQuaternion(attuale.q, 'YXZ');
  $('mRot').textContent = [_e.y, _e.x, _e.z].map(v => Math.round(THREE.MathUtils.radToDeg(v)) + '°').join(' / ');
}

// ---------- audio registrato ----------
const audio = $('audio');
let parlato = null, pose = [], indirizzo = null;            // parlato: inviluppo della voce (audio.js)
async function caricaAudio(file) {
  const nuovo = await analizza(file);
  audio.pause(); if (indirizzo) URL.revokeObjectURL(indirizzo);
  parlato = nuovo; pose = pianifica(parlato);
  audio.src = indirizzo = URL.createObjectURL(file); audio.hidden = false;
  $('nomeAudio').textContent = file.name;
}
$('fileAudio').onchange = async e => {
  const file = e.target.files[0]; e.target.value = ''; if (!file) return;
  stato('Analizzo ' + file.name + '…');
  try {
    await caricaAudio(file);
    await ricorda(file, 'audio').catch(() => { });          // disponibile anche nell'overlay aperto da questo browser
    stato('Audio pronto: premi Play.');
  } catch (err) { stato('Audio non caricato: ' + (err.name === 'EncodingError' ? 'formato non leggibile dal browser' : err.message)); }
};
audio.addEventListener('play', () => { if (audio.currentTime < .1) pose = pianifica(parlato); });
audio.addEventListener('ended', () => { if ($('ripeti').checked) { audio.currentTime = 0; audio.play(); } });

// ---------- tracciamento ----------
async function creaLandmarker(runningMode) {
  const { FaceLandmarker, FilesetResolver } = await import('tasks-vision');
  const fileset = await FilesetResolver.forVisionTasks(MP);
  const opzioni = delegate => ({
    baseOptions: { modelAssetPath: MODELLO, delegate }, runningMode, numFaces: 1,
    outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true });
  try { return await FaceLandmarker.createFromOptions(fileset, opzioni('GPU')); }
  catch { return FaceLandmarker.createFromOptions(fileset, opzioni('CPU')); }
}

const video = $('video');
let landmarker, flusso, ultimoTempo = -1, conta = 0, daQuando = 0;

function ferma(messaggio) {
  flusso?.getTracks().forEach(t => t.stop());
  flusso = null; attivo = false; voltoVisto = false; agganciato = false; video.hidden = true;
  $('manuale').disabled = false; $('calibra').disabled = true;
  $('avvia').textContent = 'Avvia webcam'; $('mFps').textContent = '–';
  stato(messaggio);
}
const senzaWebcam = () => $('demo').checked ? 'Movimento automatico attivo.' : 'Prova manuale attiva.';
// In overlay il testo compare solo se non c'e' la demo o, per 6 secondi, se la webcam non parte.
let nascondi;
function avviso(visibile) {
  if (!overlay) return;
  clearTimeout(nascondi);
  document.documentElement.classList.toggle('pronto', !visibile);
  if (visibile) nascondi = setTimeout(() => document.documentElement.classList.add('pronto'), 6000);
}

let riprova;
async function avvia() {
  clearTimeout(riprova);
  if (flusso) return ferma('Webcam ferma. ' + senzaWebcam());
  $('avvia').disabled = true;
  try {
    stato('Carico il tracciamento…');
    landmarker ??= await creaLandmarker('VIDEO');
    stato('Consenti l’uso della webcam.');
    flusso = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: 'user' }, audio: false });
    flusso.getVideoTracks()[0].onended = () => { ferma('Webcam scollegata. ' + senzaWebcam()); riprovaDopo(); };
    video.srcObject = flusso; video.hidden = false; await video.play();
    attivo = true; agganciato = false; daCalibrare = overlay ? 15 : 0; ultimoTempo = -1; conta = 0; daQuando = performance.now();
    $('manuale').disabled = true; $('avvia').textContent = 'Ferma webcam';
    stato('Cerco il volto…');
  } catch (e) {
    ferma(e.name === 'NotAllowedError' ? 'Webcam non consentita dal browser.'
        : e.name === 'NotFoundError' ? 'Nessuna webcam trovata.' : 'Errore: ' + e.message);
    if (e.name !== 'NotFoundError' || !$('demo').checked) avviso(true);   // senza videocamera la demo e' il comportamento previsto
    if (e.name !== 'NotAllowedError') riprovaDopo();
  } finally { $('avvia').disabled = false; }
}
// In overlay nessuno puo' premere il pulsante: se la webcam manca o e' occupata si ritenta da soli.
function riprovaDopo() { if (overlay) { clearTimeout(riprova); riprova = setTimeout(() => { if (!flusso && !$('avvia').disabled) avvia(); }, 10000); } }
$('avvia').onclick = () => { webcamVoluta = !flusso; salvaOverlay(); avvia(); };
const calibra = () => {
  if (!voltoVisto) return;
  neutro.copy(misura.q).invert(); sguardo0.x = misura.occX; sguardo0.y = misura.occY; sopr0 = [...misura.sopr];
};
$('calibra').onclick = calibra;
addEventListener('keydown', e => { if (e.key.toLowerCase() === 'c' && !e.metaKey && !e.ctrlKey) calibra(); });

function traccia(ora) {
  if (!attivo || video.readyState < 2 || video.currentTime === ultimoTempo) return;
  ultimoTempo = video.currentTime;
  leggi(landmarker.detectForVideo(video, ora));
  if (voltoVisto && daCalibrare && --daCalibrare === 0) calibra();   // in overlay: posa neutra dopo 15 rilevamenti
  if (voltoVisto && !daCalibrare) agganciato = true;
  $('calibra').disabled = !voltoVisto;
  stato(voltoVisto ? 'Tracciamento attivo.' : agganciato ? 'Volto non visibile: mantengo l’ultima posa.' : 'Cerco il volto…');
  if (++conta && ora - daQuando > 1000) {
    $('mFps').textContent = Math.round(conta * 1000 / (ora - daQuando)); conta = 0; daQuando = ora;
  }
}

// ---------- interfaccia ----------
for (const i of document.querySelectorAll('input[type=range]')) {
  const scrivi = () => {
    i.parentElement.querySelector('output').textContent =
      'mm' in i.dataset ? (i.value * MM_PER_UNITA).toFixed(1) + ' mm' : i.value;
  };
  i.addEventListener('input', scrivi); scrivi();
}
function linkOverlay() {
  const u = new URL(location.pathname, location.href);
  u.searchParams.set('overlay', '1');
  if ($('sfondo').value) u.searchParams.set('sfondo', $('sfondo').value);
  for (const id of REGOLAZIONI) u.searchParams.set(id, $(id).value);
  u.searchParams.set('specchio', $('specchio').checked ? '1' : '0');
  u.searchParams.set('demo', $('demo').checked ? '1' : '0');
  return u.href;
}
$('apri').onclick = () => {
  if (flusso) ferma('Webcam ferma: la usa l’overlay.');
  open(linkOverlay(), '_blank', 'popup,width=720,height=720');
};
$('copia').onclick = async () => {
  try { await navigator.clipboard.writeText(linkOverlay()); stato('Link overlay copiato.'); }
  catch { prompt('Copia il link:', linkOverlay()); }
};
// Toccare un cursore della prova manuale spegne la demo
for (const i of document.querySelectorAll('#manuale input[type=range]')) i.addEventListener('input', () => { $('demo').checked = false; });
$('demo').onchange = () => stato(senzaWebcam());
// Comandi nell'overlay: un clic sull'avatar li apre e li chiude. Sono parte della pagina, quindi finche' sono aperti si vedono anche in scena.
if (overlay) {
  const comandi = aperti => document.documentElement.classList.toggle('comandi', aperti);
  $('vista').addEventListener('click', () => comandi());
  $('chiudi').onclick = () => comandi(false);
  addEventListener('keydown', e => { if (e.key === 'Escape') comandi(false); });
  $('azzera').onclick = () => { localStorage.removeItem(MEMORIA); location.reload(); };
  for (const tipo of ['input', 'change']) document.querySelector('aside').addEventListener(tipo, salvaOverlay);
  // Le Sorgenti browser di OBS non disegnano le tendine dei menu: qui ogni clic passa alla voce successiva.
  $('ruoli').addEventListener('mousedown', e => {
    const s = e.target.closest('select'); if (!s) return;
    e.preventDefault(); s.selectedIndex = (s.selectedIndex + 1) % s.options.length; s.dispatchEvent(new Event('change', { bubbles: true }));
  });
}
const specchia = () => video.classList.toggle('specchio', $('specchio').checked);
$('specchio').onchange = specchia; specchia();

let prima = performance.now();
function ciclo(ora) {
  const dt = Math.min(Math.max(ora - prima, 0) / 1000, 0.1); prima = ora;
  try { traccia(ora); } catch (e) { ferma('Errore di tracciamento: ' + e.message); }
  applica(dt);
  renderer.render(scena, camera);
}

// ---------- modello ----------
let correnti = null, ruoli = [], nomeFile = null;
function monta() {
  const nuovo = costruisci(correnti, ruoli, PERNO);            // se fallisce resta il modello precedente
  if (modello) {
    testa.remove(modello.gruppo);
    const g = new Set(correnti.map(o => o.geometria));
    modello.gruppo.traverse(m => { if (m.isMesh) { if (!g.has(m.geometry)) m.geometry.dispose(); m.material.dispose(); } });
  }
  modello = nuovo; testa.add(modello.gruppo);
  const manca = ['mascella', 'occhi', 'sopracciglia'].filter(r => !ruoli.includes(r));
  $('nomeModello').textContent = (nomeFile ?? 'Dummy predefinito') + (modello.colori ? '' : ' – senza colori per vertice')
    + (manca.length ? ' – non assegnati: ' + manca.join(', ') : '');
  $('ripristina').hidden = !nomeFile;
}
function mostraRuoli() {
  $('ruoli').replaceChildren(...correnti.map((o, i) => {
    const l = document.createElement('label'), s = document.createElement('select');
    l.textContent = o.nome; s.append(...Object.entries(RUOLI).map(([v, t]) => new Option(t, v, false, v === ruoli[i])));
    s.onchange = () => {
      const prima = [...ruoli];
      if (s.value === 'testa') ruoli = ruoli.map(r => r === 'testa' ? 'fisso' : r);   // una sola testa
      ruoli[i] = s.value;
      try { monta(); salva(); stato('Ruoli aggiornati.'); } catch (e) { ruoli = prima; stato('Ruolo non cambiato: ' + e.message); }
      mostraRuoli();
    };
    l.append(s); return l;
  }));
}
const salva = () => nomeFile && ricorda({ nome: nomeFile, oggetti: correnti, ruoli }).catch(() => stato('Modello caricato, ma il browser non riesce a ricordarlo per l’overlay.'));
async function predefinito() {
  correnti = await leggiGLB('dummy.glb'); ruoli = ruoliDaiNomi(correnti); nomeFile = null; monta(); mostraRuoli();
}
$('file').onchange = async e => {
  const file = [...e.target.files]; e.target.value = '';
  const obj = file.filter(f => /\.obj$/i.test(f.name));
  if (!obj.length) return stato('Scegli almeno un file .obj.');
  const vecchi = [correnti, ruoli, nomeFile];
  stato('Leggo ' + obj.map(f => f.name).join(', ') + '…'); $('file').disabled = true;
  try {
    const letti = await leggiOBJ(file);
    if (!letti.length) throw new Error('nessuna faccia trovata');
    correnti = letti; ruoli = ruoliDaiNomi(letti); nomeFile = obj.map(f => f.name).join(', ');
    monta(); await salva(); stato('Modello caricato. Controlla i ruoli degli oggetti.');
  } catch (err) { [correnti, ruoli, nomeFile] = vecchi; stato('File non caricato: ' + err.message); }
  finally { $('file').disabled = false; mostraRuoli(); }
};
$('ripristina').onclick = async () => { await dimentica().catch(() => { }); await predefinito(); stato('Dummy predefinito ripristinato.'); };

try {
  const m = await ricordato().catch(() => null);
  if (m) { correnti = m.oggetti; ruoli = m.ruoli; nomeFile = m.nome; try { monta(); mostraRuoli(); } catch { await predefinito(); } }
  else await predefinito();
  $('avvia').disabled = false;
  ricordato('audio').then(f => f && caricaAudio(f)).catch(() => { });
  stato('Modello pronto. ' + senzaWebcam());
  if (overlay) { avviso(false); if (webcamVoluta) avvia(); }
} catch (e) { stato('Modello non caricato: ' + e.message); }
renderer.setAnimationLoop(ciclo);

// Per le verifiche dalla console
window.avatar = { THREE, scena, camera, renderer, testa, get modello() { return modello; }, misura, attuale, get sorgente() { return sorgente; }, leggi, applica, creaLandmarker };
