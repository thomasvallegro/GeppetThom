// Modello dell'avatar: lettura (GLB predefinito oppure OBJ), ruoli degli oggetti, perni di mascella, occhi e sopracciglia.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export const RUOLI = { testa: 'Testa', mascella: 'Mascella', occhi: 'Occhi', sopracciglia: 'Sopracciglia', fisso: 'Fisso (capelli, altro)', nascosto: 'Nascosto' };

// Ingombro della testa di Dummy: ogni modello viene portato a questa altezza e a questo centro (Y su, volto verso +Z).
const ALTEZZA = 1.3167, CENTRO = new THREE.Vector3(0, -0.17, 0.082);

// ---------- lettura ----------
export async function leggiGLB(url) {
  const { scene } = await new GLTFLoader().loadAsync(url);
  scene.updateMatrixWorld(true);
  const oggetti = [];
  scene.traverse(m => {
    if (!m.isMesh) return;
    const g = m.geometry.clone().applyMatrix4(m.matrixWorld);
    oggetti.push({ nome: m.name, geometria: g });
  });
  return oggetti;
}
export function leggiOBJ(file) {
  return new Promise((ok, no) => {
    const w = new Worker(new URL('./obj-worker.js', import.meta.url), { type: 'module' });
    w.onmessage = e => { w.terminate(); e.data.errore ? no(new Error(e.data.errore)) : ok(e.data.oggetti); };
    w.onerror = e => { w.terminate(); no(new Error(e.message || 'lettura del file non riuscita')); };
    w.postMessage([...file]);
  });
}
function geometriaDi(o) {
  if (o.geometria) return o.geometria;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(o.pos, 3));
  g.setIndex(new THREE.BufferAttribute(o.idx, 1));
  if (o.col) g.setAttribute('color', new THREE.BufferAttribute(o.col, 3));
  g.computeVertexNormals();
  return g;
}

// ---------- ruoli ----------
export function ruoliDaiNomi(oggetti) {
  const r = oggetti.map(({ nome }) =>
    /sopracc|brow/i.test(nome) ? 'sopracciglia' : /occhi|eye/i.test(nome) ? 'occhi' :
    /mascell|mandib|jaw/i.test(nome) ? 'mascella' : /testa|head/i.test(nome) ? 'testa' : 'fisso');
  if (!r.includes('testa')) {                                 // nessun nome utile: la testa e' l'oggetto piu' ingombrante
    const vol = oggetti.map((o, i) => { if (r[i] !== 'fisso') return -1; const s = ingombro(geometriaDi(o)).getSize(new THREE.Vector3()); return s.x * s.y * s.z; });
    const i = vol.indexOf(Math.max(...vol)); if (vol[i] > 0) r[i] = 'testa';
  }
  return r;
}
const ingombro = g => { g.computeBoundingBox(); return g.boundingBox.clone(); };

// Divide una geometria in parte sinistra (+X) e destra (-X) del soggetto, per triangolo; se sta tutta da un lato resta intera.
function perLato(g, x0) {
  const b = ingombro(g);
  if (b.min.x >= x0 || b.max.x <= x0) return [g];
  if (!g.index) return [g];
  const p = g.attributes.position, idx = g.index.array, lati = [[], []];
  for (let i = 0; i < idx.length; i += 3) {
    const x = (p.getX(idx[i]) + p.getX(idx[i + 1]) + p.getX(idx[i + 2])) / 3;
    lati[x > x0 ? 0 : 1].push(idx[i], idx[i + 1], idx[i + 2]);
  }
  return lati.filter(l => l.length).map(l => {
    const mappa = new Map(), n = new THREE.BufferGeometry(), nuovi = l.map(v => mappa.get(v) ?? (mappa.set(v, mappa.size), mappa.size - 1));
    for (const [nome, a] of Object.entries(g.attributes)) {
      const arr = new Float32Array(mappa.size * a.itemSize);
      for (const [v, k] of mappa) for (let c = 0; c < a.itemSize; c++) arr[k * a.itemSize + c] = a.getComponent(v, c);
      n.setAttribute(nome, new THREE.BufferAttribute(arr, a.itemSize));
    }
    n.setIndex(nuovi);
    return n;
  });
}

// Profondita' (z massima) della superficie della testa nei punti (x, y): serve a far scorrere le sopracciglia sulla fronte.
function superficie(g, punti) {
  const p = g.attributes.position.array, s = g.attributes.position.itemSize, idx = g.index.array, z = punti.map(() => -Infinity);
  const x0 = Math.min(...punti.map(q => q[0])), x1 = Math.max(...punti.map(q => q[0])), y0 = Math.min(...punti.map(q => q[1])), y1 = Math.max(...punti.map(q => q[1]));
  for (let i = 0; i < idx.length; i += 3) {
    const a = s * idx[i], b = s * idx[i + 1], c = s * idx[i + 2];
    const ax = p[a], ay = p[a + 1], bx = p[b], by = p[b + 1], cx = p[c], cy = p[c + 1];
    if (Math.max(ax, bx, cx) < x0 || Math.min(ax, bx, cx) > x1 || Math.max(ay, by, cy) < y0 || Math.min(ay, by, cy) > y1) continue;
    const d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy); if (Math.abs(d) < 1e-14) continue;
    punti.forEach(([x, y], k) => {
      const u = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / d, v = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / d;
      if (u >= 0 && v >= 0 && u + v <= 1) z[k] = Math.max(z[k], u * p[a + 2] + v * p[b + 2] + (1 - u - v) * p[c + 2]);
    });
  }
  return z;
}

// ---------- costruzione ----------
const PASSI = 8, CORSA_SOPR = 0.12;                            // tabella della fronte: +-0,12 unita' in 17 quote
export function costruisci(oggetti, ruoli, perno) {
  const iTesta = ruoli.indexOf('testa');
  if (iTesta < 0) throw new Error('assegna il ruolo Testa a un oggetto');
  const geo = oggetti.map(geometriaDi), bt = ingombro(geo[iTesta]);
  const centro = bt.getCenter(new THREE.Vector3()), scala = ALTEZZA / (bt.max.y - bt.min.y);
  if (!Number.isFinite(scala)) throw new Error('la testa non ha altezza');
  const gruppo = new THREE.Group();
  gruppo.scale.setScalar(scala);
  gruppo.position.copy(CENTRO).addScaledVector(centro, -scala).sub(perno);
  const m = { gruppo, scala, mascelle: [], occhi: [], sopracciglia: [], colori: oggetti.some((o, i) => geo[i].attributes.color) };

  oggetti.forEach((o, i) => {
    const ruolo = ruoli[i]; if (ruolo === 'nascosto') return;
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0, vertexColors: !!geo[i].attributes.color });
    if (!geo[i].attributes.color) o.kd ? mat.color.setRGB(...o.kd) : mat.color.setScalar(0.8);
    const pezzi = ruolo === 'occhi' || ruolo === 'sopracciglia' ? perLato(geo[i], centro.x) : [geo[i]];
    for (const g of pezzi) {
      const mesh = new THREE.Mesh(g, mat), b = ingombro(g), c = b.getCenter(new THREE.Vector3());
      const p = new THREE.Group(); p.name = o.nome;
      if (ruolo === 'mascella') { p.add(mesh); m.mascelle.push(p); }
      else if (ruolo === 'occhi' || ruolo === 'sopracciglia') {
        p.position.copy(c); mesh.position.copy(c).negate(); p.add(mesh);
        if (ruolo === 'occhi') m.occhi.push(p);
        else m.sopracciglia.push({ perno: p, base: c, lato: c.x >= centro.x ? 1 : -1, fronte: tabellaFronte(geo[iTesta], b, c, scala) });
      } else p.add(mesh);
      gruppo.add(p);
    }
  });
  return m;
}
function tabellaFronte(testa, b, c, scala) {
  const xs = [0.15, 0.5, 0.85].map(t => b.min.x + t * (b.max.x - b.min.x)), punti = [];
  for (let k = -PASSI; k <= PASSI; k++) for (const x of xs) punti.push([x, c.y + k / PASSI * CORSA_SOPR / scala]);
  if (!testa.index) return null;
  const z = superficie(testa, punti), base = xs.map((_, j) => z[PASSI * xs.length + j]);
  const t = [];                                                // avanzamento che evita di affondare in ognuno dei tre punti
  for (let r = 0; r <= 2 * PASSI; r++) { const d = xs.map((_, j) => z[r * xs.length + j] - base[j]).filter(Number.isFinite); t.push(d.length ? Math.max(...d) : 0); }
  return t;
}
// alza: spostamento verticale in unita' della pagina; gradi: inclinazione, positiva = estremita' interna piu' alta
export function muoviSopracciglio(s, alza, gradi, scala) {
  const q = THREE.MathUtils.clamp(alza / CORSA_SOPR, -1, 1) * PASSI + PASSI, i = Math.min(Math.floor(q), 2 * PASSI - 1), f = q - i;
  const dz = s.fronte ? s.fronte[i] * (1 - f) + s.fronte[i + 1] * f : 0;
  s.perno.position.set(s.base.x, s.base.y + alza / scala, s.base.z + dz);
  s.perno.rotation.z = -s.lato * THREE.MathUtils.degToRad(gradi);
}

// ---------- memoria del browser (il modello resta su questo computer, disponibile anche per l'overlay) ----------
const apriDB = () => new Promise((ok, no) => {
  const r = indexedDB.open('geppetthom-avatar', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('modello');
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
async function db(modo, azione) {
  const d = await apriDB();
  try { return await new Promise((ok, no) => { const t = d.transaction('modello', modo), r = azione(t.objectStore('modello')); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error); }); }
  finally { d.close(); }
}
export const ricorda = (dati, chiave = 'corrente') => db('readwrite', s => s.put(dati, chiave));
export const ricordato = (chiave = 'corrente') => db('readonly', s => s.get(chiave));
export const dimentica = () => db('readwrite', s => s.delete('corrente'));
