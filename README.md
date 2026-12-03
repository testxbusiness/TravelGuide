# TravelGuide

PWA mobile-first in HTML, CSS e JavaScript vanilla, predisposta per essere riutilizzata per altri viaggi. Il catalogo attuale riguarda **Amsterdam, 4–8 dicembre 2026**. Nessun backend, account o CDN. Il file `data/amsterdam-trip-2026.json` è la fonte dei dati del viaggio. Il Service Worker salva codice, dati, immagini, MapLibre, stile, sprite e glyph; gli archivi cartografici completi vengono scaricati su richiesta in IndexedDB.

Il repository è [testxbusiness/TravelGuide](https://github.com/testxbusiness/TravelGuide). Il nome dell'app installata resta **TravelGuide**; le schermate mostrano il viaggio caricato. Prima di riutilizzare l'app, sostituire il catalogo JSON, le immagini illustrative, le aree PMTiles e i GeoJSON, mantenendo stabili gli ID delle attività per preservare le modifiche locali.

## Avvio locale

```bash
python3 -m http.server 8000
```

Aprire `http://localhost:8000`. Il Service Worker richiede `localhost` o HTTPS; `file://` non funziona.

## Struttura dei dati

Il JSON fornito è stato importato in `data/amsterdam-trip-2026.json`. Contiene `trip`, `days`, `places`, `restaurants`, `foods`, `transport`, `bookings`, `checklist`, `budget`, `practicalInfo` e `sources`. Le 35 attività hanno un campo `id` aggiunto per associare modifiche personali all’attività giusta. I luoghi geolocalizzabili hanno `coordinates`, `coordinateSource` e `coordinatePrecision`; `maps/pois.geojson` è derivato dal JSON. Il Light Festival e il giro in bici non hanno un punto preciso nei dati, quindi sono elencati in `maps/unlocated.json` e non ricevono un marker fittizio.

Per importare una versione rivista del file sorgente:

```bash
python3 tools/prepare-trip.py /percorso/amsterdam-trip-2026.json
```

**Conservare gli `id` delle attività esistenti** quando si aggiorna il JSON: rigenerare un ID per un’attività rinominata o spostata nel file di base impedisce di riapplicare la sua modifica locale precedente. Aggiungere nuove attività con ID nuovi e unici. Aggiornare la lista `OFFLINE_FILES` in `sw.js` quando si aggiungono risorse e incrementare sempre `CACHE_VERSION` a ogni pubblicazione che modifica codice, dati o immagini.

Se si sostituisce il JSON, verificare e aggiornare le coordinate e i relativi link OpenStreetMap nel catalogo, poi eseguire `tools/build_pois.py`. Per nuovi luoghi si possono usare `tools/geocode_places.py` e `tools/refine_coordinates.py` come supporto alla ricerca, con revisione manuale dei risultati. Le cache di preparazione restano locali e non vengono pubblicate. `tools/build_routes.py` genera poi i percorsi GeoJSON reali. Gli script sono strumenti di preparazione: la PWA non geocodifica e non interroga il routing durante l'uso.

I prezzi e gli orari sono quelli presenti nel JSON fornito, con le qualificazioni “stima”, “da” e “da verificare”. Le fotografie locali sono illustrative e non rappresentano necessariamente il luogo della card. I link alle fonti e alle mappe richiedono Internet.

## Modifiche personali

Sul dispositivo, la chiave localStorage `amsterdam-personal-v1:amsterdam-2026-12` salva:

- orario iniziale e finale, giornata e completamento delle attività;
- checklist dei luoghi e dei cibi;
- conferme di prenotazione inserite esplicitamente dall’utente;
- inclusioni, quantità e importi del budget.

Il tema usa `amsterdam-theme`. La PWA migra le spunte della precedente versione della guida. Gli aggiornamenti della cache non cancellano `localStorage`. I dati personali restano nel browser del dispositivo: esportarli da **Pratico → I miei dati → Esporta JSON** prima di svuotare i dati di Safari o cambiare iPhone. **Importa JSON** valida formato e viaggio, quindi chiede conferma prima di sostituire le modifiche locali.

Gli orari nel programma e nelle schede **Prenotazioni** sono **proposti**. Nessuna prenotazione nel JSON iniziale è marcata confermata. Il pulsante “Ho una prenotazione confermata” richiede data e ora presenti nella prenotazione effettiva.

Il budget somma le attività selezionate e i trasporti presenti nel JSON; i campi per pasti, hotel, voli ed extra restano vuoti finché non vengono compilati. Il totale è indicativo e segnala le voci mancanti. I costi inseriti dall’utente non modificano il file sorgente.

## Deploy su Vercel

1. In Vercel usare **Add New → Project** e importare `testxbusiness/TravelGuide`.
2. Impostare **Framework Preset: Other**, la radice del repository come **Root Directory**, e lasciare vuoto il build command. Non sono necessarie variabili d’ambiente.
3. Lasciare **Output Directory** vuota: `index.html`, `sw.js`, `maps/` e `assets/` devono essere serviti dalla radice.
4. Pubblicare e aprire l’URL HTTPS.
5. Attendere **Offline pronta** prima di testare la modalità aereo.

`vercel.json` evita la cache HTTP del Service Worker e imposta i tipi del manifest e degli archivi PMTiles. `.vercelignore` esclude gli strumenti di preparazione e i file locali. Riferimento: [Vercel — build di siti statici](https://vercel.com/docs/builds#skipping-the-build-step).

### Controlli prima della pubblicazione

```bash
node --check app.js && node --check map.js && node --check sw.js
python3 tools/validate_release.py
```

I tre archivi occupano **46,7 MiB** in totale; il più grande è **32,9 MiB**. Ogni file è sotto la soglia di avviso di GitHub di 50 MiB e il progetto è sotto il limite di upload statico Vercel Hobby di 100 MB. Verificare nuovamente le dimensioni quando si generano mappe per altri viaggi. Riferimenti: [GitHub — file di grandi dimensioni](https://docs.github.com/en/repositories/working-with-files/managing-large-files/about-large-files-on-github), [Vercel — limiti](https://vercel.com/docs/limits).

Il repository pubblico contiene l'itinerario, le date, l'hotel e gli orari presenti nel catalogo del viaggio. Non contiene nomi dei viaggiatori, credenziali, chiavi API né prenotazioni confermate. Modifiche personali, conferme inserite nell'app ed esportazioni JSON restano sul dispositivo: non aggiungerle al repository. `.gitignore` esclude cache di preparazione, output dei test, ambienti locali e file di segreti.

## Preparazione delle mappe offline

La mappa usa **MapLibre GL JS** e archivi **Protomaps PMTiles** basati su OpenStreetMap. I tre estratti già inclusi sono Amsterdam (32,9 MiB), Zaanse Schans (8,3 MiB) e Schiphol (5,4 MiB), per **46,7 MiB** complessivi, con zoom nativo fino a 15. Gli zoom 16–17 ingrandiscono le tile del livello 15. L'app non scarica tile dai server pubblici OSM.

Per preparare nuove destinazioni:

1. Installare la [CLI PMTiles](https://docs.protomaps.com/pmtiles/cli) in locale.
2. Scegliere una [build Protomaps scaricabile](https://docs.protomaps.com/basemaps/downloads), aggiornare `maps/areas.json` con URL, data, versione, bounding box, centro e aree.
3. Eseguire:

```bash
python3 tools/build_map_archives.py --config maps/areas.json --pmtiles /percorso/pmtiles
```

Lo script estrae ogni area, esegue `pmtiles verify` e scrive `maps/manifest.json` con dimensione e hash SHA-256. `--reuse-existing` evita l'estrazione quando gli archivi sono già presenti, ma li riverifica. Portare i file `.pmtiles` nel deploy. Non usare scraping né download massivi dai tile server pubblici OSM.

MapLibre, PMTiles JS, font Noto Sans, sprite e stili si trovano in `assets/map/`, senza CDN. In `assets/map/vendor/` e `assets/map/sprites/` sono presenti le licenze. Mantenere sempre visibile l'attribuzione **© OpenStreetMap contributors · Protomaps**; i dati OSM sono soggetti a ODbL. I percorsi pedonali e ciclabili salvati in `maps/routes.geojson` provengono dal servizio [FOSSGIS OSRM](https://routing.openstreetmap.de/about.html), usato solo nella preparazione con limite di una richiesta al secondo. Per treno, metro, traghetto e tappe non instradate l'app segnala l'assenza del tracciato: non disegna linee rette come percorsi navigabili. Il routing dinamico offline non è implementato.

Nella sezione **Mappa → Gestione mappe offline**, scaricare ogni area singolarmente. La barra mostra il progresso; l'hash SHA-256 viene controllato prima del salvataggio e nuovamente alla riapertura. Si possono eliminare singole aree e richiedere storage persistente se il browser lo supporta. **Mappa pronta offline** compare soltanto quando tutti e tre gli archivi e tutte le risorse applicative risultano pronti. Lo spazio disponibile è una stima fornita dal browser. Evitare la modalità privata, che può eliminare IndexedDB.

La posizione GPS viene letta con `watchPosition` solo dopo il pulsante **La mia posizione**, resta nel dispositivo e non è salvata o inviata a terzi. Il monitoraggio si interrompe quando si lascia la mappa o si mette l'app in background. L'indicatore mostra la precisione dichiarata dal dispositivo. Con permesso negato o segnale assente la mappa resta consultabile manualmente.

## Installazione su iPhone

1. Aprire l’URL HTTPS in Safari e attendere **Offline pronta**. In **Mappa → Gestione mappe offline**, scaricare le aree desiderate e attendere **Mappa pronta offline** per avere tutte e tre le aree.
2. Toccare **Condividi → Aggiungi alla schermata Home → Aggiungi**. Se compare **Apri come app web**, lasciarlo attivo.
3. Aprire l’icona TravelGuide dalla schermata Home.

Riferimento: [Apple — aggiungere un sito alla schermata Home](https://support.apple.com/guide/iphone/bookmark-a-website-iph42ab2f3a7/ios).

## Test in modalità aereo

1. Online, aprire la PWA installata e attendere **Offline pronta**. Scaricare tutte e tre le aree e attendere **Mappa pronta offline**.
2. Modificare un orario, spostare un’attività, spuntare un luogo e un cibo, compilare una voce di budget. Esportare le modifiche.
3. Chiudere la PWA, attivare la modalità aereo e disattivare anche il Wi-Fi.
4. Riaprire l'icona. Controllare tutte le sezioni, le foto, il programma modificato, il budget e “Torna in hotel”. Aprire **Mappa**, cambiare area, filtrare giorno/categoria, ingrandire fino a zoom 17, controllare marker e percorsi. I link ad Apple Maps e Google Maps richiedono Internet.
5. Chiudere e riaprire: le modifiche devono restare. Provare l’importazione del JSON esportato.
6. Verificare anche GPS negato e segnale assente: l'app deve mostrare un messaggio e mantenere la mappa utilizzabile. Per gli aggiornamenti, pubblicare una nuova `CACHE_VERSION`, riaprire online e premere **Aggiorna ora**. Checklist, orari, budget e archivi IndexedDB devono restare.

Su iOS la cache o IndexedDB possono essere rimossi dal sistema per liberare spazio. In quel caso riaprire la PWA online e verificare lo stato di ogni area. Un test su iPhone e Android reali resta necessario per verificare installazione standalone, quota di storage e comportamento in modalità aereo.
