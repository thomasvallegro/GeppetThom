// Parlato da file audio: il volume della voce apre la mascella, pose ed espressioni sono scelte a caso.
const PASSO = 0.01;                                         // secondi fra due valori dell'inviluppo
const limita = (x, a, b) => Math.min(Math.max(x, a), b);
const morbido = x => { x = limita(x, 0, 1); return x * x * (3 - 2 * x); };
const caso = (a, b) => a + Math.random() * (b - a);

// Restituisce l'apertura della bocca (0-1) ogni PASSO secondi. Il livello e' relativo al file: funziona con registrazioni basse o alte.
export async function analizza(file) {
  const audio = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(await file.arrayBuffer());
  const canali = Array.from({ length: audio.numberOfChannels }, (_, i) => audio.getChannelData(i));
  const salto = Math.round(audio.sampleRate * PASSO), n = Math.ceil(audio.length / salto), db = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0, k = 0;
    for (let j = Math.max(0, i * salto - salto / 2); j < Math.min(audio.length, (i + 1.5) * salto); j++, k++)
      for (const c of canali) s += c[j | 0] ** 2;
    db[i] = 10 * Math.log10(s / Math.max(k * canali.length, 1) + 1e-10);
  }
  const ordinati = Float32Array.from(db).sort(), q = p => ordinati[Math.floor(p * (n - 1))];
  const alto = q(.95);
  if (alto < -70) throw new Error('il file sembra silenzioso');
  const basso = Math.max(alto - 24, Math.min(q(.05) + 6, alto - 12));    // sotto questa soglia: pausa o rumore di fondo
  const bocca = new Float32Array(n);
  let v = 0;
  for (let i = 0; i < n; i++) {
    const x = limita((db[i] - basso) / (alto - basso), 0, 1) ** 1.4;
    v += (x - v) * (x > v ? .55 : .25); bocca[i] = v < .02 ? 0 : v;       // apre in fretta, chiude un po' piu' piano
  }
  return { bocca, durata: audio.duration };
}
export function boccaA(a, t) {
  const x = limita(t / PASSO, 0, a.bocca.length - 1), i = Math.floor(x), f = x - i;
  return a.bocca[i] * (1 - f) + a.bocca[Math.min(i + 1, a.bocca.length - 1)] * f;
}

// Sopracciglia: [alza sin., inclina sin., alza des., inclina des.] come in demo.js
const ESPRESSIONI = [
  { nome: 'neutro', sopr: [0, 0, 0, 0] }, { nome: 'neutro', sopr: [.1, 0, .1, 0] },
  { nome: 'allegro', sopr: [.55, .15, .55, .15] }, { nome: 'sorpreso', sopr: [.95, .3, .95, .3], pitch: -5 },
  { nome: 'serio', sopr: [-.55, -.8, -.55, -.8], pitch: 5 }, { nome: 'triste', sopr: [.2, .95, .2, .95], pitch: 7 },
  { nome: 'dubbioso', sopr: [.9, 0, -.4, -.3], roll: 6 }, { nome: 'dubbioso', sopr: [-.4, -.3, .9, 0], roll: -6 },
];
const RIPOSO = { t: 0, nome: 'neutro', yaw: 0, pitch: 0, roll: 0, occhi: [0, 0], sopr: [0, 0, 0, 0] };

// Una posa nuova ogni 1,3-3,2 secondi, spostata sulla pausa piu' vicina quando c'e'. Diversa a ogni riproduzione.
export function pianifica(a) {
  const pose = [RIPOSO]; let t = 0.15, prima = null;
  while (t < a.durata - 0.6) {
    let e; do e = ESPRESSIONI[Math.floor(Math.random() * ESPRESSIONI.length)]; while (e === prima); prima = e;
    const yaw = caso(-20, 20), pitch = caso(-5, 5) + (e.pitch ?? 0), roll = caso(-5, 5) + (e.roll ?? 0);
    // due volte su tre gli occhi restano sul pubblico, compensando la testa; altrimenti guardano altrove
    const occhi = Math.random() < .67 ? [-yaw / 30, pitch / 40] : [caso(-.8, .8), caso(-.4, .4)];
    pose.push({ t, nome: e.nome, yaw, pitch, roll, occhi, sopr: e.sopr });
    const ideale = t + caso(1.3, 3.2); let scelto = ideale;
    for (let d = 0; d <= .5; d += .02) {
      if (boccaA(a, ideale + d) === 0) { scelto = ideale + d; break; }
      if (boccaA(a, ideale - d) === 0) { scelto = ideale - d; break; }
    }
    t = Math.max(scelto, t + .8);
  }
  return pose;
}
export function posaAudio(a, pose, t, sensibilita) {
  let i = pose.length - 1; while (i > 0 && pose[i].t > t) i--;
  const p = pose[Math.max(i - 1, 0)], b = pose[i], u = t - b.t, mix = (x, y, k) => x + (y - x) * k;
  const testa = morbido(u / .6), occhi = morbido(u / .2), viso = morbido(u / .35);
  const bocca = limita(boccaA(a, t) * sensibilita, 0, 1);
  return {
    posa: b.nome, bocca,
    yaw: mix(p.yaw, b.yaw, testa) + 1.5 * Math.sin(t * .9),
    pitch: mix(p.pitch, b.pitch, testa) + Math.sin(t * 1.3) - 2.5 * bocca,       // la testa accompagna l'accento
    roll: mix(p.roll, b.roll, testa) + Math.sin(t * .7 + 2),
    occhi: b.occhi.map((v, k) => mix(p.occhi[k], v, occhi)),
    sopr: b.sopr.map((v, k) => mix(p.sopr[k], v, viso) + (k % 2 ? 0 : .15 * bocca)),
  };
}
