// Legge un OBJ fuori dal thread della pagina: oggetti (righe "o"), triangoli, colori per vertice (v x y z r g b, sRGB) e colore Kd del MTL.
const lineare = c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;

function leggiMTL(testo) {
  const kd = {}; let nome = null;
  for (const l of testo.split('\n')) {
    const p = l.trim().split(/\s+/);
    if (p[0] === 'newmtl') nome = p.slice(1).join(' ');
    else if (p[0] === 'Kd' && nome !== null) kd[nome] = p.slice(1, 4).map(Number);
  }
  return kd;
}

function leggiOBJ(testo, kd) {
  const V = [], C = [], oggetti = []; let cur = null, mat = null, colori = false;
  const nuovo = nome => { cur = { nome, f: [], kd: null }; oggetti.push(cur); };
  for (let i = 0, n = testo.length; i < n;) {
    let j = testo.indexOf('\n', i); if (j < 0) j = n;
    const a = testo.charCodeAt(i), b = testo.charCodeAt(i + 1);
    if (b === 32) {
      if (a === 118) {                                             // v
        const p = testo.slice(i + 2, j).trim().split(/\s+/);
        V.push(+p[0], +p[1], +p[2]);
        if (p.length >= 6) { colori = true; C[V.length - 3] = lineare(+p[3]); C[V.length - 2] = lineare(+p[4]); C[V.length - 1] = lineare(+p[5]); }
      } else if (a === 102) {                                      // f
        if (!cur) nuovo('oggetto');
        if (!cur.kd && mat && kd[mat]) cur.kd = kd[mat];
        const idx = testo.slice(i + 2, j).trim().split(/\s+/).map(s => { const k = parseInt(s, 10); return k < 0 ? V.length / 3 + k : k - 1; });
        for (let k = 1; k + 1 < idx.length; k++) cur.f.push(idx[0], idx[k], idx[k + 1]);
      } else if (a === 111) nuovo(testo.slice(i + 2, j).trim());   // o
    } else if (a === 117 && testo.startsWith('usemtl ', i)) mat = testo.slice(i + 7, j).trim();
    i = j + 1;
  }
  const mappa = new Int32Array(V.length / 3);
  return oggetti.filter(o => o.f.length).map(o => {
    mappa.fill(-1); let n = 0; const idx = new Uint32Array(o.f.length), usati = [];
    o.f.forEach((v, i) => { if (mappa[v] < 0) { mappa[v] = n++; usati.push(v); } idx[i] = mappa[v]; });
    const pos = new Float32Array(n * 3); let col = null, tinta = false;
    usati.forEach((v, i) => { for (let k = 0; k < 3; k++) pos[3 * i + k] = V[3 * v + k]; if (C[3 * v] !== undefined) tinta = true; });
    if (colori && tinta) { col = new Float32Array(n * 3); usati.forEach((v, i) => { for (let k = 0; k < 3; k++) col[3 * i + k] = C[3 * v + k] ?? 1; }); }
    return { nome: o.nome, pos, idx, col, kd: o.kd };
  });
}

self.onmessage = async e => {
  try {
    let kd = {}; const oggetti = [];
    for (const f of e.data) if (/\.mtl$/i.test(f.name)) kd = { ...kd, ...leggiMTL(await f.text()) };
    for (const f of e.data) if (/\.obj$/i.test(f.name)) oggetti.push(...leggiOBJ(await f.text(), kd));
    if (oggetti.some(o => o.pos.some(v => !Number.isFinite(v)))) throw new Error('il file contiene coordinate non valide');
    self.postMessage({ oggetti });
  } catch (err) { self.postMessage({ errore: String(err?.message ?? err) }); }
};
