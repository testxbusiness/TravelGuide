const icons = {
  home: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2.2 4.8-4.8 2.2 2.2-4.8z"/>',
  route: '<circle cx="6" cy="18" r="2"/><circle cx="18" cy="6" r="2"/><path d="M8 18h6a4 4 0 0 0 0-8h-4a4 4 0 0 1 0-8"/>',
  food: '<path d="M4 3v7a3 3 0 0 0 6 0V3M7 3v18m11-18c-2 2-3 5-3 8h4V3zm1 8v10"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  moon: '<path d="M20 15.5A8 8 0 0 1 8.5 4 8.5 8.5 0 1 0 20 15.5z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/>',
  close: '<path d="M5 5l14 14M19 5 5 19"/>',
  pin: '<path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0z"/><circle cx="12" cy="10" r="2.5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>'
};
const svg = name => `<svg viewBox="0 0 24 24" aria-hidden="true">${icons[name] || icons.info}</svg>`;
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const euros = value => new Intl.NumberFormat('it-IT', {style:'currency',currency:'EUR'}).format(value);
const shortDate = value => new Intl.DateTimeFormat('it-IT', {day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(value + 'T12:00:00Z'));
const fullDate = value => new Intl.DateTimeFormat('it-IT', {day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(value + 'T12:00:00Z'));
const safeUrl = value => { try { const url = new URL(value); return url.protocol === 'https:' ? url.href : null; } catch { return null; } };
const appleMap = address => 'https://maps.apple.com/?q=' + encodeURIComponent(address);
const googleMap = address => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(address);
const validTime = value => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
const validDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value + 'T12:00:00Z'));
const amount = value => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value)) && Number(value) >= 0 ? Number(value) : null;
const main = document.querySelector('#main');
const offlineButton = document.querySelector('#offline-button');
const offlineLabel = document.querySelector('#offline-label');
const offlineDialog = document.querySelector('#offline-dialog');
const updateDialog = document.querySelector('#update-dialog');
const bookingDialog = document.querySelector('#booking-dialog');
const pages = ['home','itinerary','explore','map','food','practical','checklist'];
let mapModule = null;
const practicalTabs = [['hotel','Hotel'],['transport','Trasporti'],['excursion','Escursione'],['bike','Bici'],['budget','Budget'],['bookings','Prenotazioni'],['data','I miei dati']];
const categoryNames = {hotel:'Hotel',transport:'Trasporti',sight:'Luoghi',market:'Mercati',museum:'Musei',experience:'Esperienze',excursion:'Fuori città',park:'Parchi'};
const state = {
  catalog:null, entries:[], personal:null, storageKey:null, page:'home', day:0,
  filter:'Tutti', search:'', practical:'hotel', waiting:null,
  offline:{completed:0,total:11,ready:false,error:false,version:'—'}
};

function toast(message) {
  const box = document.querySelector('#toast');
  box.textContent = message;
  box.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => box.classList.remove('show'), 3200);
}
function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  localStorage.setItem('amsterdam-theme', theme);
  const button = document.querySelector('#theme-button');
  button.innerHTML = svg(theme === 'dark' ? 'sun' : 'moon');
  button.setAttribute('aria-label', theme === 'dark' ? 'Attiva modalità chiara' : 'Attiva modalità scura');
  document.querySelector('meta[name="theme-color"]').content = theme === 'dark' ? '#111c1f' : '#f6f3ed';
  document.dispatchEvent(new Event('app-theme-change'));
}
setTheme(localStorage.getItem('amsterdam-theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
document.querySelector('#theme-button').addEventListener('click', () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'));
document.querySelectorAll('.close-dialog').forEach(button => {
  button.innerHTML = svg('close');
  button.addEventListener('click', () => button.closest('dialog').close());
});
document.querySelectorAll('[data-icon]').forEach(node => node.innerHTML = svg(node.dataset.icon));

function savePersonal() {
  localStorage.setItem(state.storageKey, JSON.stringify(state.personal));
}
function defaultPersonal(catalog) {
  const priced = catalog.places.filter(place => Number(place.price?.familyTotal) > 0).map(place => place.id);
  const transport = Object.fromEntries(catalog.transport.map(item => [item.id,item]));
  return {
    version:1,
    activities:{},
    visited:[],
    foods:[],
    bookings:{},
    budget:{
      includedPlaces:priced,
      airportTrainReturn:transport.airport_train?.familyReturn ?? null,
      zaanseTrainReturn:transport.zaan_train?.familyReturn ?? null,
      gvbTicketsCount:catalog.budget.gvbGroupTicketsScenario ?? 0,
      gvbTicketPrice:transport.gvb_group?.familyTotal ?? null,
      extras:{meals:null,hotel:null,flights:null,other:null}
    }
  };
}
function normalizePersonal(raw, catalog) {
  const result = defaultPersonal(catalog);
  if (!raw || typeof raw !== 'object') return result;
  const entryIds = new Set(state.entries.map(entry => entry.id));
  const dayDates = new Set(catalog.days.map(day => day.date));
  const placeIds = new Set(catalog.places.map(place => place.id));
  const foodIds = new Set(catalog.foods.map(food => food.id));
  const bookingIds = new Set(catalog.bookings.map(booking => booking.id));
  for (const [id, edit] of Object.entries(raw.activities || {})) {
    if (!entryIds.has(id) || !edit || typeof edit !== 'object') continue;
    const clean = {};
    if (dayDates.has(edit.date)) clean.date = edit.date;
    if (validTime(edit.time)) clean.time = edit.time;
    if (edit.endTime === null || validTime(edit.endTime)) clean.endTime = edit.endTime;
    if (typeof edit.completed === 'boolean') clean.completed = edit.completed;
    result.activities[id] = clean;
  }
  result.visited = [...new Set((Array.isArray(raw.visited) ? raw.visited : []).filter(id => placeIds.has(id)))];
  result.foods = [...new Set((Array.isArray(raw.foods) ? raw.foods : []).filter(id => foodIds.has(id)))];
  for (const [id, booking] of Object.entries(raw.bookings || {})) {
    if (!bookingIds.has(id) || booking?.status !== 'confirmed') continue;
    if (!validDate(booking.confirmedDate) || !validTime(booking.confirmedTime)) continue;
    result.bookings[id] = {
      status:'confirmed', confirmedDate:booking.confirmedDate, confirmedTime:booking.confirmedTime,
      reference:typeof booking.reference === 'string' ? booking.reference.slice(0,120) : ''
    };
  }
  const incoming = raw.budget || {};
  const priced = new Set(result.budget.includedPlaces);
  if (Array.isArray(incoming.includedPlaces)) result.budget.includedPlaces = [...new Set(incoming.includedPlaces.filter(id => priced.has(id)))];
  for (const key of ['airportTrainReturn','zaanseTrainReturn','gvbTicketPrice']) {
    if (incoming[key] !== undefined) result.budget[key] = amount(incoming[key]);
  }
  if (incoming.gvbTicketsCount !== undefined) {
    const count = amount(incoming.gvbTicketsCount);
    result.budget.gvbTicketsCount = count === null ? 0 : Math.min(Math.floor(count),100);
  }
  for (const key of ['meals','hotel','flights','other']) {
    if (incoming.extras && incoming.extras[key] !== undefined) {
      result.budget.extras[key] = incoming.extras[key] === null || incoming.extras[key] === '' ? null : amount(incoming.extras[key]);
    }
  }
  return result;
}
function migrateLegacy(catalog) {
  const old = localStorage.getItem('visited-' + catalog.trip.id) || localStorage.getItem('amsterdam-visited');
  if (!old) return null;
  try {
    const aliases = {annafrank:'anne',lightfestival:'light'};
    const visited = JSON.parse(old).map(id => aliases[id] || id);
    return {visited};
  } catch { return null; }
}
function findPlace(id) {
  return state.catalog.places.find(place => place.id === id) || state.catalog.restaurants.find(place => place.id === id);
}
function effective(entry) {
  return {...entry, ...state.personal.activities[entry.id]};
}
function dayEntries(date) {
  return state.entries.map(effective).filter(entry => entry.date === date)
    .sort((a,b) => (a.time || '').localeCompare(b.time || '') || a.sequence - b.sequence);
}
function maps(address) {
  if (!address) return '<span class="badge warn">Indirizzo da verificare</span>';
  return `<div class="map-actions"><a class="button" href="${appleMap(address)}" target="_blank" rel="noopener noreferrer" aria-label="Apri ${esc(address)} in Apple Maps; richiede Internet">Apple Maps ↗</a><a class="button" href="${googleMap(address)}" target="_blank" rel="noopener noreferrer" aria-label="Apri ${esc(address)} in Google Maps; richiede Internet">Google Maps ↗</a><span class="small muted">Internet necessaria per aprire le mappe</span></div>`;
}
function sources(ids = []) {
  const links = [...new Set(ids)].map(id => {
    const source = state.catalog.sources[id];
    const url = safeUrl(source?.url);
    return url ? `<a class="source-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer">Fonte ${esc(id)} ↗</a>` : '';
  }).filter(Boolean);
  return links.length ? `<div class="source-links">${links.join('')}<span>Verificate il ${esc(state.catalog.lastReviewed)}</span></div>` : '';
}
function header(kicker,title,lead) {
  return `<p class="eyebrow">${esc(kicker)}</p><h1 class="page-title">${esc(title)}</h1><p class="page-lead">${esc(lead)}</p>`;
}
function dayChips() {
  return `<div class="day-strip" aria-label="Giorni del viaggio">${state.catalog.days.map((day,index) => `<button type="button" class="day-chip ${index === state.day ? 'active' : ''}" data-day="${index}" aria-pressed="${index === state.day}">${esc(shortDate(day.date))}</button>`).join('')}</div>`;
}
function bookingForEntry(entry) {
  return state.catalog.bookings.find(booking => entry.placeIds?.includes(booking.placeId));
}
function statusForEntry(entry) {
  const booking = bookingForEntry(entry);
  if (booking) {
    const confirmed = state.personal.bookings[booking.id];
    return confirmed ? `Prenotazione confermata: ${shortDate(confirmed.confirmedDate)} alle ${confirmed.confirmedTime}` : 'Orario proposto · prenotazione non confermata';
  }
  if (entry.kind === 'user_confirmed') return 'Orario fornito dalla famiglia';
  if (entry.kind === 'user_confirmed_approx') return 'Orario indicativo fornito dalla famiglia';
  if (entry.kind === 'restaurant_unconfirmed') return 'Ristorante non confermato';
  return 'Orario proposto';
}
function activityCard(entry) {
  const places = (entry.placeIds || []).map(findPlace).filter(Boolean);
  const addresses = places.map(place => `<div class="activity-address"><strong>${esc(place.name)}</strong><span>${esc(place.address || 'Indirizzo da verificare')}</span>${place.address ? maps(place.address) : ''}</div>`).join('');
  return `<article class="card activity-card ${entry.completed ? 'is-complete' : ''}">
    <div class="activity-top"><span class="time-badge">${esc(entry.time || '—')}${entry.endTime ? '–' + esc(entry.endTime) : ''}</span><span class="badge ${statusForEntry(entry).includes('non conferm') ? 'warn' : ''}">${esc(statusForEntry(entry))}</span></div>
    <h3>${esc(entry.title)}</h3>
    ${entry.note ? `<p class="note">${esc(entry.note)}</p>` : ''}
    ${addresses || '<p class="note">Luogo e indirizzo da definire.</p>'}
    <div class="activity-controls">
      <label class="inline-check"><input type="checkbox" data-complete="${esc(entry.id)}" aria-label="Completa ${esc(entry.title)}" ${entry.completed ? 'checked' : ''}> Completata</label>
      <details class="edit-details"><summary aria-label="Modifica orario o giorno: ${esc(entry.title)}">Modifica orario o giorno</summary>
        <form data-activity-form="${esc(entry.id)}" class="edit-grid">
          <label class="field">Inizio<input type="time" name="time" value="${esc(entry.time || '')}" required></label>
          <label class="field">Fine (facoltativa)<input type="time" name="endTime" value="${esc(entry.endTime || '')}"></label>
          <label class="field">Giorno<select name="date">${state.catalog.days.map(day => `<option value="${esc(day.date)}" ${day.date === entry.date ? 'selected' : ''}>${esc(fullDate(day.date))}</option>`).join('')}</select></label>
          <button class="button primary" type="submit">Salva modifica</button>
        </form>
      </details>
    </div>
  </article>`;
}
function airportNotice(day) {
  if (day.date !== state.catalog.trip.endDate) return '';
  const transfer = dayEntries(day.date).find(entry => entry.title.toLocaleLowerCase('it-IT').includes('partenza verso aeroporto'));
  const time = transfer?.time ? ' alle ' + transfer.time : '';
  return `<div class="airport-alert" role="note"><strong>Trasferimento in aeroporto${esc(time)}</strong><p>Volo di ritorno alle ${esc(state.catalog.trip.departure.localTime)}. ${esc(state.catalog.practicalInfo.returnPlan)}</p></div>`;
}
function dayPanel(day) {
  const entries = dayEntries(day.date);
  return `<div class="day-panel"><div class="day-panel-head"><p class="card-tag">${esc(fullDate(day.date))}</p><h2 class="section-title">${esc(day.title)}</h2></div>
    ${airportNotice(day)}
    <div class="day-details"><div><strong>Come muoversi</strong><p>${esc(day.transport)}</p></div><div><strong>Alternativa</strong><p>${esc(day.alternative)}</p></div></div>
    <div class="activity-list">${entries.length ? entries.map(activityCard).join('') : '<p class="callout">Nessuna attività prevista: puoi spostarne una da un altro giorno.</p>'}</div>
  </div>`;
}
function hero() {
  const {trip} = state.catalog;
  const count = trip.travelers.adults + trip.travelers.teenagers;
  const dates = Number(trip.startDate.slice(8)) + '–' + fullDate(trip.endDate);
  return `<section class="hero"><img src="/assets/amsterdam-evening.jpg" alt="Canale di Amsterdam al crepuscolo"><div class="hero-content"><p class="eyebrow">${esc(dates)} · ${count} persone</p><h1>${esc(trip.title)}</h1><p>Il vostro viaggio, giorno dopo giorno.</p><div class="hero-meta"><span>${state.catalog.days.length} giorni</span><span>Amsterdam Noord</span><span>Guida offline</span></div></div></section>`;
}
function renderHome() {
  return hero() + `<div class="section-head"><h2 class="section-title">Il programma del giorno</h2><button class="text-link" type="button" data-go="itinerary">Tutto l’itinerario →</button></div>${dayChips()}${dayPanel(state.catalog.days[state.day])}`;
}
function renderItinerary() {
  return header('Il viaggio','Il vostro itinerario','Orari proposti modificabili; le prenotazioni sono confermate solo se le registrate voi.') + dayChips() + dayPanel(state.catalog.days[state.day]);
}
function placeImage(place) {
  return ['museum','experience'].includes(place.category) ? '/assets/amsterdam-evening.jpg' : '/assets/amsterdam-day.jpg';
}
function priceText(place) {
  if (!place.price) return 'Prezzo da verificare';
  const prefix = place.price.status === 'from' ? 'Da ' : '';
  return prefix + euros(place.price.familyTotal) + ' per la famiglia';
}
function bookingRequirement(place) {
  if (state.personal.bookings[place.id]?.status === 'confirmed') return 'Confermata da te';
  return {
    required_unconfirmed:'Biglietto richiesto · non confermato',
    recommended_unconfirmed:'Prenotazione consigliata · non confermata',
    optional_unconfirmed:'Prenotazione facoltativa · non confermata',
    not_required:'Prenotazione non richiesta'
  }[place.bookingStatus] || null;
}
function placeCard(place) {
  return `<article class="card place-card" data-search-text="${esc((place.name + ' ' + place.zone + ' ' + place.category).toLocaleLowerCase('it-IT'))}">
    <img class="card-image" src="${placeImage(place)}" alt="Fotografia illustrativa di Amsterdam">
    <div class="card-body"><p class="card-tag">${esc(categoryNames[place.category] || place.category)} · ${esc(place.zone || '')}</p>
      <h3>${esc(place.name)}</h3><p>${esc(place.description || '')}</p>
      <p class="place-address">${esc(place.address || 'Indirizzo da verificare')}</p>
      <div class="info-chips"><span class="badge">${esc(priceText(place))}</span>${bookingRequirement(place) ? `<span class="badge ${place.bookingStatus === 'not_required' || state.personal.bookings[place.id] ? '' : 'warn'}">${esc(bookingRequirement(place))}</span>` : ''}${place.openingHours ? `<span class="badge warn">Orario: ${esc(place.openingHours)} · verificare</span>` : ''}</div>
      ${place.price?.note ? `<p class="note">${esc(place.price.note)}</p>` : ''}
      ${place.notes?.length ? `<p class="note">${esc(place.notes.join(' '))}</p>` : ''}
      ${maps(place.address)}
      ${place.bookingUrl && safeUrl(place.bookingUrl) ? `<a class="text-link" href="${esc(place.bookingUrl)}" target="_blank" rel="noopener noreferrer">Biglietti ufficiali ↗ · Internet necessaria</a>` : ''}
      ${sources(place.sourceIds)}
    </div>
  </article>`;
}
function renderExplore() {
  const categories = ['Tutti', ...new Set(state.catalog.places.map(place => place.category))];
  const places = state.filter === 'Tutti' ? state.catalog.places : state.catalog.places.filter(place => place.category === state.filter);
  return header('Luoghi e musei','Esplora Amsterdam','Tutti i luoghi del file, anche quelli fuori dall’itinerario.') +
    `<label class="field search-field">Cerca un luogo<input id="place-search" type="search" value="${esc(state.search)}" placeholder="Museo, quartiere, mercato…"></label>
    <div class="filter-row" aria-label="Categorie">${categories.map(category => `<button class="filter ${state.filter === category ? 'active' : ''}" data-filter="${esc(category)}" type="button" aria-pressed="${state.filter === category}">${esc(categoryNames[category] || category)}</button>`).join('')}</div>
    <div class="grid explore-grid">${places.map(placeCard).join('')}</div><p id="search-empty" class="callout" hidden>Nessun luogo corrisponde alla ricerca.</p>`;
}
function restaurantCard(restaurant) {
  const range = restaurant.budgetPerPerson;
  return `<article class="card info-row"><p class="card-tag">${esc(restaurant.zone)} · ${esc(restaurant.category)}</p><h3>${esc(restaurant.name)}</h3><p>${esc(restaurant.description)}</p><p class="place-address">${esc(restaurant.address)}</p>
    <span class="badge warn">Stima: ${range ? euros(range[0]) + '–' + euros(range[1]) + ' a persona' : 'prezzo da verificare'}</span>
    <p class="note">${state.personal.bookings[restaurant.id] ? 'Prenotazione confermata da te; verifica i dettagli nella sezione Prenotazioni.' : 'Disponibilità e prenotazione da verificare.'}</p>${maps(restaurant.address)}
    ${restaurant.website && safeUrl(restaurant.website) ? `<a class="text-link" href="${esc(restaurant.website)}" target="_blank" rel="noopener noreferrer">Sito del locale ↗ · Internet necessaria</a>` : ''}${sources(restaurant.sourceIds)}
  </article>`;
}
function renderFood() {
  const tried = new Set(state.personal.foods);
  return header('Sapori del viaggio','Gusto','Ristoranti e cibi da provare, con una lista personale che resta sul dispositivo.') +
    `<div class="section-head"><h2 class="section-title">Ristoranti e caffè</h2></div><div class="grid">${state.catalog.restaurants.map(restaurantCard).join('')}</div>
    <div class="section-head"><h2 class="section-title">Cibi da provare</h2><span class="badge">${tried.size} / ${state.catalog.foods.length}</span></div>
    <div class="stack">${state.catalog.foods.map(food => `<div class="card check-row"><input id="food-${esc(food.id)}" type="checkbox" data-food="${esc(food.id)}" ${tried.has(food.id) ? 'checked' : ''}><label for="food-${esc(food.id)}"><strong>${esc(food.name)}</strong><span>${esc(food.description)} · ${esc(food.where)}</span></label></div>`).join('')}</div>`;
}
function hotelContent() {
  const hotel = findPlace(state.catalog.trip.hotelId);
  const metro = state.catalog.transport.find(item => item.id === 'metro');
  const ferry = state.catalog.transport.find(item => item.id === 'ferry');
  return `<article class="card info-row"><p class="card-tag">Torna in hotel</p><h3>${esc(hotel.name)}</h3><p class="place-address">${esc(hotel.address)}</p><p>${esc(hotel.description)}</p>${hotel.notes?.map(note => `<p class="note">${esc(note)}</p>`).join('') || ''}${maps(hotel.address)}${sources(hotel.sourceIds)}</article>
  <div class="grid" style="margin-top:12px"><article class="card info-row"><h3>Metro 52 · Noorderpark</h3><p>${esc(metro?.description || 'Percorso da verificare.')}</p>${maps(findPlace('noorderpark')?.address)}</article>
  <article class="card info-row"><h3>Traghetto F2 · IJplein</h3><p>${esc(ferry?.description || 'Servizio da verificare.')}</p>${maps(findPlace('ijplein')?.address)}</article></div>`;
}
function transportContent() {
  return `<div class="stack">${state.catalog.transport.map(item => {
    const cost = item.familyReturn ?? item.familyTotal ?? item.familyOneWay;
    const label = cost === undefined ? 'Costo da verificare' : (item.familyReturn !== undefined ? 'A/R famiglia: ' : item.familyOneWay !== undefined ? 'Solo andata famiglia: ' : 'Famiglia: ') + euros(cost);
    return `<article class="card info-row"><h3>${esc(item.name)}</h3><p>${esc(item.description)}</p><span class="badge ${item.status === 'estimate' || item.status === 'from' ? 'warn' : ''}">${esc(label)}${item.status === 'estimate' ? ' · stima' : item.status === 'from' ? ' · da' : ''}</span>${sources(item.sourceIds)}</article>`;
  }).join('')}</div>`;
}
function excursionContent() {
  return `<div class="grid"><div>${placeCard(findPlace('zaanse'))}</div><div>${placeCard(findPlace('dekat'))}</div></div>`;
}
function bikeContent() {
  return placeCard(findPlace('bike'));
}
function budgetTotal() {
  const b = state.personal.budget;
  const attractions = state.catalog.places.filter(place => b.includedPlaces.includes(place.id)).reduce((sum,place) => sum + (Number(place.price?.familyTotal) || 0),0);
  const transport = (b.airportTrainReturn || 0) + (b.zaanseTrainReturn || 0) + (b.gvbTicketPrice || 0) * b.gvbTicketsCount;
  const extras = Object.values(b.extras).reduce((sum,value) => sum + (value || 0),0);
  return {attractions,transport,extras,total:attractions + transport + extras};
}
function numberInput(label,key,value,extra = false) {
  return `<label class="field">${esc(label)}<input type="number" min="0" step="0.01" inputmode="decimal" data-budget-${extra ? 'extra' : 'amount'}="${esc(key)}" value="${value === null ? '' : esc(value)}" placeholder="Da inserire"></label>`;
}
function renderBudget() {
  const budget = state.personal.budget;
  const prices = state.catalog.places.filter(place => Number(place.price?.familyTotal) > 0);
  const totals = budgetTotal();
  const missing = Object.entries(budget.extras).filter(([,value]) => value === null).map(([key]) => ({meals:'pasti',hotel:'hotel',flights:'voli',other:'altri extra'}[key]));
  return `<div class="card summary-card"><p class="card-tag">Totale familiare calcolato</p><strong id="budget-total">${euros(totals.total)}</strong><p>Attrazioni ${euros(totals.attractions)} · trasporti ${euros(totals.transport)} · spese inserite ${euros(totals.extras)}</p><p class="note">${missing.length ? 'Non include ancora: ' + missing.join(', ') + '.' : 'Include tutte le voci che hai inserito.'} Prezzi e stime da riconfermare.</p><p class="note">Esclusi dal preventivo iniziale: ${esc(state.catalog.budget.excludes.join(', '))}.</p></div>
  <div class="section-head"><h2 class="section-title">Attrazioni e attività</h2></div><div class="stack">${prices.map(place => `<label class="card budget-choice"><input type="checkbox" data-budget-place="${esc(place.id)}" ${budget.includedPlaces.includes(place.id) ? 'checked' : ''}><span><strong>${esc(place.name)}</strong><small>${euros(place.price.familyTotal)} · ${place.price.status === 'from' ? 'da' : 'prezzo pubblicato'}</small></span></label>`).join('')}</div>
  <div class="section-head"><h2 class="section-title">Trasporti</h2></div><div class="card form-card"><div class="form-grid">
    ${numberInput('Treno aeroporto A/R', 'airportTrainReturn', budget.airportTrainReturn)}
    ${numberInput('Treno Zaanse Schans A/R · stima', 'zaanseTrainReturn', budget.zaanseTrainReturn)}
    ${numberInput('Biglietto GVB gruppo 24 ore', 'gvbTicketPrice', budget.gvbTicketPrice)}
    <label class="field">Numero biglietti GVB<input type="number" min="0" max="100" step="1" inputmode="numeric" data-budget-count value="${budget.gvbTicketsCount}"></label>
  </div></div>
  <div class="section-head"><h2 class="section-title">Altre spese</h2></div><div class="card form-card"><div class="form-grid">
    ${numberInput('Pasti', 'meals', budget.extras.meals, true)}
    ${numberInput('Hotel', 'hotel', budget.extras.hotel, true)}
    ${numberInput('Voli', 'flights', budget.extras.flights, true)}
    ${numberInput('Altri extra', 'other', budget.extras.other, true)}
  </div><p class="note">I campi vuoti non entrano nel totale. ${esc(state.catalog.budget.note)}</p></div>`;
}
function proposedBooking(booking) {
  const matching = state.entries.find(entry => entry.placeIds?.includes(booking.placeId) && entry.originalDate === booking.proposedDate);
  const edited = matching ? effective(matching) : null;
  return {date:edited?.date || booking.proposedDate,time:edited?.time || booking.proposedTime};
}
function bookingContent() {
  return `<p class="callout">${esc(state.catalog.practicalInfo.bookingWarning)}</p><div class="stack">${[...state.catalog.bookings].sort((a,b) => a.priority - b.priority).map(booking => {
    const place = findPlace(booking.placeId);
    const proposed = proposedBooking(booking);
    const confirmed = state.personal.bookings[booking.id];
    return `<article class="card info-row"><p class="card-tag">Priorità ${booking.priority}</p><h3>${esc(place?.name || booking.placeId)}</h3>
      <p><strong>Proposta:</strong> ${esc(fullDate(proposed.date))} · ${esc(proposed.time)}</p>
      ${confirmed ? `<p class="confirmed-line"><strong>Confermata da te:</strong> ${esc(fullDate(confirmed.confirmedDate))} · ${esc(confirmed.confirmedTime)}${confirmed.reference ? ' · Rif. ' + esc(confirmed.reference) : ''}</p>` : '<span class="badge warn">Prenotazione non confermata</span>'}
      <div class="booking-actions"><button class="button ${confirmed ? '' : 'primary'}" type="button" data-booking-confirm="${esc(booking.id)}">${confirmed ? 'Modifica conferma' : 'Ho una prenotazione confermata'}</button>
      ${confirmed ? `<button class="button" type="button" data-booking-remove="${esc(booking.id)}">Rimuovi conferma</button>` : ''}</div>
      ${place?.bookingUrl && safeUrl(place.bookingUrl) ? `<a class="text-link" href="${esc(place.bookingUrl)}" target="_blank" rel="noopener noreferrer">Apri biglietti o prenotazione ↗ · Internet necessaria</a>` : ''}
    </article>`;
  }).join('')}</div>`;
}
function dataContent() {
  return `<div class="card info-row"><h3>Le tue modifiche</h3><p>Orari, giornate, attività completate, visite, cibi, budget e prenotazioni confermate sono salvati su questo dispositivo.</p><div class="booking-actions"><button id="export-data" class="button primary" type="button">Esporta JSON</button><label class="field">Importa JSON<input id="import-data" type="file" accept=".json,application/json"></label></div><p class="note">L’importazione sostituisce le modifiche locali dopo una conferma. Il file deve appartenere a questo viaggio.</p></div><div class="card info-row" style="margin-top:12px"><h3>Informazioni utili</h3><p>Emergenze: ${esc(state.catalog.practicalInfo.emergencyNumber)}</p>${state.catalog.practicalInfo.offlineAdvice.map(item => `<p class="note">${esc(item)}</p>`).join('')}</div>`;
}
function renderPractical() {
  const content = {
    hotel:hotelContent,transport:transportContent,excursion:excursionContent,bike:bikeContent,
    budget:renderBudget,bookings:bookingContent,data:dataContent
  }[state.practical]();
  return header('Tutto a portata di mano','Info pratiche','Hotel, collegamenti, budget e prenotazioni.') +
    `<div class="subnav" aria-label="Argomenti pratici">${practicalTabs.map(([key,label]) => `<button class="filter ${state.practical === key ? 'active' : ''}" type="button" data-practical="${key}" aria-pressed="${state.practical === key}">${label}</button>`).join('')}</div>${content}`;
}
function renderChecklist() {
  const visited = new Set(state.personal.visited);
  const list = state.catalog.checklist.map(item => findPlace(item.placeId)).filter(Boolean);
  return header('I vostri ricordi','Luoghi visitati','Spuntate le tappe fatte; la lista resta su questo dispositivo.') +
    `<div class="card summary-card"><strong>${visited.size} / ${list.length}</strong><p>luoghi esplorati</p><div class="progress-track" role="progressbar" aria-label="Luoghi visitati" aria-valuenow="${visited.size}" aria-valuemin="0" aria-valuemax="${list.length}"><div class="progress-fill" style="width:${list.length ? visited.size/list.length*100 : 0}%"></div></div></div>
    <div class="section-head"><h2 class="section-title">La vostra lista</h2></div><div class="stack">${list.map(place => `<div class="card check-row"><input id="visited-${esc(place.id)}" type="checkbox" data-visited="${esc(place.id)}" ${visited.has(place.id) ? 'checked' : ''}><label for="visited-${esc(place.id)}"><strong>${esc(place.name)}</strong><span>${esc(place.zone || '')} · ${esc(categoryNames[place.category] || place.category)}</span></label></div>`).join('')}</div>`;
}
function render() {
  if (!state.catalog) return;
  mapModule?.unmount();
  main.innerHTML = {
    home:renderHome,itinerary:renderItinerary,explore:renderExplore,food:renderFood,
    map:() => '<div id="map-root"><div class="loading-state"><span class="loading-spinner"></span><p>Prepariamo la mappa…</p></div></div>',
    practical:renderPractical,checklist:renderChecklist
  }[state.page]();
  document.querySelectorAll('[data-nav]').forEach(button => {
    const active = button.dataset.nav === state.page;
    button.classList.toggle('active',active);
    if (active) button.setAttribute('aria-current','page');
    else button.removeAttribute('aria-current');
  });
  if (state.page === 'explore') applySearch();
  if (state.page === 'map') import('/map.js').then(module => {
    if (state.page !== 'map') return;
    mapModule = module;
    module.mount({catalog:state.catalog, personal:state.personal, appCacheReady:() => state.offline.ready});
  }).catch(error => {main.textContent = `Mappa non disponibile: ${error.message}`;});
}
function navigate(page) {
  if (!pages.includes(page)) return;
  state.page = page;
  history.replaceState(null,'','#' + page);
  render();
  scrollTo({top:0,behavior:'smooth'});
}
function applySearch() {
  const query = state.search.toLocaleLowerCase('it-IT').trim();
  let shown = 0;
  document.querySelectorAll('.place-card').forEach(card => {
    const visible = card.dataset.searchText.includes(query);
    card.hidden = !visible;
    if (visible) shown++;
  });
  const empty = document.querySelector('#search-empty');
  if (empty) empty.hidden = shown > 0;
}
document.querySelector('#hotel-shortcut').addEventListener('click', () => {
  state.practical = 'hotel';
  navigate('practical');
});
document.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.dataset.nav || button.dataset.go) navigate(button.dataset.nav || button.dataset.go);
  if (button.dataset.day !== undefined) {state.day = Number(button.dataset.day);render();}
  if (button.dataset.filter) {state.filter = button.dataset.filter;render();}
  if (button.dataset.practical) {state.practical = button.dataset.practical;render();}
  if (button.dataset.bookingConfirm) openBooking(button.dataset.bookingConfirm);
  if (button.dataset.bookingRemove) {
    delete state.personal.bookings[button.dataset.bookingRemove];
    savePersonal();render();toast('Conferma rimossa');
  }
  if (button.id === 'export-data') exportPersonal();
});
document.addEventListener('input', event => {
  if (event.target.id === 'place-search') {state.search = event.target.value;applySearch();}
});
document.addEventListener('change', event => {
  const target = event.target;
  const toggle = (key,id) => {
    const set = new Set(state.personal[key]);
    target.checked ? set.add(id) : set.delete(id);
    state.personal[key] = [...set];
    savePersonal();render();
  };
  if (target.dataset.complete) {
    const edit = state.personal.activities[target.dataset.complete] || {};
    state.personal.activities[target.dataset.complete] = {...edit,completed:target.checked};
    savePersonal();render();toast(target.checked ? 'Attività completata' : 'Attività riaperta');
  }
  if (target.dataset.visited) {toggle('visited',target.dataset.visited);toast('Checklist aggiornata');}
  if (target.dataset.food) {toggle('foods',target.dataset.food);toast('Cibi da provare aggiornati');}
  if (target.dataset.budgetPlace) {
    const set = new Set(state.personal.budget.includedPlaces);
    target.checked ? set.add(target.dataset.budgetPlace) : set.delete(target.dataset.budgetPlace);
    state.personal.budget.includedPlaces = [...set];
    savePersonal();render();
  }
  if (target.dataset.budgetAmount) {
    state.personal.budget[target.dataset.budgetAmount] = target.value === '' ? null : amount(target.value);
    savePersonal();render();
  }
  if (target.dataset.budgetExtra) {
    state.personal.budget.extras[target.dataset.budgetExtra] = target.value === '' ? null : amount(target.value);
    savePersonal();render();
  }
  if (target.hasAttribute('data-budget-count')) {
    state.personal.budget.gvbTicketsCount = Math.min(100,Math.floor(amount(target.value) ?? 0));
    savePersonal();render();
  }
  if (target.id === 'import-data') importPersonal(target.files?.[0]).finally(() => {target.value = '';});
});
document.addEventListener('submit', event => {
  const form = event.target;
  if (!form.dataset.activityForm) return;
  event.preventDefault();
  const id = form.dataset.activityForm;
  const values = new FormData(form);
  const time = values.get('time'), endTime = values.get('endTime') || null, date = values.get('date');
  if (!validTime(time) || (endTime && (!validTime(endTime) || endTime < time)) || !state.catalog.days.some(day => day.date === date)) {
    toast('Controlla orario e giornata');return;
  }
  const previous = state.personal.activities[id] || {};
  state.personal.activities[id] = {...previous,time,endTime,date};
  savePersonal();render();toast('Programma aggiornato');
});
function openBooking(id) {
  const booking = state.catalog.bookings.find(item => item.id === id);
  if (!booking) return;
  const place = findPlace(booking.placeId);
  const confirmed = state.personal.bookings[id];
  document.querySelector('#booking-title').textContent = 'Conferma: ' + (place?.name || id);
  document.querySelector('#booking-id').value = id;
  document.querySelector('#booking-date').value = confirmed?.confirmedDate || '';
  document.querySelector('#booking-time').value = confirmed?.confirmedTime || '';
  document.querySelector('#booking-reference').value = confirmed?.reference || '';
  bookingDialog.showModal();
}
document.querySelector('#booking-form').addEventListener('submit', event => {
  event.preventDefault();
  const id = document.querySelector('#booking-id').value;
  const confirmedDate = document.querySelector('#booking-date').value;
  const confirmedTime = document.querySelector('#booking-time').value;
  if (!validDate(confirmedDate) || !validTime(confirmedTime)) {toast('Inserisci data e ora della prenotazione');return;}
  state.personal.bookings[id] = {status:'confirmed',confirmedDate,confirmedTime,reference:document.querySelector('#booking-reference').value.trim().slice(0,120)};
  savePersonal();bookingDialog.close();render();toast('Prenotazione registrata come confermata');
});
function exportPersonal() {
  const payload = {
    format:'amsterdam-personal-data',version:1,tripId:state.catalog.trip.id,
    exportedAt:new Date().toISOString(),changes:state.personal
  };
  const url = URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}));
  const link = document.createElement('a');
  link.href = url;link.download = state.catalog.trip.id + '-modifiche.json';
  document.body.append(link);link.click();link.remove();
  setTimeout(() => URL.revokeObjectURL(url),1000);
  toast('Modifiche esportate');
}
async function importPersonal(file) {
  if (!file) return;
  try {
    if (file.size > 1_000_000) throw new Error('File troppo grande');
    const payload = JSON.parse(await file.text());
    if (payload.format !== 'amsterdam-personal-data' || payload.version !== 1 || payload.tripId !== state.catalog.trip.id || !payload.changes || typeof payload.changes !== 'object') {
      throw new Error('File non compatibile con questo viaggio');
    }
    const clean = normalizePersonal(payload.changes,state.catalog);
    if (!confirm('Sostituire le modifiche personali presenti su questo dispositivo con quelle del file?')) return;
    state.personal = clean;savePersonal();render();toast('Modifiche importate');
  } catch (error) {toast(error.message || 'Importazione non riuscita');}
}
async function loadData() {
  try {
    const response = await fetch('/data/amsterdam-trip-2026.json');
    if (!response.ok) throw new Error('Dati non disponibili');
    const catalog = await response.json();
    if (catalog.schemaVersion !== 1 || !catalog.trip?.id || !Array.isArray(catalog.days) || !Array.isArray(catalog.places)) throw new Error('Schema del viaggio non valido');
    state.catalog = catalog;
    state.entries = catalog.days.flatMap(day => day.entries.map((entry,index) => ({...entry,originalDate:day.date,date:day.date,sequence:index})));
    state.storageKey = 'amsterdam-personal-v1:' + catalog.trip.id;
    let stored;
    try {stored = JSON.parse(localStorage.getItem(state.storageKey) || 'null');} catch {stored = null;}
    state.personal = normalizePersonal(stored || migrateLegacy(catalog),catalog);
    savePersonal();
    const today = new Intl.DateTimeFormat('sv-SE',{timeZone:catalog.timezone || 'Europe/Amsterdam',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    const index = catalog.days.findIndex(day => day.date === today);
    if (index >= 0) state.day = index;
    const hash = location.hash.slice(1);
    if (pages.includes(hash)) state.page = hash;
    render();
  } catch (error) {
    main.innerHTML = '<div class="loading-state"><h1>Guida non disponibile</h1><p>Controlla la connessione e riprova. Dopo il download completo potrai usarla offline.</p><button class="button primary" id="retry-data" type="button">Riprova</button></div>';
    document.querySelector('#retry-data').addEventListener('click',loadData);
  }
}
function updateOfflineUi() {
  const x = state.offline;
  offlineButton.classList.toggle('ready',x.ready);
  offlineButton.classList.toggle('error',x.error || (!navigator.onLine && !x.ready));
  offlineLabel.textContent = x.ready ? 'Offline pronta' : !navigator.onLine ? 'Connessione assente' : x.error ? 'Download interrotto' : 'Download ' + Math.round(x.completed/x.total*100) + '%';
  document.querySelector('#offline-content').innerHTML = `<p>${x.ready ? 'Tutte le risorse della guida sono salvate sul dispositivo.' : x.error ? 'Il download si è interrotto. Verifica la connessione e riprova.' : 'La guida sta salvando contenuti e immagini. Tieni aperta questa pagina.'}</p>
    <div class="sheet-progress"><strong>${x.ready ? 'Download completo' : x.error ? 'Download interrotto' : 'Download in corso'}</strong><span>${x.completed} / ${x.total}</span></div>
    <div class="progress-track" role="progressbar" aria-label="Download delle risorse" aria-valuenow="${x.completed}" aria-valuemin="0" aria-valuemax="${x.total}"><div class="progress-fill" style="width:${x.completed/x.total*100}%"></div></div>
    <p class="small">Versione cache: ${esc(x.version)}</p>${!x.ready ? '<button class="button full" id="retry-download" type="button">Riprova download</button>' : ''}`;
  document.querySelector('#retry-download')?.addEventListener('click',async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    registration?.update();
    registration?.active?.postMessage({type:'RETRY_CACHE'});
    toast('Controllo delle risorse avviato');
  });
}
offlineButton.addEventListener('click',() => {updateOfflineUi();offlineDialog.showModal();});
document.querySelector('#apply-update').addEventListener('click',() => {
  state.waiting?.postMessage({type:'SKIP_WAITING'});
  updateDialog.close();
});
function showUpdate(registration) {
  if (registration.waiting && navigator.serviceWorker.controller) {
    state.waiting = registration.waiting;
    if (!updateDialog.open) updateDialog.showModal();
  }
}
async function setupServiceWorker() {
  if (!('serviceWorker' in navigator)) {offlineLabel.textContent = 'Offline non supportato';return;}
  navigator.serviceWorker.addEventListener('message',event => {
    const message = event.data;
    if (!['CACHE_PROGRESS','CACHE_READY','CACHE_ERROR'].includes(message?.type)) return;
    state.offline = {completed:message.completed,total:message.total,ready:message.type === 'CACHE_READY',error:message.type === 'CACHE_ERROR',version:message.version};
    updateOfflineUi();
    mapModule?.refresh();
    if (message.type === 'CACHE_READY') toast('Guida disponibile offline');
  });
  let refreshing = false;
  navigator.serviceWorker.addEventListener('controllerchange',() => {
    if (refreshing) return;
    refreshing = true;
    location.reload();
  });
  try {
    const registration = await navigator.serviceWorker.register('/sw.js');
    showUpdate(registration);
    registration.addEventListener('updatefound',() => {
      const worker = registration.installing;
      worker?.addEventListener('statechange',() => {
        if (worker.state === 'installed') showUpdate(registration);
      });
    });
    navigator.serviceWorker.ready.then(ready => ready.active?.postMessage({type:'GET_CACHE_STATUS'}));
    registration.update().catch(() => {});
    document.addEventListener('visibilitychange',() => {if (!document.hidden) registration.update().catch(() => {});});
  } catch {
    offlineLabel.textContent = 'Offline non disponibile';
    offlineButton.classList.add('error');
  }
}
window.addEventListener('online',updateOfflineUi);
window.addEventListener('offline',updateOfflineUi);
window.addEventListener('hashchange',() => {
  const page = location.hash.slice(1);
  if (pages.includes(page)) navigate(page);
});
loadData();
setupServiceWorker();
updateOfflineUi();
