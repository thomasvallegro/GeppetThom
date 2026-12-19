import Module from '../vendor/manifold.js';
import { parseOBJ, parseSTL, build, writeSTL, toZup, solidcraftScript, meshBounds } from './core.js';
import { makeZip } from './zip.js';

let wasm = null, objects = [];
const post = (m, t) => self.postMessage(m, t || []);
const ready = Module({ locateFile: (f) => new URL('../vendor/' + f, import.meta.url).href }).then(w => { w.setup(); wasm = w; post({ type: 'ready' }); });

self.onmessage = async (e) => {
  const m = e.data; await ready;
  try {
    if (m.type === 'load') {
      objects = [];
      for (const f of m.files) {
        const buf = await f.arrayBuffer();
        if (/\.stl$/i.test(f.name)) { const o = parseSTL(buf); o.name = f.name.replace(/\.stl$/i, ''); objects.push(o); }
        else objects.push(...parseOBJ(new TextDecoder().decode(buf)));
      }
      post({ type: 'loaded', objects: objects.map(o => ({ name: o.name, tris: o.tri.length / 3, bounds: meshBounds(o.pos) })) });
    } else if (m.type === 'build') {
      const log = (s) => post({ type: 'log', text: s });
      const res = await build(wasm, { objects }, m.cfg, log, (p, s) => post({ type: 'progress', p, stage: s }));
      // pacchetto ZIP + parti per il viewer
      const names = { head: 'testa', cap: 'calotta', jaw: 'mandibola', handle: 'manico', ring: 'anello', pulley: 'puleggia', capocorda: 'capocorda', rod: 'asta' };
      const files = [];
      for (const [k, n] of Object.entries(names)) {
        files.push({ name: `frame_originale/${n}.stl`, data: writeSTL(res.parts[k].pos, res.parts[k].tri) });
        files.push({ name: `z_up_solidcraft/${n}.stl`, data: writeSTL(res.parts[k].pos, res.parts[k].tri, toZup) });
      }
      const enc = new TextEncoder();
      files.push({ name: 'report.json', data: enc.encode(JSON.stringify(res.report, null, 2)) });
      files.push({ name: 'config.json', data: enc.encode(JSON.stringify(m.cfg, null, 2)) });
      files.push({ name: 'solidcraft_batch.json', data: enc.encode(JSON.stringify(solidcraftScript(res, '{DIR}'), null, 2)) });
      files.push({ name: 'LEGGIMI.txt', data: enc.encode(README_PACK) });
      const zip = makeZip(files);
      const tr = []; for (const p of Object.values(res.parts)) tr.push(p.pos.buffer, p.tri.buffer); tr.push(zip.buffer);
      post({ type: 'done', parts: res.parts, report: res.report, anchors: res.anchors, zip }, tr);
    }
  } catch (err) { post({ type: 'error', text: String(err && err.message || err) }); }
};

const README_PACK = `GeppetThom - pacchetto generato
frame_originale/  STL nel frame della scultura (Y su, volto verso +Z).
z_up_solidcraft/  STL con Z su e volto verso -Y, pronti per SolidCraft.
solidcraft_batch.json  comandi per SolidCraft: sostituisci {DIR} con il percorso assoluto della cartella z_up_solidcraft
                       (con il server MCP la cartella deve essere tra quelle consentite all'agente) ed eseguili in ordine
                       (batch MCP, oppure "solidcraft-cli run solidcraft_batch.json").
report.json  ancore rilevate, numeri del meccanismo e controlli di collisione.
config.json  parametri usati: ricaricalo in GeppetThom per rifare la stessa costruzione.
`;
