// Guscio cavo da una mesh anche non perfettamente chiusa: voxel di superficie -> chiusura -> riempimento -> EDT -> levelSet.
export function hollowShell(wasm, mesh, { wall = 2.4, pitch = 0 } = {}, log = () => { }, progress = () => { }) {
  const { Manifold } = wasm; const pos = mesh.pos, tri = mesh.tri;
  let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], pos[i + k]); mx[k] = Math.max(mx[k], pos[i + k]); }
  const ext = Math.max(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]);
  const P = pitch > 0 ? pitch : Math.min(Math.max(ext / 300, wall / 2.8), 1.2);
  const PAD = 6; const o = mn.map(v => v - PAD * P);
  const nx = Math.ceil((mx[0] - mn[0]) / P) + 2 * PAD + 1, ny = Math.ceil((mx[1] - mn[1]) / P) + 2 * PAD + 1, nz = Math.ceil((mx[2] - mn[2]) / P) + 2 * PAD + 1;
  const N = nx * ny * nz; const idx = (x, y, z) => (z * ny + y) * nx + x;
  log(`voxel: pitch ${P.toFixed(3)} mm, griglia ${nx}x${ny}x${nz}`);
  let surf = new Uint8Array(N);
  const mark = (x, y, z) => { const i = Math.floor((x - o[0]) / P), j = Math.floor((y - o[1]) / P), k = Math.floor((z - o[2]) / P); surf[idx(i, j, k)] = 1; };
  const stack = [];
  for (let t = 0; t < tri.length; t += 3) {
    const a = 3 * tri[t], b = 3 * tri[t + 1], c = 3 * tri[t + 2];
    stack.push([pos[a], pos[a + 1], pos[a + 2], pos[b], pos[b + 1], pos[b + 2], pos[c], pos[c + 1], pos[c + 2]]);
    while (stack.length) {
      const s = stack.pop();
      const e = [Math.hypot(s[3] - s[0], s[4] - s[1], s[5] - s[2]), Math.hypot(s[6] - s[3], s[7] - s[4], s[8] - s[5]), Math.hypot(s[0] - s[6], s[1] - s[7], s[2] - s[8])];
      if (Math.max(...e) <= P * 0.6) { mark((s[0] + s[3] + s[6]) / 3, (s[1] + s[4] + s[7]) / 3, (s[2] + s[5] + s[8]) / 3); mark(s[0], s[1], s[2]); mark(s[3], s[4], s[5]); mark(s[6], s[7], s[8]); continue; }
      const m = [(s[0] + s[3]) / 2, (s[1] + s[4]) / 2, (s[2] + s[5]) / 2, (s[3] + s[6]) / 2, (s[4] + s[7]) / 2, (s[5] + s[8]) / 2, (s[6] + s[0]) / 2, (s[7] + s[1]) / 2, (s[8] + s[2]) / 2];
      stack.push([s[0], s[1], s[2], m[0], m[1], m[2], m[6], m[7], m[8]], [m[0], m[1], m[2], s[3], s[4], s[5], m[3], m[4], m[5]], [m[6], m[7], m[8], m[3], m[4], m[5], s[6], s[7], s[8]], [m[0], m[1], m[2], m[3], m[4], m[5], m[6], m[7], m[8]]);
    }
  }
  progress(0.15);
  const dilate = (src) => { const d = new Uint8Array(N); for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) { const i = idx(x, y, z); if (src[i] || src[i - 1] || src[i + 1] || src[i - nx] || src[i + nx] || src[i - nx * ny] || src[i + nx * ny]) d[i] = 1; } return d; };
  let d = surf; const CL = 2; for (let r = 0; r < CL; r++) d = dilate(d);
  // riempimento: tutto cio' che non e' raggiungibile dall'esterno attraverso lo spazio libero
  const outside = new Uint8Array(N); const q = new Int32Array(N); let qh = 0, qt = 0;
  q[qt++] = 0; outside[0] = 1;
  while (qh < qt) { const i = q[qh++]; const x = i % nx, y = ((i / nx) | 0) % ny, z = (i / (nx * ny)) | 0;
    const tryp = (j) => { if (!outside[j] && !d[j]) { outside[j] = 1; q[qt++] = j; } };
    if (x > 0) tryp(i - 1); if (x < nx - 1) tryp(i + 1); if (y > 0) tryp(i - nx); if (y < ny - 1) tryp(i + nx); if (z > 0) tryp(i - nx * ny); if (z < nz - 1) tryp(i + nx * ny); }
  let solid = new Uint8Array(N); for (let i = 0; i < N; i++) solid[i] = outside[i] ? 0 : 1;
  // erosione di CL passi = dilatazione del complemento
  for (let r = 0; r < CL; r++) { const inv = new Uint8Array(N); for (let i = 0; i < N; i++) inv[i] = solid[i] ? 0 : 1; const di = dilate(inv); for (let i = 0; i < N; i++) solid[i] = di[i] ? 0 : 1; }
  progress(0.4);
  // distanza (al quadrato) dai voxel esterni, Felzenszwalb 3 passi
  const INF = 1e12; const f = new Float64Array(N); for (let i = 0; i < N; i++) f[i] = solid[i] ? INF : 0;
  const edt1 = (get, set, n) => { const v = new Int32Array(n), z = new Float64Array(n + 1), g = new Float64Array(n); for (let i = 0; i < n; i++) g[i] = get(i);
    let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let qq = 1; qq < n; qq++) { let s; for (;;) { const p = v[k]; s = ((g[qq] + qq * qq) - (g[p] + p * p)) / (2 * qq - 2 * p); if (s <= z[k] && k > 0) k--; else break; }
      if (s <= z[k] && k === 0) { /* sostituisce */ v[0] = qq; z[0] = -INF; z[1] = INF; continue; } k++; v[k] = qq; z[k] = s; z[k + 1] = INF; }
    k = 0; for (let qq = 0; qq < n; qq++) { while (z[k + 1] < qq) k++; const p = v[k]; set(qq, (qq - p) * (qq - p) + g[p]); } };
  for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) edt1(i => f[idx(i, y, z)], (i, val) => { f[idx(i, y, z)] = val; }, nx);
  for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) edt1(i => f[idx(x, i, z)], (i, val) => { f[idx(x, i, z)] = val; }, ny);
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) edt1(i => f[idx(x, y, i)], (i, val) => { f[idx(x, y, i)] = val; }, nz);
  progress(0.6);
  const w2 = (wall / P) * (wall / P); let fld = new Float32Array(N); let cnt = 0;
  for (let i = 0; i < N; i++) { if (solid[i] && f[i] <= w2) { fld[i] = 1; cnt++; } }
  log(`voxel di guscio: ${cnt}`);
  // sfocatura gaussiana separabile (sigma 1.1 voxel)
  const sg = 1.1, R = 3; const ker = []; let ks = 0; for (let i = -R; i <= R; i++) { const v = Math.exp(-i * i / (2 * sg * sg)); ker.push(v); ks += v; } for (let i = 0; i < ker.length; i++) ker[i] /= ks;
  const blur = (src, stride, n, outer) => { const dst = new Float32Array(N); outer((base) => { for (let i = 0; i < n; i++) { let a = 0; for (let t = -R; t <= R; t++) { const j = Math.min(n - 1, Math.max(0, i + t)); a += src[base + j * stride] * ker[t + R]; } dst[base + i * stride] = a; } }); return dst; };
  fld = blur(fld, 1, nx, cb => { for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) cb(idx(0, y, z)); });
  fld = blur(fld, nx, ny, cb => { for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) cb(idx(x, 0, z)); });
  fld = blur(fld, nx * ny, nz, cb => { for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) cb(idx(x, y, 0)); });
  progress(0.75);
  const sdf = (p) => { const gx = (p[0] - o[0]) / P, gy = (p[1] - o[1]) / P, gz = (p[2] - o[2]) / P;
    const x0 = Math.floor(gx), y0 = Math.floor(gy), z0 = Math.floor(gz); if (x0 < 0 || y0 < 0 || z0 < 0 || x0 >= nx - 1 || y0 >= ny - 1 || z0 >= nz - 1) return -0.5;
    const fx = gx - x0, fy = gy - y0, fz = gz - z0; const b = idx(x0, y0, z0);
    const c000 = fld[b], c100 = fld[b + 1], c010 = fld[b + nx], c110 = fld[b + nx + 1], s = nx * ny, c001 = fld[b + s], c101 = fld[b + s + 1], c011 = fld[b + s + nx], c111 = fld[b + s + nx + 1];
    const c00 = c000 * (1 - fx) + c100 * fx, c10 = c010 * (1 - fx) + c110 * fx, c01 = c001 * (1 - fx) + c101 * fx, c11 = c011 * (1 - fx) + c111 * fx;
    return ((c00 * (1 - fy) + c10 * fy) * (1 - fz) + (c01 * (1 - fy) + c11 * fy) * fz) - 0.5; };
  const bounds = { min: [o[0] + 2 * P, o[1] + 2 * P, o[2] + 2 * P], max: [o[0] + (nx - 2) * P, o[1] + (ny - 2) * P, o[2] + (nz - 2) * P] };
  const m = Manifold.levelSet(sdf, bounds, P, 0, 0, false);
  const me = m.getMesh(); const n = me.vertProperties.length / me.numProp; const pp = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) pp[3 * i + k] = me.vertProperties[i * me.numProp + k];
  progress(1);
  return { pos: pp, tri: Uint32Array.from(me.triVerts) };
}
