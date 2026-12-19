// Guida PDF personalizzata: stampa, assemblaggio e appendice SolidCraft. Tutti i numeri derivano dal modello generato.
import { Doc } from './pdf.js';

const RHO = 1.24; // PLA, g/cm3
const f1 = (x) => (Math.round(x * 10) / 10).toString().replace('.', ',');
const f0 = (x) => Math.round(x).toString();
const NAME = { head: 'Testa con collo (fronte)', cap: 'Calotta posteriore', jaw: 'Mandibola', handle: 'Manico', ring: 'Anello da dito', pulley: 'Puleggia', capocorda: 'Capocorda', rod: 'Asta di riferimento (filamento)' };
const fits = (d, bed) => { const a = [...d].sort((x, y) => y - x), b = [...bed].sort((x, y) => y - x); return a.every((v, i) => v <= b[i]); };

export function buildGuide({ report, anchors, cfg, stats, images = [], title = 'il tuo pupazzo', beds = [[220, 220, 250], [256, 256, 256]] }) {
  const doc = new Doc('guida personalizzata'); const n = report.numbers; const a = anchors; const S = stats;
  const m = (k) => S[k].vol / 1000 * RHO;               // massa a pieno, g
  const yTotal = S.head.dims[1];
  // ---- copertina
  doc.y -= 30; doc.text('GeppetThom', 54, doc.y - 30, 32, { bold: true, color: [0.75, 0.45, 0.1] }); doc.y -= 52;
  doc.p('Guida personalizzata: stampa e assemblaggio', { size: 16, bold: true }); doc.gap(4);
  doc.p(`Generata dal modello "${n.headObject}" (testa) e "${n.jawObject}" (mandibola), scalato a ${f0(cfg.headWidth)} mm di larghezza. Tutti i numeri qui sotto vengono dal tuo modello e dai parametri usati; le raccomandazioni di stampa sono indicazioni generali (PLA, ugello 0,4 mm), non risultati di prove di stampa.`);
  for (const im of images.slice(0, 1)) doc.image(im.data, im.w, im.h, 330, im.caption);
  doc.h2('Come funziona');
  doc.p(`Tirando il filo la mandibola scende di ${f1(n.jawStroke)} mm e la bocca si apre; con il filo lasco un elastico la richiude. L\'anello da dito si sposta di ${f1(n.ringTravel)} mm: i primi ${f1(cfg.slack)} mm sono lasco della corda, il resto muove la mandibola (rapporto ${String(n.ringJawRatio).replace('.', ',')}). Il filo parte dal capocorda sull\'asta, passa sulla puleggia, entra nell\'asta del collo e ne esce da un foro laterale a ${f1(cfg.neckLen / 2)} mm dalla base del cranio, dove sta il manico.`);
  if (images.length > 1) { doc.need(330); doc.h2('Il tuo modello in immagini'); for (const im of images.slice(1)) doc.image(im.data, im.w, im.h, im.maxW || 300, im.caption); }
  // ---- pezzi
  doc.h1('1. Pezzi e stampa');
  const rows = [['Pezzo', 'Ingombro X x Y x Z (mm)', 'Volume (cm3)', 'Massa a pieno (g)']];
  for (const k of Object.keys(NAME)) if (k !== 'rod') rows.push([NAME[k], `${f1(S[k].dims[0])} x ${f1(S[k].dims[1])} x ${f1(S[k].dims[2])}`, f1(S[k].vol / 1000), f1(m(k))]);
  doc.table(rows, [190, 150, 70, 80]);
  doc.p(`Massa a pieno = volume x ${RHO} g/cm3 (PLA): è un limite superiore, con riempimento ridotto il peso scende. Massa mandibola con asta e capocorda: circa ${f1(m('jaw') + m('capocorda') + 0.3)} g.`);
  doc.h2('Ingombri e stampante');
  const hd = S.head.dims;
  doc.p(`La testa con il collo misura ${f0(hd[0])} x ${f0(hd[1])} x ${f0(hd[2])} mm (la dimensione lunga è il collo di ${f0(cfg.neckLen)} mm).`);
  for (const b of beds) doc.ul([`Volume ${b.join(' x ')} mm: ${fits(hd, b) ? 'ENTRA' : 'NON ENTRA'}`]);
  if (!beds.some(b => fits(hd, b))) doc.p(`Non entra in nessuno dei volumi indicati. Opzioni: (1) usare per il collo un tubo o tondino esterno da ${f0(cfg.neckR * 2)} mm, ricavando il foro per il filo; (2) tagliare il collo in due tratti e incollarli con una camicia interna; (3) accorciare "Lunghezza asta" nei parametri e rigenerare. Con un collo più corto cambia anche la quota dell\'uscita del filo: ricontrolla il report.`);
  doc.need(160); doc.h2('Orientamento e impostazioni consigliate');
  doc.table([
    ['Pezzo', 'Orientamento', 'Supporti', 'Note'],
    ['Testa con collo', `appoggiata sul piano di taglio posteriore (z=${f0(cfg.cutZ)}), volto verso l\'alto, collo orizzontale`, 'solo sotto il collo e le sporgenze del mento', 'Il foro del collo e i fori da 3 mm devono restare liberi.'],
    ['Calotta', 'sul piano di taglio, cupola in alto', 'no', 'Si incolla alla testa lungo il taglio.'],
    ['Mandibola', 'sulla faccia più piatta (verifica nello slicer)', 'ad albero, se servono', "Il foro cieco dell\'asta (2 mm) deve restare aperto."],
    ['Manico', 'verticale', 'no', `Foro interno ${f1(cfg.handleBoreR * 2)} mm: prova la scorrevolezza sul collo prima di incollare.`],
    ['Anello', 'piatto', 'no', 'Controlla che il dito passi: diametro interno ' + f0(cfg.ringIn * 2) + ' mm.'],
    ['Puleggia, capocorda', 'piatti', 'no', 'Piccoli: altezza layer 0,12-0,16 mm.'],
  ], [90, 170, 100, 130]);
  doc.ul(['PLA, ugello 0,4 mm, layer 0,2 mm (0,12-0,16 per i pezzi piccoli).', `Pareti: il guscio è spesso ${f1(cfg.wall)} mm, quindi con 4-6 perimetri il pezzo è quasi pieno: riempimento 10-15%.`, 'Prima stampa di prova consigliata: manico e anello (piccoli, veloci) per verificare le tolleranze della tua stampante.']);
  // ---- materiali
  doc.h1('2. Materiali');
  const rodLen = a.capocordaY + 3 - (a.jawTopY - 14);
  const cordLen = Math.hypot(a.capocordaY - a.pulleyY, a.rodZ - a.pulleyZ) + Math.abs(a.pulleyZ - a.neckZ) + (a.pulleyY - n.neckExitY) + cfg.ringDrop + n.ringTravel + 200;
  doc.ul([
    `Asta: filamento da 1,75 mm, lungo circa ${f0(rodLen)} mm (dall\'incastro nella mandibola al capocorda, più un po' di margine; tagliala a misura dopo la prova).`,
    `Perno della puleggia: filamento da 1,75 mm, circa 10 mm (le due guance distano circa 7 mm).`,
    `Filo: nylon o filo da pesca intrecciato, circa ${f0(Math.ceil(cordLen / 100) * 100)} mm (percorso stimato + 200 mm per nodi e mano; stima, non misura).`,
    'Elastico di ritorno: vedi la sezione 4.',
    'Colla cianoacrilica o per PLA; piccola punta da 2 e da 3 mm per pulire i fori.',
    'Facoltativo: boccola o piccolo anello metallico dove il filo gira di 90 gradi (sul bordo del foro laterale).',
  ]);
  // ---- assemblaggio
  doc.h1('3. Assemblaggio');
  doc.ol([
    `Pulisci i fori: foro dell\'asta ${f1(cfg.holeR * 2)} mm (mandibola, palato, tubo guida), fori del filo ${f1(cfg.cordHole * 2)} mm, perno puleggia. Prova il filamento da 1,75 in ognuno: deve scorrere senza forzare.`,
    `Puleggia: infila il perno da 1,75 mm tra le due guance sulla piastra sopra il palato (a z=${f1(a.pulleyZ)} mm, y=${f1(a.pulleyY)} mm nel sistema del modello). Una goccia di colla sulle guance, mai sulla puleggia: deve girare libera.`,
    `Asta nella mandibola: incolla il filamento nel foro cieco della mandibola (profondità circa 14 mm). Fai passare l\'asta nel tubo guida del palato e verifica che la mandibola scorra su e giù di ${f1(n.jawStroke)} mm senza strisciare sui bordi.`,
    `Capocorda: infilalo sull\'asta alla quota y=${f1(a.capocordaY)} mm (${f1(cfg.capocordaUp)} mm sopra il palato) e bloccalo con colla. Ha il foro per il nodo del filo e un gancio per l\'elastico.`,
    "Elastico: un capo sul gancio del capocorda, l\'altro sul perno in alto nel cranio (foro da 2 mm nel supporto sotto la volta). Dimensionalo con la sezione 4.",
    'Prova a secco con la testa ancora aperta: con la calotta tolta e il filo provvisorio controlla che la mandibola si apra e si chiuda.',
    `Filo: nodo nel capocorda, gola della puleggia, foro da 3 mm verso il collo, giù nel foro interno dell\'asta fino all\'uscita laterale a ${f1(cfg.neckLen / 2)} mm dalla base del cranio, fuori dal foro, giù per la scanalatura del manico, nodo nell\'anello.`,
    `Manico: infilalo sul collo (gioco di ${f1(cfg.handleBoreR - cfg.neckR)} mm sul raggio) e allinea il foro radiale con l\'uscita del filo. Bloccalo con colla o con un perno prima di usarlo.`,
    'Chiudi la testa: incolla la calotta lungo il piano di taglio. Fallo per ultimo, dopo il collaudo del meccanismo.',
    `Regola il lasco: con l\'anello a riposo la mandibola deve essere chiusa e il filo lasco di circa ${f1(cfg.slack)} mm. Sposta il nodo dell\'anello finché la bocca inizia ad aprirsi dopo quella corsa.`,
  ]);
  // ---- elastico
  doc.h1('4. Elastico di ritorno');
  const mj = m('jaw') + m('capocorda') + 0.3;
  doc.p(`Il modello non dimensiona l\'elastico: serve una prova. La parte mobile (mandibola, asta, capocorda) pesa circa ${f1(mj)} g. Obiettivo indicativo: con bocca chiusa l\'elastico deve tirare almeno ${f0(mj * 1.5)} gf (grammi forza), cioè 1,5 volte il peso della parte mobile; a bocca aperta non troppo più di ${f0(mj * 3)} gf, altrimenti il filo fa fatica. Come misurare: aggancia un dinamometro o una bilancia da cucina al capocorda e leggi la forza nelle due posizioni (chiusa e aperta di ${f1(n.jawStroke)} mm). Se è troppo debole accorcia l\'elastico; se è troppo forte usane uno più lungo o più sottile. Questi valori sono una regola pratica, non una verifica.`);
  doc.h2('Problemi frequenti');
  const angC = Math.atan2(Math.abs(a.rodZ - a.pulleyZ), a.capocordaY - a.pulleyY) * 180 / Math.PI, angO = Math.atan2(Math.abs(a.rodZ - a.pulleyZ), a.capocordaY - n.jawStroke - a.pulleyY) * 180 / Math.PI;
  doc.ul(['La mandibola si incastra: i pezzi sono stampati con tolleranze strette; lima il bordo oppure aumenta il gioco e rigenera.', `L\'asta si piega: il filo forma ${f0(angC)} gradi (chiusa) e ${f0(angO)} gradi (aperta) rispetto all\'asta, quindi c\'è carico laterale. Allunga il tubo guida o sposta la puleggia (parametri "Puleggia sopra palato" e "dz").`, "Il filo si sfilaccia sul foro laterale: usa una boccola o un anellino.", "La bocca non si chiude: elastico troppo debole o attrito sull\'asta."]);
  // ---- report
  doc.h1('5. I tuoi numeri');
  doc.table([['Valore', 'Numero']].concat(
    Object.entries(a).map(([k, v]) => [`Ancora ${k}`, f1(v)]),
    [['Corsa mandibola', f1(n.jawStroke) + ' mm'], ['Corsa anello', f1(n.ringTravel) + ' mm'], ['Rapporto anello/mandibola', String(n.ringJawRatio)], ['Offset anello/mandibola', f1(n.ringJawOffset) + ' mm'], ['Uscita filo (y)', f1(n.neckExitY) + ' mm']]), [260, 140]);
  doc.h2('Controlli di collisione (calcolati)');
  doc.table([['Controllo', 'Sovrapposizione', 'Esito']].concat(report.checks.map(c => [c.name, c.mm3 + ' mm3', c.ok ? 'OK' : 'DA CONTROLLARE'])), [260, 90, 90]);
  doc.p('Questi controlli misurano solo l\'intersezione tra solidi in alcune posizioni della corsa; non sostituiscono la prova fisica.');
  // ---- appendice SolidCraft (solo in questa guida)
  doc.h1('Appendice A. Come ho messo i giunti in SolidCraft');
  doc.p('Sezione una tantum, inserita su richiesta in questa guida: spiega come è stato montato l\'assieme in SolidCraft per simulare il movimento. Lo script solidcraft_batch.json nello ZIP contiene gli stessi comandi con i numeri del tuo modello.');
  doc.ol([
    "Importo gli STL Z-su (cartella z_up_solidcraft) con file.insert_mesh, uno per pezzo: ogni pezzo diventa un componente con occorrenza \"Nome:1\". Il server MCP può leggere solo le cartelle consentite all\'agente.",
    'Fisso la testa al mondo con occurrence.ground (occurrence "Testa:1", grounded true).',
    'Raggruppo i pezzi che si muovono insieme con joint.rigid_group: testa + calotta + manico (fermi) e mandibola + capocorda + asta (si muovono insieme).',
    `Anello: giunto "slider" tra Manico e Anello (joint.create), con z = [0, 0, -1] su entrambi i lati, flip true e limiti [0, ${f1(n.ringTravel)}] mm. Con questo asse un valore positivo sposta il pezzo verso il basso.`,
    `Mandibola: giunto slider tra Testa e Mandibola, stesso asse, limiti [0, ${f1(n.jawStroke)}] mm.`,
    `Puleggia: giunto "revolute" tra Testa e Puleggia sul punto [0, ${f1(-a.pulleyZ)}, ${f1(a.pulleyY)}] con asse [1, 0, 0]. Nel frame Z-su le coordinate del modello (x, y, z) diventano (x, -z, y).`,
    `Collegamenti di moto (joint.motion_link): anello -> mandibola con ratio ${n.ringJawRatio} e offset ${f1(n.ringJawOffset)} mm (la mandibola resta ferma finché l\'anello non ha recuperato il lasco di ${f1(cfg.slack)} mm; i limiti la fermano a 0 e a ${f1(n.jawStroke)}); mandibola -> puleggia con ratio 17 gradi/mm (valore approssimato).`,
    `Studio di moto (motion.study): chiave sull\'anello con punti [[0,0],[10,0],[30,${f1(n.ringTravel)}],[40,${f1(n.ringTravel)}],[60,0]] su 60 passi.`,
    'Per vedere dentro: inspect.section sul piano YZ a x=0; per la GIF motion.export_animation con camera di lato (yaw -1,5708). Il numero di fotogrammi è il parametro "samples".',
  ]);
  doc.h2('Cose da sapere');
  doc.ul(['motion.interference non funziona sui corpi mesh: i contatti non sono controllati in SolidCraft, vale il controllo di questa guida.', "L\'elastico non è modellato: nella simulazione la mandibola segue l\'anello in entrambi i sensi.", "Il server MCP in modalità headless può riavviarsi: in tal caso cambia la cartella temporanea e vanno ricaricati i pezzi.", 'Esegui i comandi in ordine; sostituisci {DIR} con il percorso assoluto della cartella z_up_solidcraft.']);
  doc.h2('Estratto dei comandi');
  doc.code(`file.insert_mesh   path={DIR}/testa.stl  name=Testa   (idem per gli altri pezzi)
occurrence.ground  occurrence=Testa:1  grounded=true
joint.rigid_group  occurrences=[Testa:1, Calotta:1, Manico:1]
joint.rigid_group  occurrences=[Mandibola:1, Capocorda:1, Asta:1]
joint.create       type=slider name=Anello flip=true  a=Manico:1  b=Anello:1  z=[0,0,-1]  limits=[[0,${f1(n.ringTravel)}]]
joint.create       type=slider name=Mandibola flip=true a=Testa:1 b=Mandibola:1 z=[0,0,-1] limits=[[0,${f1(n.jawStroke)}]]
joint.create       type=revolute name=Puleggia a=Testa:1 b=Puleggia:1 point=[0,${f1(-a.pulleyZ)},${f1(a.pulleyY)}] z=[1,0,0]
joint.motion_link  a=Anello b=Mandibola ratio=${n.ringJawRatio} offset=${f1(n.ringJawOffset)}
joint.motion_link  a=Mandibola b=Puleggia ratio=17`);
  return doc.build();
}
