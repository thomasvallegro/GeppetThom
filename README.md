# GeppetThom

Da una scultura (testa + mandibola) a un **pupazzo a corda con mandibola mobile**, pronto da stampare in 3D e da simulare in SolidCraft.
Gira interamente nel browser (GitHub Pages): apri la pagina, carica il modello, scarica lo ZIP.

**Pagina:** https://thomasvallegro.github.io/GeppetThom/

## Cosa fa
1. Legge un OBJ di Nomad con almeno due oggetti (testa e mandibola) oppure due STL.
2. Scala la testa a 100 mm di larghezza e ne ricava un guscio cavo (voxel + distanza + level set), anche se la mesh ha piccoli buchi.
3. Taglia la mandibola dove la testa la tocca lungo la corsa verticale.
4. Costruisce: fronte e calotta della testa, asta con capocorda, puleggia, collo-asta cavo (250 mm), manico a manicotto con scanalatura, anello da dito.
5. Il filo teso apre la bocca, il filo lasco la chiude (il ritorno e' affidato a un elastico, da montare: non e' modellato).
6. Controlla le collisioni lungo la corsa e le riporta nel report.
7. Esporta STL (frame originale e Z-up per SolidCraft), `report.json`, `config.json` e `solidcraft_batch.json` (giunti, collegamenti di moto, studio di moto).

## Uso
- Online: https://thomasvallegro.github.io/GeppetThom/
- Locale: `python3 -m http.server` nella cartella del repo e apri `http://localhost:8000`.
- Da riga di comando (Node 20+): `node test/run_node.mjs modello.obj cartella_uscita`

## Avatar con webcam e overlay per OBS
La pagina `avatar/` muove testa, mascella rigida, occhi e sopracciglia con la webcam (MediaPipe Face Landmarker: posa della testa e blendshape).
Accetta file `.obj` propri: a ogni oggetto si assegna un ruolo (testa, mascella, occhi, sopracciglia, fisso), proposto dal nome. Servono oggetti separati,
asse Y verso l'alto e volto verso +Z. I colori letti sono quelli per vertice (in Blender: opzione *Colors* dell'esportazione OBJ), non le texture.
Il modello caricato resta nella memoria del browser e compare anche nell'overlay aperto dallo stesso browser.
Il video resta nel browser; three.js, MediaPipe e il modello di tracciamento vengono caricati da internet.

- **Cattura finestra (metodo semplice):** sfondo *Verde*, **Apri overlay**, poi in OBS *Cattura finestra* con filtro *Chroma key*. La finestra deve restare visibile.
- **Sorgente browser (sfondo trasparente):** **Copia link** e incollalo in una *Sorgente browser*. OBS di norma non concede la webcam a queste sorgenti: chiudilo e avvialo con `open -a OBS --args --enable-media-stream` (macOS), e consentigli la fotocamera in Impostazioni di Sistema. Provato con OBS 33.0.3 su un solo Mac.
- **Senza webcam:** il pupazzo si muove da solo con una sequenza di espressioni in loop (`demo.js`); quando la webcam trova il volto, segue quello. Si disattiva con `demo=0` nel link.
- **Dimensione:** *Dimensione avatar* rimpicciolisce il modello nella pagina, per lasciare margine a movimenti e ombra.
- **Audio registrato:** il volume della voce di un file apre la mascella, con pose ed espressioni casuali (`audio.js`). Durante la riproduzione ha la precedenza su webcam e demo.
- **Ombra:** intensita', sfocatura, distanza e tonalita' seguono il contorno dell'avatar; serve lo sfondo trasparente.
- **Comandi in OBS:** tasto destro sulla fonte, *Interagisci*, clic sull'avatar: compaiono gli stessi comandi del sito (webcam, calibrazione, demo, regolazioni) e restano salvati. Finche' sono aperti si vedono anche in scena.

## Limiti noti (leggili)
- I valori iniziali dei parametri sono tarati su **un solo modello**. Le ancore principali (posizione z dell'asta, palato, volta cranica, quota della mandibola) vengono rilevate dalla geometria; le altre sono offset dal palato e dall'asta (vedi `DEFAULTS` in `src/core.js`). Su teste molto diverse vanno controllate: il report mostra ogni ancora e le collisioni.
- Orientamento atteso: Y su, volto verso +Z (esportazione di Nomad). Altri orientamenti non sono ancora gestiti.
- Non sono dimensionati l'elastico di ritorno, la boccola dove il filo gira a 90 gradi, il carico laterale sull'asta; le tolleranze sono teoriche (nessuna prova di stampa).
- La collisione e' calcolata solo con le booleane (volume di intersezione), non con una simulazione dinamica.
- La mesh del guscio e' pesante (centinaia di migliaia di triangoli): lo ZIP puo' superare i 100 MB.
- Il rapporto di trasmissione puleggia (17 gradi/mm) nello script SolidCraft e' approssimato.

## SolidCraft
Nel ZIP, `solidcraft_batch.json` contiene i comandi (`file.insert_mesh`, `joint.*`, `motion.study`). Sostituisci `{DIR}` con il percorso assoluto di `z_up_solidcraft` ed eseguili in ordine, ad esempio con il server MCP di SolidCraft o con `solidcraft-cli run`.

## Licenza
MIT. Librerie incluse in `vendor/`: manifold-3d (Apache-2.0), three.js (MIT).
