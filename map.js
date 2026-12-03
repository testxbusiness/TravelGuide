import * as maplibregl from '/assets/map/vendor/maplibre-gl.mjs';

const DB_NAME = 'amsterdam-offline-maps';
const DB_VERSION = 1;
const STORE = 'archives';
let map = null, watchId = null, position = null, accuracy = null, active = false;
let context = null, manifest = null, pois = null, routes = null, areaId = 'amsterdam';
let filterDate = 'all', filterCategory = 'all', markers = [], downloadController = null;
let verified = new Set();
const $ = selector => document.querySelector(selector);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const bytes = n => `${(n / 1048576).toFixed(1)} MB`;
const area = () => manifest.areas.find(item => item.id === areaId);
const catalogItem = id => [...context.catalog.places, ...context.catalog.restaurants].find(item => item.id === id);
const entriesForDate = date => context.catalog.days.flatMap(day => day.entries.map(entry => ({...entry, effectiveDate:context.personal.activities[entry.id]?.date || day.date}))).filter(entry => entry.effectiveDate === date);
const dayFor = id => context.catalog.days.filter(day => entriesForDate(day.date).some(entry => entry.placeIds.includes(id)));
const openDb = () => new Promise((resolve, reject) => {
  const request = indexedDB.open(DB_NAME, DB_VERSION);
  request.onupgradeneeded = () => request.result.createObjectStore(STORE, {keyPath:'id'});
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});
async function record(id) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).get(id);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  });
}
async function putRecord(value) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(value);
    tx.oncomplete = () => {db.close(); resolve();};
    tx.onerror = () => reject(tx.error);
  });
}
async function deleteRecord(id) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(id);
    tx.oncomplete = () => {db.close(); resolve();};
    tx.onerror = () => reject(tx.error);
  });
}
async function verify(item, stored, force = false) {
  if (!stored || stored.version !== manifest.version || stored.blob.size !== item.bytes) return false;
  if (!force && verified.has(item.id)) return true;
  const digest = await crypto.subtle.digest('SHA-256', await stored.blob.arrayBuffer());
  const hash = [...new Uint8Array(digest)].map(n => n.toString(16).padStart(2,'0')).join('');
  if (hash === item.sha256) verified.add(item.id);
  return hash === item.sha256;
}
function setStatus(message) { const el = $('#map-status'); if (el) el.textContent = message; }
async function refreshManagement() {
  if (!active) return;
  const rows = [];
  let complete = true;
  for (const item of manifest.areas) {
    const stored = await record(item.id);
    const good = await verify(item, stored);
    if (!good) complete = false;
    rows.push(`<div class="map-download-row"><div><strong>${esc(item.name)}</strong><small>${bytes(item.bytes)} · ${good ? 'Integrità verificata' : stored ? 'Da riscaricare: verifica non riuscita' : 'Da scaricare'}</small></div><div class="map-download-actions">${good ? `<button class="button secondary map-delete" data-area="${item.id}">Elimina</button>` : `<button class="button secondary map-download" data-area="${item.id}">Scarica</button>`}</div></div>`);
  }
  if (!active || !$('#map-downloads')) return false;
  $('#map-downloads').innerHTML = rows.join('');
  let estimate = null;
  try {estimate = await navigator.storage?.estimate?.();} catch {}
  const available = estimate?.quota && estimate?.usage != null ? Math.max(0, estimate.quota - estimate.usage) : null;
  $('#map-space').textContent = `Download complessivo ${bytes(manifest.totalBytes)} · Spazio disponibile: ${available === null ? 'non disponibile' : bytes(available)}`;
  $('#map-ready').textContent = complete && context.appCacheReady() ? 'Mappa pronta offline' : 'Mappa da completare per l’uso offline';
  $('#map-ready').classList.toggle('ready', complete && context.appCacheReady());
  $('#map-version').textContent = `Cartografia ${manifest.areas[0].sourceDate} · ${manifest.version} · zoom 0–15`;
  if (complete) setStatus('Tutte le aree sono salvate e verificate sul dispositivo.');
  return complete;
}
async function download(item) {
  if (downloadController) return;
  downloadController = new AbortController();
  const bar = $('#map-progress');
  bar.hidden = false; bar.value = 0;
  setStatus(`Download ${item.name}…`);
  try {
    const response = await fetch(item.file, {signal:downloadController.signal, cache:'no-store'});
    if (!response.ok || !response.body) throw new Error('Download non disponibile');
    const reader = response.body.getReader(), chunks = [];
    let received = 0;
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      chunks.push(value); received += value.byteLength;
      bar.value = Math.min(100, received / item.bytes * 100);
      setStatus(`${item.name}: ${bytes(received)} di ${bytes(item.bytes)}`);
    }
    const blob = new Blob(chunks, {type:'application/octet-stream'});
    if (!await verify(item, {blob, version:manifest.version}, true)) throw new Error('Integrità SHA-256 non valida');
    await putRecord({id:item.id, version:manifest.version, blob, downloadedAt:new Date().toISOString()});
    setStatus(`${item.name} salvata e verificata.`);
    await refreshManagement();
    if (item.id === areaId) await showArea();
  } catch (error) {setStatus(error.name === 'AbortError' ? 'Download interrotto.' : `Errore: ${error.message}`);}
  finally {downloadController = null; bar.hidden = true;}
}
function sourceFor(id, blob) {
  return {getKey: () => `idb://${id}`, async getBytes(offset, length, signal) {
    if (signal?.aborted) throw new DOMException('Interrotto','AbortError');
    return {data: await blob.slice(offset, offset + length).arrayBuffer()};
  }};
}
function destroyMap() {markers.forEach(m => m.remove()); markers = []; if (map) {map.remove(); map = null;}}
function circle(center, radius) {
  const points = [], lat = center[1] * Math.PI / 180;
  for (let i=0;i<=64;i++) {
    const angle = 2*Math.PI*i/64;
    points.push([center[0]+radius*Math.cos(angle)/(111320*Math.cos(lat)), center[1]+radius*Math.sin(angle)/111320]);
  }
  return {type:'Feature', geometry:{type:'Polygon',coordinates:[points]},properties:{}};
}
function distance(a,b) {
  const rad = Math.PI/180, dLat=(b[1]-a[1])*rad, dLon=(b[0]-a[0])*rad;
  const v=Math.sin(dLat/2)**2+Math.cos(a[1]*rad)*Math.cos(b[1]*rad)*Math.sin(dLon/2)**2;
  return Math.round(6371000*2*Math.atan2(Math.sqrt(v),Math.sqrt(1-v)));
}
function category(item) {
  if (item.category === 'hotel') return 'hotel';
  if (item.category === 'transport') return 'transport';
  if (['restaurant','cafe'].includes(item.category)) return 'food';
  return 'attraction';
}
function inArea(point) {const [w,s,e,n]=area().bbox; return point[0]>=w&&point[0]<=e&&point[1]>=s&&point[1]<=n;}
function daySequence(id) {
  if (filterDate === 'all') return null;
  const ids = [...new Set(entriesForDate(filterDate).flatMap(entry => entry.placeIds).filter(pid => catalogItem(pid)?.coordinates))];
  return ids.indexOf(id) + 1 || null;
}
function popupHtml(item) {
  const lines = [`<strong>${esc(item.name)}</strong>`,`<p>${esc(item.description || '')}</p>`];
  if (item.address) lines.push(`<p>📍 ${esc(item.address)}</p>`);
  const scheduled = context.catalog.days.flatMap(day => day.entries.filter(entry => entry.placeIds.includes(item.id)).map(entry => ({entry,date:context.personal.activities[entry.id]?.date || day.date})));
  if (scheduled.length) lines.push(`<p>Nel programma: ${scheduled.map(({entry,date}) => `${date.slice(8)}/12 ${context.personal.activities[entry.id]?.time || entry.time || 'ora da verificare'}`).map(esc).join(', ')}</p>`);
  lines.push(`<p>Orari: ${item.openingHours ? esc(typeof item.openingHours === 'string' ? item.openingHours : JSON.stringify(item.openingHours)) : 'da verificare'}</p>`);
  if (item.price) lines.push(`<p>Prezzo famiglia: ${item.price.status === 'from' ? 'da ' : ''}${esc(Number(item.price.familyTotal).toLocaleString('it-IT',{style:'currency',currency:'EUR'}))} · ${item.price.status === 'published' ? 'pubblicato, ricontrollare' : 'da verificare'}</p>`);
  if (item.budgetPerPerson) lines.push(`<p>Budget per persona: ${esc(item.budgetPerPerson.map(n => Number(n).toLocaleString('it-IT',{style:'currency',currency:'EUR'})).join('–'))} · stima</p>`);
  if (!item.price && !item.budgetPerPerson) lines.push('<p>Prezzo: da verificare</p>');
  if (position) lines.push(`<p>Distanza in linea d’aria: ${distance(position,item.coordinates)} m</p>`);
  if (item.coordinatePrecision === 'area') lines.push('<p>Punto indicativo dell’area.</p>');
  return lines.join('');
}
function renderMarkers() {
  if (!map) return;
  markers.forEach(m => m.remove()); markers=[];
  for (const feature of pois.features) {
    const item = catalogItem(feature.properties.id);
    if (!item || !inArea(item.coordinates)) continue;
    const cat = category(item);
    if (filterCategory !== 'all' && filterCategory !== cat) continue;
    if (filterDate !== 'all' && !dayFor(item.id).some(d => d.date === filterDate) && item.id !== 'hotel') continue;
    const node = document.createElement('button'); node.type='button'; node.className = `map-marker ${cat}`;
    if (context.personal.visited.includes(item.id) || context.catalog.days.some(day => day.entries.some(entry => entry.placeIds.includes(item.id) && context.personal.activities[entry.id]?.completed))) node.classList.add('visited');
    node.innerHTML = `<span>${daySequence(item.id) || ({hotel:'H',transport:'T',food:'F',attraction:'•'}[cat])}</span>`;
    node.setAttribute('aria-label',item.name);
    const marker = new maplibregl.Marker({element:node,anchor:'bottom'}).setLngLat(item.coordinates)
      .setPopup(new maplibregl.Popup({offset:18,maxWidth:'280px'}).setHTML(popupHtml(item))).addTo(map);
    markers.push(marker);
  }
}
function renderRoutes() {
  if (!map?.getSource('routes')) return;
  const selected = routes.features.filter(f => filterDate === 'all' || (f.properties.date === filterDate && entriesForDate(filterDate).some(e => e.placeIds.includes(f.properties.from)) && entriesForDate(filterDate).some(e => e.placeIds.includes(f.properties.to))));
  map.getSource('routes').setData({type:'FeatureCollection',features:selected});
}
function renderTransfers() {
  const days = context.catalog.days.filter(day => filterDate === 'all' || day.date === filterDate);
  const target = $('#map-transfers');
  if (!target) return;
  target.innerHTML = days.map(day => `<div><strong>${esc(day.date.slice(8))} dicembre</strong> · ${esc(day.transport || 'Collegamenti da verificare')} <small>Tracciato non disponibile sulla mappa.</small></div>`).join('');
}
function updateGps() {
  if (!map || !position) return;
  const point={type:'Feature',geometry:{type:'Point',coordinates:position},properties:{}};
  map.getSource('gps-point')?.setData(point);
  map.getSource('gps-accuracy')?.setData(circle(position,accuracy || 0));
  $('#gps-status').textContent = `GPS attivo · precisione ±${Math.round(accuracy || 0)} m`;
}
function stopGps() {
  if (watchId !== null) navigator.geolocation.clearWatch(watchId);
  watchId = null; position = null; accuracy = null;
}
function startGps() {
  if (!navigator.geolocation) {$('#gps-status').textContent='GPS non supportato.';return;}
  if (watchId !== null) {if (position) map?.easeTo({center:position,zoom:15});return;}
  $('#gps-status').textContent='Ricerca posizione…';
  watchId = navigator.geolocation.watchPosition(result => {
    if (!active) return;
    position=[result.coords.longitude,result.coords.latitude]; accuracy=result.coords.accuracy;
    updateGps(); renderMarkers();
    if (!startGps.centered) {map?.easeTo({center:position,zoom:15}); startGps.centered=true;}
  }, error => {
    $('#gps-status').textContent = error.code === 1 ? 'Permesso GPS negato. Puoi usare la mappa manualmente.' : 'Segnale GPS assente o non disponibile.';
    if (error.code === 1) stopGps();
  }, {enableHighAccuracy:true,maximumAge:5000,timeout:15000});
}
async function showArea(preserveView = false) {
  const view = preserveView && map ? {center:map.getCenter(), zoom:map.getZoom()} : null;
  destroyMap();
  const item=area(), stored=await record(item.id), good=await verify(item,stored);
  if (!active) return;
  $('#map-canvas').innerHTML='';
  if (!good) {$('#map-canvas').innerHTML='<div class="map-empty">Scarica questa area per visualizzare la cartografia offline.</div>';return;}
  const protocol=new pmtiles.Protocol();
  protocol.add(new pmtiles.PMTiles(sourceFor(item.id,stored.blob)));
  maplibregl.addProtocol('pmtiles',protocol.tile);
  const theme=document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  const style=await (await fetch(`/assets/map/style-${theme}.json`)).json();
  style.glyphs = location.origin + style.glyphs;
  style.sprite = location.origin + style.sprite;
  style.sources.base.url=`pmtiles://idb://${item.id}`;
  map=new maplibregl.Map({container:'map-canvas',style,center:view?.center || item.center,zoom:view?.zoom || item.zoom,maxZoom:17,minZoom:0,attributionControl:false});
  map.addControl(new maplibregl.NavigationControl({showCompass:false}),'top-right');
  map.addControl(new maplibregl.AttributionControl({compact:false}),'bottom-right');
  map.on('load',() => {
    map.addSource('routes',{type:'geojson',data:{type:'FeatureCollection',features:[]}});
    map.addLayer({id:'walking-routes',type:'line',source:'routes',filter:['==',['get','mode'],'foot'],paint:{'line-color':'#ee7557','line-width':4,'line-opacity':0.85}});
    map.addLayer({id:'cycling-routes',type:'line',source:'routes',filter:['==',['get','mode'],'bike'],paint:{'line-color':'#20a58e','line-width':4,'line-dasharray':[2,1]}});
    map.addSource('gps-accuracy',{type:'geojson',data:{type:'FeatureCollection',features:[]}});
    map.addLayer({id:'gps-accuracy',type:'fill',source:'gps-accuracy',paint:{'fill-color':'#3489d1','fill-opacity':0.18}});
    map.addSource('gps-point',{type:'geojson',data:{type:'FeatureCollection',features:[]}});
    map.addLayer({id:'gps-point',type:'circle',source:'gps-point',paint:{'circle-radius':8,'circle-color':'#1675cd','circle-stroke-width':3,'circle-stroke-color':'white'}});
    renderRoutes(); renderMarkers(); renderTransfers(); updateGps();
  });
  map.on('error',event => setStatus(`Errore cartografia: ${event.error?.message || 'sconosciuto'}`));
}
function renderShell() {
  const days=context.catalog.days;
  $('#map-root').innerHTML=`<div class="map-head"><div><p class="eyebrow">Esplora la città</p><h1 class="page-title">Mappa offline</h1><p class="page-lead">Amsterdam, Zaanse Schans e Schiphol, sempre a portata di mano.</p></div><span id="map-ready" class="map-ready">Verifica mappe…</span></div>
  <div class="map-toolbar"><label>Area<select id="map-area">${manifest.areas.map(a=>`<option value="${a.id}">${esc(a.name)}</option>`).join('')}</select></label><label>Giornata<select id="map-day"><option value="all">Tutte</option>${days.map(d=>`<option value="${d.date}">${esc(d.date.slice(8))} dicembre</option>`).join('')}</select></label><label>Categoria<select id="map-category"><option value="all">Tutte</option><option value="hotel">Hotel</option><option value="attraction">Attrazioni</option><option value="food">Gusto</option><option value="transport">Trasporti</option></select></label></div>
  <div class="map-frame"><div id="map-canvas" class="map-canvas"></div><div class="map-floating"><button id="map-locate" class="button secondary" type="button">◎ La mia posizione</button><button id="map-hotel" class="button secondary" type="button">⌂ Torna in hotel</button></div></div><p id="gps-status" class="map-gps" role="status">GPS spento · posizione elaborata solo sul dispositivo.</p>
  <p class="map-legend"><span>● Percorso a piedi</span><span>◆ Percorso in bici</span><span>✓ Luogo visitato</span></p>
  <p class="map-limits">I tracciati mostrati sono percorsi salvati in anticipo. La mappa non fornisce navigazione dinamica.</p><div id="map-transfers" class="map-transfers"></div>
  <section class="map-management"><h2>Gestione mappe offline</h2><p id="map-version"></p><p id="map-space"></p><div id="map-downloads"></div><progress id="map-progress" max="100" value="0" hidden></progress><p id="map-status" role="status"></p><button id="map-persist" class="button secondary" type="button">Richiedi storage persistente</button><p class="map-license">© OpenStreetMap contributors · Protomaps. Percorsi: FOSSGIS OSRM / OpenStreetMap. Dati ODbL.</p></section>`;
  $('#map-area').value=areaId; $('#map-day').value=filterDate; $('#map-category').value=filterCategory;
  $('#map-area').onchange=event=>{areaId=event.target.value;showArea();};
  $('#map-day').onchange=event=>{filterDate=event.target.value;renderMarkers();renderRoutes();renderTransfers();};
  $('#map-category').onchange=event=>{filterCategory=event.target.value;renderMarkers();};
  $('#map-locate').onclick=startGps;
  $('#map-hotel').onclick=()=>{areaId='amsterdam';$('#map-area').value=areaId;showArea().then(()=>{const center=()=>{map?.easeTo({center:catalogItem('hotel').coordinates,zoom:15});setStatus('Hotel centrato sulla mappa. Il percorso dalla tua posizione non è disponibile offline.');};if(map?.loaded())center();else map?.once('load',center);});};
  $('#map-downloads').onclick=async event=>{
    const button=event.target.closest('button'); if (!button) return;
    const item=manifest.areas.find(a=>a.id===button.dataset.area);
    if (button.classList.contains('map-download')) await download(item);
    if (button.classList.contains('map-delete')) {await deleteRecord(item.id);verified.delete(item.id);await refreshManagement();if(item.id===areaId)showArea();}
  };
  $('#map-persist').onclick=async()=>{
    if (!navigator.storage?.persist) {setStatus('Storage persistente non supportato su questo dispositivo.');return;}
    setStatus(await navigator.storage.persist() ? 'Storage persistente concesso.' : 'Storage persistente non concesso; conserva spazio libero sul dispositivo.');
  };
}
export async function mount(ctx) {
  active=true;context=ctx;
  try {
    [manifest,pois,routes]=await Promise.all(['/maps/manifest.json','/maps/pois.geojson','/maps/routes.geojson'].map(async url=>{
      const response=await fetch(url);if(!response.ok)throw new Error(`Risorsa mancante: ${url}`);return response.json();
    }));
    if (!active) return;
    renderShell();await refreshManagement();await showArea();
  } catch(error) {if(active) $('#map-root').innerHTML=`<p class="map-error">Mappa non disponibile: ${esc(error.message)}</p>`;}
}
export function unmount() {active=false;downloadController?.abort();stopGps();startGps.centered=false;destroyMap();context=null;}
export function refresh() {if(active && manifest && context){renderMarkers();refreshManagement();}}
document.addEventListener('visibilitychange', () => {if (document.hidden) stopGps();});
document.addEventListener('app-theme-change', () => {if (active && manifest) showArea(true);});
