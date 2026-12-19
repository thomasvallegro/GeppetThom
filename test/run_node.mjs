// Test da riga di comando:  node test/run_node.mjs modello.obj [uscita]
import fs from 'fs'; import path from 'path';
import Module from '../vendor/manifold.js';
import { parseOBJ, build, writeSTL, toZup, solidcraftScript } from '../src/core.js';
const wasm = await Module(); wasm.setup();
const inFile = process.argv[2]; const outDir = process.argv[3] || 'out_test';
const objects = parseOBJ(fs.readFileSync(inFile, 'utf8'));
console.log('oggetti:', objects.map(o => o.name + ' (' + o.tri.length / 3 + ' tri)').join(', '));
const t0 = Date.now();
const res = await build(wasm, { objects }, {}, (s) => console.log(((Date.now() - t0) / 1000).toFixed(1) + 's', s), (p, m) => { });
fs.mkdirSync(outDir + '/z_up', { recursive: true });
const names = { head: 'testa', cap: 'calotta', jaw: 'mandibola', handle: 'manico', ring: 'anello', pulley: 'puleggia', capocorda: 'capocorda', rod: 'asta' };
for (const [k, n] of Object.entries(names)) { fs.writeFileSync(`${outDir}/${n}.stl`, writeSTL(res.parts[k].pos, res.parts[k].tri)); fs.writeFileSync(`${outDir}/z_up/${n}.stl`, writeSTL(res.parts[k].pos, res.parts[k].tri, toZup)); }
fs.writeFileSync(outDir + '/report.json', JSON.stringify(res.report, null, 1));
fs.writeFileSync(outDir + '/solidcraft_batch.json', JSON.stringify(solidcraftScript(res, '{DIR}'), null, 1));
console.log('numeri', JSON.stringify(res.report.numbers));
console.log('tempo totale', (Date.now() - t0) / 1000, 's; controlli falliti:', res.report.checks.filter(c => !c.ok).length, '/', res.report.checks.length);
