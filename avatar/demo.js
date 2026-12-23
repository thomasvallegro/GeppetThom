// Demo senza webcam: una sequenza di espressioni in loop. Angoli in gradi; mascella 0-1 (frazione della corsa); occhi e sopracciglia da -1 a 1.
// sopr: [alza sin., inclina sin., alza des., inclina des.] (sinistra = +X); inclina > 0: estremita' interna piu' alta.
const voce = t => Math.max(0, Math.sin(t * 17) * 0.55 + Math.sin(t * 7.3 + 1) * 0.35 + 0.1) * (Math.sin(t * 2.1 + 0.6) > -0.75 ? 1 : 0);
const risata = t => 0.35 + 0.3 * Math.sin(t * 28);
export const SCENE = [
  { nome: 'neutro',    durata: 1.8, yaw: 0,   pitch: 0,   roll: 0,  occhi: [0, 0],       sopr: [0, 0, 0, 0] },
  { nome: 'saluto',    durata: 3.2, yaw: 6,   pitch: -3,  roll: 3,  occhi: [0, 0],       sopr: [.5, .1, .5, .1],   bocca: voce },
  { nome: 'curioso',   durata: 2.2, yaw: 24,  pitch: 2,   roll: -5, occhi: [.8, .1],     sopr: [.7, 0, .2, 0] },
  { nome: 'sorpreso',  durata: 1.8, yaw: 0,   pitch: -9,  roll: 0,  occhi: [0, .15],     sopr: [1, .3, 1, .3],     bocca: () => .95 },
  { nome: 'racconta',  durata: 3.4, yaw: -14, pitch: 3,   roll: -3, occhi: [.3, 0],      sopr: [.2, 0, .4, 0],     bocca: voce },
  { nome: 'arrabbiato',durata: 2.6, yaw: 0,   pitch: 9,   roll: 0,  occhi: [0, .35],     sopr: [-.7, -1, -.7, -1], bocca: t => t > .6 && t < 2 ? voce(t) : 0 },
  { nome: 'triste',    durata: 2.6, yaw: -8,  pitch: 13,  roll: 7,  occhi: [-.2, -.7],   sopr: [.2, 1, .2, 1] },
  { nome: 'dubbioso',  durata: 2.4, yaw: 12,  pitch: 0,   roll: 10, occhi: [-.8, .1],    sopr: [1, 0, -.6, -.4] },
  { nome: 'ride',      durata: 2.6, yaw: 0,   pitch: -8,  roll: 0,  occhi: [0, 0],       sopr: [.6, .2, .6, .2],   bocca: risata, scossa: 2.5 },
];
export const DURATA = SCENE.reduce((s, x) => s + x.durata, 0);
const morbido = x => { x = Math.min(Math.max(x, 0), 1); return x * x * (3 - 2 * x); };

// Posa al tempo t (secondi). Gli occhi arrivano prima della testa.
export function posaDemo(t) {
  let u = ((t % DURATA) + DURATA) % DURATA, i = 0;
  while (i < SCENE.length - 1 && u >= SCENE[i].durata) u -= SCENE[i++].durata;
  const a = SCENE[(i + SCENE.length - 1) % SCENE.length], b = SCENE[i];
  const testa = morbido(u / .55), occhi = morbido(u / .22), viso = morbido(u / .35);
  const mix = (x, y, k) => x + (y - x) * k;
  const fine = morbido(u / .15) * morbido((b.durata - u) / .25);          // la bocca si richiude fra una scena e l'altra
  return {
    scena: b.nome,
    yaw: mix(a.yaw, b.yaw, testa) + 1.6 * Math.sin(t * .9),
    pitch: mix(a.pitch, b.pitch, testa) + 1.1 * Math.sin(t * 1.3 + 1) + (b.scossa ? b.scossa * Math.sin(u * 14) * fine : 0),
    roll: mix(a.roll, b.roll, testa) + 1.0 * Math.sin(t * .7 + 2),
    bocca: b.bocca ? Math.min(Math.max(b.bocca(u), 0), 1) * fine : 0,
    occhi: b.occhi.map((v, k) => mix(a.occhi[k], v, occhi)),
    sopr: b.sopr.map((v, k) => mix(a.sopr[k], v, viso)),
  };
}
