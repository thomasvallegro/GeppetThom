// GeppetThom core: da una scultura (testa + mandibola) a un pupazzo "a corda" con mandibola mobile.
// Funziona identico in browser (Web Worker) e in Node. Unita': mm. Frame di lavoro: Y su, il volto guarda +Z, X laterale.
import { hollowShell } from './shell.js';

export const DEFAULTS = {
  // --- ingresso ---
  headObject: null,        // nome oggetto OBJ della testa (null = il piu' grande)
  jawObject: null,         // nome oggetto OBJ della mandibola (null = il piu' piccolo)
  headWidth: 100,          // larghezza testa (asse X) dopo la scala, mm
  // --- guscio ---
  wall: 2.4,               // spessore parete, mm
  pitch: 0,                // 0 = automatico (voxel del guscio)
  cutZ: -15,               // la calotta posteriore e' tutto cio' che sta dietro z=cutZ
  // --- mandibola e meccanismo a corda ---
  stroke: 20.78,           // corsa verticale della mandibola
  rodZ: null,              // posizione z dell'asta (null = rilevata dalla mandibola)
  rodR: 0.875,             // raggio asta (filamento 1.75)
  holeR: 1.0,              // raggio foro asta nella mandibola e nel palato
  slack: 8,                // lasco di corda prima che la bocca inizi ad aprirsi
  pulleyUp: 6.6,           // quota puleggia sopra il palato
  pulleyDz: -9,            // z puleggia rispetto all'asta
  capocordaUp: 37.1,       // quota capocorda sopra il palato
  // --- collo, manico, anello ---
  neckZ: null,             // z dell'asse del collo (null = 35.4% della profondita' della testa)
  neckUp: 24.6,            // quota di attacco del collo sopra il palato
  neckR: 10, neckBore: 7.5, neckLen: 250,
  handleLen: 110, handleR: 14.5, handleBoreR: 10.3,
  ringIn: 10, ringOut: 13.2, ringH: 3.2, ringX: 30, ringDrop: 17.5,
  cordHole: 1.5,
  checkSamples: 4,         // campioni lungo la corsa per i controlli di collisione
};

// ------------------------------------------------------------------ utilita' mesh
export function meshBounds(pos) {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) {
    const v = pos[i + k]; if (v < mn[k]) mn[k] = v; if (v > mx[k]) mx[k] = v;
  }
  return { min: mn, max: mx };
}

// Riconosce gli oggetti di un OBJ (righe "o") e triangola le facce (fan). Restituisce {name, pos, tri}.
export function parseOBJ(text) {
  const V = []; const objs = []; let cur = null;
  const lines = text.split('\n');
  for (const l of lines) {
    const c = l.charCodeAt(0);
    if (c === 118 && l.charCodeAt(1) === 32) { // "v "
      const p = l.trim().split(/\s+/); V.push(+p[1], +p[2], +p[3]);
    } else if (c === 111 && l.charCodeAt(1) === 32) { // "o "
      cur = { name: l.slice(2).trim(), f: [] }; objs.push(cur);
    } else if (c === 102 && l.charCodeAt(1) === 32) { // "f "
      if (!cur) { cur = { name: 'oggetto', f: [] }; objs.push(cur); }
      const p = l.trim().split(/\s+/); const idx = [];
      for (let i = 1; i < p.length; i++) { let n = parseInt(p[i], 10); if (n < 0) n = V.length / 3 + n + 1; idx.push(n - 1); }
      for (let i = 1; i + 1 < idx.length; i++) cur.f.push(idx[0], idx[i], idx[i + 1]);
    }
  }
  return objs.map(o => compact(o.name, V, o.f));
}
function compact(name, V, f) {
  const map = new Map(); const pos = []; const tri = new Uint32Array(f.length);
  for (let i = 0; i < f.length; i++) {
    const v = f[i]; let id = map.get(v);
    if (id === undefined) { id = pos.length / 3; map.set(v, id); pos.push(V[3 * v], V[3 * v + 1], V[3 * v + 2]); }
    tri[i] = id;
  }
  return { name, pos: new Float32Array(pos), tri };
}

export function parseSTL(buf) {
  const dv = new DataView(buf); const n = dv.getUint32(80, true);
  const isBinary = 84 + n * 50 === buf.byteLength;
  const map = new Map(); const pos = []; const tri = new Uint32Array(isBinary ? n * 3 : 0);
  if (!isBinary) {
    const txt = new TextDecoder().decode(buf); const re = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/g; const t = []; let m;
    while ((m = re.exec(txt))) { const key = m[1] + ',' + m[2] + ',' + m[3]; let id = map.get(key); if (id === undefined) { id = pos.length / 3; map.set(key, id); pos.push(+m[1], +m[2], +m[3]); } t.push(id); }
    return { name: 'stl', pos: new Float32Array(pos), tri: Uint32Array.from(t) };
  }
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) {
    const o = 84 + i * 50 + 12 + k * 12; const x = dv.getFloat32(o, true), y = dv.getFloat32(o + 4, true), z = dv.getFloat32(o + 8, true);
    const key = x + ',' + y + ',' + z; let id = map.get(key);
    if (id === undefined) { id = pos.length / 3; map.set(key, id); pos.push(x, y, z); }
    tri[i * 3 + k] = id;
  }
  return { name: 'stl', pos: new Float32Array(pos), tri };
}

export function writeSTL(pos, tri, transform) {
  const n = tri.length / 3; const buf = new ArrayBuffer(84 + n * 50); const dv = new DataView(buf);
  dv.setUint32(80, n, true);
  const P = (i) => { const x = pos[3 * i], y = pos[3 * i + 1], z = pos[3 * i + 2]; return transform ? transform(x, y, z) : [x, y, z]; };
  for (let i = 0; i < n; i++) {
    const a = P(tri[3 * i]), b = P(tri[3 * i + 1]), c = P(tri[3 * i + 2]);
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1;
    const o = 84 + i * 50; dv.setFloat32(o, nx / l, true); dv.setFloat32(o + 4, ny / l, true); dv.setFloat32(o + 8, nz / l, true);
    [a, b, c].forEach((p, k) => { dv.setFloat32(o + 12 + 12 * k, p[0], true); dv.setFloat32(o + 16 + 12 * k, p[1], true); dv.setFloat32(o + 20 + 12 * k, p[2], true); });
  }
  return new Uint8Array(buf);
}

// ------------------------------------------------------------------ primitive manifold
export function makeKit(wasm) {
  const { Manifold, Mesh } = wasm;
  const SEG = 40;
  const box = (x0, x1, y0, y1, z0, z1) => Manifold.cube([x1 - x0, y1 - y0, z1 - z0], false).translate([x0, y0, z0]);
  const cylY = (x, z, y0, y1, r) => Manifold.cylinder(y1 - y0, r, r, SEG, false).rotate([-90, 0, 0]).translate([x, y0, z]);
  const cylX = (y, z, x0, x1, r) => Manifold.cylinder(x1 - x0, r, r, SEG, false).rotate([0, 90, 0]).translate([x0, y, z]);
  const cylZ = (x, y, z0, z1, r) => Manifold.cylinder(z1 - z0, r, r, SEG, false).translate([x, y, z0]);
  const union = (a) => Manifold.union(a);
  const diff = (a, ...bs) => bs.reduce((m, b) => m.subtract(b), a);
  const inter = (a, b) => a.intersect(b);
  const fromMesh = (pos, tri) => {
    let m = new Manifold(new Mesh({ numProp: 3, vertProperties: Float32Array.from(pos), triVerts: Uint32Array.from(tri) }));
    return m;
  };
  function extract(me) { const n = me.vertProperties.length / me.numProp; const o = new Float32Array(n * 3); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) o[3 * i + k] = me.vertProperties[i * me.numProp + k]; return o; }
  const out = (m) => { const me = m.getMesh(); return { pos: extract(me), tri: Uint32Array.from(me.triVerts) }; };
  const vol = (m) => m.volume();
  const t = (m, d) => m.translate(d);
  return { Manifold, box, cylX, cylY, cylZ, union, diff, inter, fromMesh, out, vol, t };
}

function fix(pos, tri, K) {
  // prova a creare un solido; se il volume e' negativo inverte l'orientamento
  let m = K.fromMesh(pos, tri);
  if (m.volume() < 0) { const t2 = Uint32Array.from(tri); for (let i = 0; i < t2.length; i += 3) { const a = t2[i + 1]; t2[i + 1] = t2[i + 2]; t2[i + 2] = a; } m = K.fromMesh(pos, t2); }
  return m;
}

const X0 = 0.0137; // evita di cadere esattamente su spigoli simmetrici
function rayHitsY(mesh, x, z, y0 = -1e4) { // quote y delle intersezioni di una retta verticale (x,z), ordinate
  const { pos, tri } = mesh; const hits = [];
  for (let i = 0; i < tri.length; i += 3) {
    const a = 3 * tri[i], b = 3 * tri[i + 1], c = 3 * tri[i + 2];
    const ax = pos[a] - x, az = pos[a + 2] - z, bx = pos[b] - x, bz = pos[b + 2] - z, cx = pos[c] - x, cz = pos[c + 2] - z;
    const d1 = ax * bz - az * bx, d2 = bx * cz - bz * cx, d3 = cx * az - cz * ax;
    if ((d1 >= 0 && d2 >= 0 && d3 >= 0) || (d1 <= 0 && d2 <= 0 && d3 <= 0)) {
      const s = d1 + d2 + d3; if (Math.abs(s) < 1e-12) continue;
      const y = (d2 * pos[a + 1] + d3 * pos[b + 1] + d1 * pos[c + 1]) / s; hits.push(y);
    }
  }
  return hits.sort((p, q) => p - q);
}

// ------------------------------------------------------------------ rilevamento ancore
export function detect(headMesh, jawMesh, cfg) {
  const hb = meshBounds(headMesh.pos), jb = meshBounds(jawMesh.pos);
  // z dell'asta: dove la mandibola e' piu' spessa lungo y sull'asse x=0 (campionamento ogni mm)
  const cand = [];
  for (let z = jb.min[2] + 2; z <= jb.max[2] - 2; z += 1) {
    const h = rayHitsY(jawMesh, X0, z); if (h.length < 2) continue;
    cand.push({ z, th: h[h.length - 1] - h[0], top: h[h.length - 1] });
  }
  cand.sort((a, b) => b.th - a.th);
  // La sola mandibola non basta: sopra il palato il cranio deve contenere asta e capocorda con la parete attorno.
  // Tra i punti con almeno il 60% dello spessore massimo vince il piu' spesso che ha una colonna continua.
  const R = 3.2 + cfg.wall, up = cfg.wall + cfg.capocordaUp + 7.5 + cfg.wall;
  const columnOk = (c) => [[0, 0], [0, R], [0, -R], [R, 0], [-R, 0]].every(([dx, dz]) => {
    // partendo appena sopra il palato: punto interno (intersezioni dispari) e nessuna uscita per tutta l'altezza
    const y0 = c.top + cfg.wall + 2, h = rayHitsY(headMesh, X0 + dx, c.z + dz).filter(y => y > y0);
    return h.length % 2 === 1 && h[0] - y0 >= up;
  });
  const best = cand.filter(c => c.th >= 0.6 * cand[0].th).find(columnOk) ?? cand[0];
  const rodZ = cfg.rodZ ?? Math.round((best?.z ?? (jb.min[2] + jb.max[2]) / 2) * 2) / 2;
  const jawTop = rayHitsY(jawMesh, X0, rodZ); const jawTopY = jawTop.length ? jawTop[jawTop.length - 1] : jb.max[1];
  return { hb, jb, rodZ, jawTopY };
}

// ------------------------------------------------------------------ pipeline
export async function build(wasm, input, userCfg, log = () => { }, progress = () => { }) {
  const cfg = { ...DEFAULTS, ...userCfg };
  const K = makeKit(wasm); const { box, cylX, cylY, cylZ, union, diff, inter, fromMesh, out } = K;
  const report = { warnings: [], checks: [], numbers: {} };
  const warn = (s) => { report.warnings.push(s); log('ATTENZIONE: ' + s); };

  // 1) scelta oggetti
  const objs = input.objects.map(o => ({ ...o, b: meshBounds(o.pos) }));
  const size = o => (o.b.max[0] - o.b.min[0]) * (o.b.max[1] - o.b.min[1]) * (o.b.max[2] - o.b.min[2]);
  let head = cfg.headObject ? objs.find(o => o.name === cfg.headObject) : [...objs].sort((a, b) => size(b) - size(a))[0];
  let jaw = cfg.jawObject ? objs.find(o => o.name === cfg.jawObject) : [...objs].sort((a, b) => size(a) - size(b))[0];
  if (!head || !jaw || head === jaw) throw new Error('Servono due oggetti distinti: testa e mandibola (nomi trovati: ' + objs.map(o => o.name).join(', ') + ')');
  log(`testa = "${head.name}", mandibola = "${jaw.name}"`);
  report.numbers.headObject = head.name; report.numbers.jawObject = jaw.name;

  // 2) scala a larghezza testa = headWidth
  const k = cfg.headWidth / (head.b.max[0] - head.b.min[0]);
  const scale = (o) => { const p = new Float32Array(o.pos.length); for (let i = 0; i < p.length; i++) p[i] = o.pos[i] * k; return { name: o.name, pos: p, tri: o.tri }; };
  const H = scale(head), J = scale(jaw); report.numbers.scale = k;
  progress(0.05, 'guscio');

  // 3) guscio cavo (voxel + EDT + marching cubes via levelSet)
  const shellMesh = hollowShell(wasm, H, { wall: cfg.wall, pitch: cfg.pitch }, log, (p) => progress(0.05 + 0.4 * p, 'guscio'));
  let shell = fromMesh(shellMesh.pos, shellMesh.tri);
  if (shell.volume() < 0) shell = fix(shellMesh.pos, shellMesh.tri, K);
  report.numbers.shellVolume_cm3 = +(shell.volume() / 1000).toFixed(1);
  progress(0.45, 'ancore');

  // 4) ancore
  const A = detect(H, J, cfg);
  const ZR = A.rodZ; const hb = A.hb, jb = A.jb;
  const sh = out(shell);
  const shHits = rayHitsY(sh, X0, ZR);
  const palate = shHits.filter(y => y < jb.max[1] + 10 && y > jb.max[1] - 25);   // pareti sopra la bocca
  let palateTop = palate.length >= 2 ? palate[1] : (palate[0] ?? jb.max[1] + 4);
  if (palate.length < 2) warn('palato non rilevato con certezza: controlla le ancore nella sezione "Ancore"');
  const innerTop = shHits.filter(y => y > palateTop + 20)[0] ?? hb.max[1] - 12;
  const NZ = cfg.neckZ ?? (hb.min[2] + 0.354 * (hb.max[2] - hb.min[2]));
  const jawTopY = A.jawTopY; const STROKE = cfg.stroke;
  const baseY = palateTop + cfg.neckUp;
  const PY = palateTop + cfg.pulleyUp, PZ = ZR + cfg.pulleyDz, RT0 = palateTop + cfg.capocordaUp;
  const anchors = { rodZ: ZR, palateTop, innerTop, neckZ: NZ, skullBaseY: baseY, pulleyY: PY, pulleyZ: PZ, capocordaY: RT0, jawTopY, scale: k };
  report.numbers.anchors = Object.fromEntries(Object.entries(anchors).map(([a, b]) => [a, +b.toFixed(2)]));
  log('ancore: ' + JSON.stringify(report.numbers.anchors));

  // 5) mandibola: sottratta la zona percorsa dalla testa lungo la corsa
  progress(0.5, 'mandibola');
  const jawM = fix(J.pos, J.tri, K);
  const jbb = jawM.boundingBox();
  const crop = inter(shell, box(jbb.min[0] - 20, jbb.max[0] + 20, jbb.min[1] - 32, jbb.max[1] + 22, jbb.min[2] - 30, jbb.max[2] + 24));
  const sweep = []; for (let i = 0; i < 9; i++) sweep.push(crop.translate([0, STROKE * i / 8, 0]));
  let jawT = diff(jawM, union(sweep));
  const holeBot = jawTopY - 16, holeTop = jawTopY + 2;
  jawT = diff(jawT, cylY(0, ZR, holeBot, holeTop, cfg.holeR));
  report.numbers.jawVolume_cm3 = +(jawT.volume() / 1000).toFixed(1);
  progress(0.6, 'meccanismo');

  // 6) testa: fronte (z > cutZ) + calotta (z < cutZ)
  const big = 400;
  let front = inter(shell, box(-big, big, -big, big, cfg.cutZ, big));
  const cap = inter(shell, box(-big, big, -big, big, -big, cfg.cutZ));
  const plate = box(-15, 15, palateTop - 0.1, palateTop + 3.1, ZR - 17, ZR + 2);
  const tube = cylY(0, ZR, palateTop - 0.1, palateTop + 7.1, 3.0);
  const cheeks = diff(union([box(-3.6, -2.0, PY - 4, PY + 4, PZ - 3.5, PZ + 3.5), box(2.0, 3.6, PY - 4, PY + 4, PZ - 3.5, PZ + 3.5)]), cylX(PY, PZ, -5, 5, 1.0));
  let solid = null; try { solid = fix(H.pos, H.tri, K); } catch (e) { warn('la mesh della testa non e\' un solido chiuso: non posso controllare se il meccanismo esce dal cranio'); }
  let boss = diff(cylY(0, ZR, innerTop - 3.9, innerTop + 0.8, 3.2), cylX(innerTop - 2, ZR, -4, 4, 1.0));
  if (solid) { // sotto una fronte inclinata il cilindro sporgerebbe: lo rifilo 0,6 mm sotto la superficie
    const under = solid.translate([0, -0.6, 0]), o = diff(boss, under); if (o.volume() > 0.01) log(`attacco elastico rifilato: ${o.volume().toFixed(1)} mm3, z ${o.boundingBox().min[2].toFixed(1)}..${o.boundingBox().max[2].toFixed(1)}`);
    boss = inter(boss, under);
  }
  const stat = union([plate, tube, cheeks, boss]);
  front = diff(union([front, stat]), cylY(0, ZR, palateTop - 6, palateTop + 12, cfg.holeR), cylZ(0, PY, 1.0, 12.0, cfg.cordHole));

  // puleggia
  const rotX90 = (m) => m.rotate([0, 90, 0]);
  const ax = (h, r, y, z) => cylX(y, z, -h / 2, h / 2, r);
  let wheel = diff(ax(3.0, 3.0, PY, PZ), diff(ax(1.2, 3.2, PY, PZ), ax(2, 2.1, PY, PZ)), ax(5, 0.98, PY, PZ));
  // capocorda + asta
  const cc = (rt) => {
    const c = diff(cylY(0, ZR, rt - 2.5, rt + 4.5, 3.0), cylY(0, ZR, rt - 3, rt + 3.0, 0.95), cylX(rt - 0.5, ZR, -4, 4, 0.7));
    const hook = diff(cylY(0, ZR, rt + 4.0, rt + 7.5, 2.0), cylX(rt + 6.0, ZR, -4, 4, 0.8));
    return union([c, hook]);
  };
  const capocorda = cc(RT0);
  const rod = cylY(0, ZR, holeBot + 2, RT0 + 3, cfg.rodR);

  // 7) collo, manico, anello
  progress(0.7, 'collo');
  const NR = cfg.neckR, NB = cfg.neckBore, YB = baseY, L = cfg.neckLen, YEX = YB - L / 2;
  const neck = cylY(0, NZ, YB - L, YB, NR);
  const bore = cylY(0, NZ, YEX - 4, YB - 0.5, NB);
  const neckC = diff(neck, bore, cylZ(0, PY, NZ, NZ + NR + 3, cfg.cordHole), cylX(YEX, NZ, 0, NR + 3, cfg.cordHole));
  let head2 = union([front, neckC]);
  head2 = diff(head2, cylZ(0, PY, NZ + 2.5, NZ + 16.5, cfg.cordHole));
  // manico: manicotto centrato sul foro di uscita; foro radiale + scanalatura sul lato +x
  const HL = cfg.handleLen;
  let handle = diff(cylY(0, NZ, YEX - HL / 2, YEX + HL / 2, cfg.handleR), cylY(0, NZ, YEX - HL / 2 - 1, YEX + HL / 2 + 1, cfg.handleBoreR));
  handle = diff(handle, cylX(YEX, NZ, 0, 40, cfg.cordHole), box(12.5, cfg.handleR + 0.1, YEX - HL / 2 + 8, YEX, NZ - 1.5, NZ + 1.5));
  // anello a lato del manico (asse z), foro per la corda in alto
  const ringY = YEX - cfg.ringDrop;
  let ring = diff(cylZ(cfg.ringX, ringY, NZ - cfg.ringH / 2, NZ + cfg.ringH / 2, cfg.ringOut), cylZ(cfg.ringX, ringY, NZ - 5, NZ + 5, cfg.ringIn), cylY(cfg.ringX, NZ, ringY + cfg.ringIn - 1, ringY + cfg.ringOut + 1, 1.0));
  const ringTravel = (() => { const a = Math.hypot(RT0 - PY, ZR - PZ); const b = Math.hypot(RT0 - STROKE - PY, ZR - PZ); return (a - b) + cfg.slack; })();
  report.numbers.ringTravel = +ringTravel.toFixed(2);
  report.numbers.jawStroke = STROKE;
  report.numbers.ringJawRatio = +(STROKE / (ringTravel - cfg.slack)).toFixed(3);
  report.numbers.ringJawOffset = +(-cfg.slack * STROKE / (ringTravel - cfg.slack)).toFixed(2);
  report.numbers.neckExitY = +YEX.toFixed(2); report.numbers.neckZ = +NZ.toFixed(2);

  // 8) controlli
  progress(0.8, 'controlli');
  // il meccanismo deve stare dentro il volume pieno della testa per tutta la corsa
  if (solid) {
    const mech = [plate, tube, cheeks, boss, wheel];
    for (let i = 0; i <= cfg.checkSamples; i++) mech.push(capocorda.translate([0, -STROKE * i / cfg.checkSamples, 0]));
    const v = diff(inter(union(mech), box(-big, big, palateTop, big, -big, big)), solid).volume();
    report.checks.push({ name: 'meccanismo fuori dalla testa', mm3: +v.toFixed(2), ok: v <= 0.5 });
    if (v > 0.5) warn(`il meccanismo esce dalla testa per ${v.toFixed(1)} mm3: sposta l'asta (Posizione z asta)`);
  }
  const parts = { head: head2, cap, jaw: jawT, handle, ring, pulley: wheel, capocorda, rod };
  const chk = (name, a, b, tol = 2.0) => { const v = inter(a, b).volume(); report.checks.push({ name, mm3: +v.toFixed(2), ok: v <= tol }); if (v > tol) warn(`${name}: sovrapposizione ${v.toFixed(1)} mm3`); };
  chk('manico / testa+collo', handle, head2, 0.5); chk('anello / manico', ring, handle, 0.5); chk('anello / testa+collo', ring, head2, 0.5);
  chk('calotta / testa+collo', cap, head2, 0.5);
  for (let i = 0; i <= cfg.checkSamples; i++) {
    const s = STROKE * i / cfg.checkSamples; const jm = jawT.translate([0, -s, 0]);
    chk(`mandibola / testa+collo a corsa ${s.toFixed(1)}`, jm, head2, 5);
    chk(`mandibola / manico a corsa ${s.toFixed(1)}`, jm, handle, 0.5);
    const ccm = capocorda.translate([0, -s, 0]);
    chk(`capocorda / testa+puleggia a corsa ${s.toFixed(1)}`, ccm, union([head2, wheel]), 5);
  }
  report.checks.forEach(c => log(`${c.ok ? 'OK ' : 'NO '} ${c.name}: ${c.mm3} mm3`));
  progress(0.95, 'esporto');

  const result = {};
  for (const [n, m] of Object.entries(parts)) result[n] = out(m);
  return { parts: result, report, anchors, cfg };
}

// STL pronti per SolidCraft: asse Z su, volto verso -Y  (x,y,z)->(x,-z,y)
export const toZup = (x, y, z) => [x, -z, y];

// Comandi SolidCraft (formato "solidcraft-cli run" / MCP batch). DIR = cartella con gli STL z_up.
export function solidcraftScript(res, dir) {
  const r = res.report.numbers, a = res.anchors; const d = dir.replace(/\/$/, '');
  const ins = (f, n) => ({ command: 'file.insert_mesh', params: { path: `${d}/${f}`, name: n } });
  const occ = (n) => `${n}:1`;
  const slider = (name, A, B, lim) => ({ command: 'joint.create', params: { type: 'slider', name, flip: true, a: { occurrence: occ(A), point: [0, 0, 0], z: [0, 0, -1] }, b: { occurrence: occ(B), point: [0, 0, 0], z: [0, 0, -1] }, limits: [[0, lim]] } });
  const pp = [0, -a.pulleyZ, a.pulleyY];
  return [
    ins('testa.stl', 'Testa'), ins('calotta.stl', 'Calotta'), ins('manico.stl', 'Manico'), ins('anello.stl', 'Anello'),
    ins('mandibola.stl', 'Mandibola'), ins('capocorda.stl', 'Capocorda'), ins('puleggia.stl', 'Puleggia'), ins('asta.stl', 'Asta'),
    { command: 'occurrence.ground', params: { occurrence: occ('Testa'), grounded: true } },
    { command: 'joint.rigid_group', params: { occurrences: [occ('Testa'), occ('Calotta'), occ('Manico')] } },
    { command: 'joint.rigid_group', params: { occurrences: [occ('Mandibola'), occ('Capocorda'), occ('Asta')] } },
    slider('Anello', 'Manico', 'Anello', r.ringTravel),
    slider('Mandibola', 'Testa', 'Mandibola', r.jawStroke),
    { command: 'joint.create', params: { type: 'revolute', name: 'Puleggia', flip: true, a: { occurrence: occ('Testa'), point: pp, z: [1, 0, 0] }, b: { occurrence: occ('Puleggia'), point: pp, z: [1, 0, 0] } } },
    { command: 'joint.motion_link', params: { a: 'Anello', b: 'Mandibola', ratio: r.ringJawRatio, offset: r.ringJawOffset } },
    { command: 'joint.motion_link', params: { a: 'Mandibola', b: 'Puleggia', ratio: 17 } },
    { command: 'motion.study', params: { name: 'Apri e chiudi', steps: 60, keys: [{ joint: 'Anello', points: [[0, 0], [10, 0], [30, r.ringTravel], [40, r.ringTravel], [60, 0]] }] } },
    { command: 'inspect.section', params: { plane: 'YZ', at: 0 } },
  ];
}

// Dimensioni e volume di una mesh (volume con segno corretto in valore assoluto).
export function partStats(pos, tri) {
  const b = meshBounds(pos); let v = 0;
  for (let i = 0; i < tri.length; i += 3) {
    const a = 3 * tri[i], c = 3 * tri[i + 1], d = 3 * tri[i + 2];
    v += (pos[a] * (pos[c + 1] * pos[d + 2] - pos[c + 2] * pos[d + 1]) - pos[a + 1] * (pos[c] * pos[d + 2] - pos[c + 2] * pos[d]) + pos[a + 2] * (pos[c] * pos[d + 1] - pos[c + 1] * pos[d])) / 6;
  }
  return { dims: [b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]], vol: Math.abs(v), bounds: b };
}
