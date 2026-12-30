/**
 * app.js — HASH AI
 * Fuente de verdad: HASH Cloud → Google Sheets del usuario.
 */

const DEFAULT_HASH_CLOUD_URL = 'https://livre-cloud-production.up.railway.app';
function validatedCloudUrl(value) {
  if (!value) return DEFAULT_HASH_CLOUD_URL;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || !url.hostname || url.username || url.password || url.hash)
      return DEFAULT_HASH_CLOUD_URL;
    return url.href.replace(/\/$/, '');
  } catch (_) {
    return DEFAULT_HASH_CLOUD_URL;
  }
}
const HASH_CLOUD_URL = validatedCloudUrl(new URLSearchParams(location.search).get('api'));

window.__livreInlineSidebar = true;
window.toggleLivreSidebar = function(event) {
  const sidebar = document.getElementById('sidebar');
  if (!sidebar || window.innerWidth > 900) return;
  event?.preventDefault();
  event?.stopImmediatePropagation();
  const isOpen = sidebar.classList.toggle('sidebar--open');
  sidebar.classList.remove('sidebar--hidden');
  sidebar.setAttribute('aria-hidden', isOpen ? 'false' : 'true');
  document.getElementById('sidebar-overlay')?.classList.toggle('sidebar-overlay--visible', isOpen);
};

async function apiCrm(path, options = {}) {
  const token = getToken();
  const res = await fetch(HASH_CLOUD_URL + '/crm/' + path, {
    ...options,
    headers: { 'Authorization': 'Bearer ' + token, ...(options.headers || {}) },
    signal: options.signal,
    cache: 'no-store',
  });
  if (!res.ok) {
    let detail = '';
    try {
      const body = await res.json();
      detail = body.detail || body.message || body.error || '';
    } catch { /* respuesta no JSON */ }
    throw new Error(`CRM ${res.status}${detail ? `: ${detail}` : ''}`);
  }
  return await res.json();
}

async function apiOperational(options = {}) {
  const token = getToken();
  const res = await fetch(HASH_CLOUD_URL + '/crm/operational', {
    ...options,
    headers: { 'Authorization': 'Bearer ' + token, ...(options.headers || {}) },
    signal: options.signal,
    cache: 'no-store',
  });
  if (!res.ok) throw new Error('Error ' + res.status);
  return await res.json();
}

const CRM_LABELS = { passengers: 'Clientes', drivers: 'Choferes', vehicles: 'Vehículos', travels: 'Viajes' };
const CRM_FIELD_LABELS = {
  id: 'ID', passengerUserId: 'ID del cliente', driverUserId: 'ID del conductor', vehicleId: 'ID del vehículo', travelId: 'ID del viaje',
  code: 'Código', dni: 'DNI', firstName: 'Nombre', name: 'Nombre', lastName: 'Apellido', surname: 'Apellido',
  phone: 'Teléfono', phoneNumber: 'Teléfono', cellphone: 'Teléfono', email: 'Correo electrónico', passengerUserEmail: 'Correo electrónico', city: 'Ciudad', address: 'Domicilio', country: 'País',
  rate: 'Tarifa', family: 'Familia', paxNote: 'Observaciones', isPaxVip: 'Cliente VIP',
  state: 'Estado', status: 'Estado', origin: 'Origen', destination: 'Destino', channel: 'Canal', travelDate: 'Fecha del viaje',
  creationDate: 'Fecha de creación', driverId: 'ID del conductor', passengerId: 'ID del cliente', vehicle: 'Vehículo',
  brand: 'Marca', model: 'Modelo', plate: 'Patente', domain: 'Patente', year: 'Año', enabled: 'Habilitado',
  vehicleOwner: 'Titular', ownerId: 'ID del titular', vehicleType: 'Tipo de vehículo', type: 'Tipo', additionalTypes: 'Tipos adicionales',
  characteristics: 'Características', documents: 'Documentación', photo: 'Foto', currentBase: 'Base actual',
  haveGas: 'Tiene GNC', 'Have Gas': 'Tiene GNC', gas: 'Tiene GNC',
  haveDiesel: 'Tiene diésel', 'Have Diesel': 'Tiene diésel', diesel: 'Tiene diésel',
  havePetrol: 'Tiene nafta', 'Have Petrol': 'Tiene nafta', petrol: 'Tiene nafta',
  airConditioning: 'Aire acondicionado', hasAirConditioning: 'Aire acondicionado',
};
const CRM_FIELD_ORDER = {
  passengers: ['firstName', 'lastName', 'phone', 'email'],
  drivers: ['driverUserId', 'driverId', 'lastName', 'surname', 'firstName', 'name', 'phone', 'email', 'state'],
  vehicles: ['vehicleId', 'id', 'brand', 'model', 'plate', 'domain', 'year', 'photo', 'vehicleType', 'enabled', 'vehicleOwner', 'characteristics', 'documents'],
};
const CRM_HIDDEN_FIELDS = {
  passengers: new Set([
    'code', 'passengerUserId', 'passengerUserIdForCarrier', 'passenger_user_id_for_carrier',
    'dni', 'city', 'address', 'family', 'paxNote', 'country', 'countryCode', 'country_code',
    'province', 'defaultCarrierCode', 'default_carrier_code', 'isCellphone', 'is_cellphone',
    'streetName', 'street_name', 'streetNumber', 'street_number', 'addresses', 'isContractor', 'is_contractor',
    'operability', 'isPassenger', 'is_passenger', 'acceptSimultaneousTrips', 'accept_simultaneous_trips',
    'passengerImage', 'passenger_image', 'tokenToConfirm', 'token_to_confirm', 'rate', 'isPaxVip',
    'passengerAccountId', 'passenger_account_id', 'rateDetail', 'rate_detail',
    'notificationsQuantity', 'notifications_quantity',
  ]),
};
let crmVisible = false;
let crmSearchTimer;
let crmMode = 'control';
let crmRefreshInFlight = false;
let crmOffset = 0;
let crmPageSize = 20;
let travelPageSize = 20;
let travelStateFilter = '';
let vehicleTypesPromise;
let crmLoadController;
let crmLoadSequence = 0;
const driverFilters = { code: '', name: '', phone: '', email: '', vehicle: '', vehicleType: '' };
const TRAVEL_STATE_FILTERS = [
  'SEARCHING_DRIVER',
  'CLOSING_TRAVEL-GOING_TO_CLIENT-GOING_TO_DESTINATION',
  'SCHEDULED',
  'IN_CONFLICT',
  'LOST',
  'CANCELED-CANCELLED',
  'DONE',
];

function currentLocalDate() {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

function resetTravelDateFilterToToday() {
  const today = currentLocalDate();
  const from = document.getElementById('travel-management-date-from');
  const to = document.getElementById('travel-management-date');
  from.value = today;
  to.value = today;
}

function syncTravelDateFromFilter() {
  const filter = document.getElementById('travel-date-from-filter');
  const input = document.getElementById('travel-management-date-from');
  filter.hidden = false;
  input.disabled = false;
}

function openDatePickerOnClick(input) {
  if (!input || input.disabled) return;
  input.addEventListener('click', () => {
    if (typeof input.showPicker === 'function') input.showPicker();
  });
}

function crmValue(value, key = '') {
  if (value === null || value === undefined || value === '') return '—';
  if (Array.isArray(value)) return value.map(item => crmValue(item, key)).join(', ');
  if (typeof value === 'object') {
    const preferred = ['name', 'description', 'label', 'value', 'number', 'plate', 'domain', 'brand', 'model'];
    const readable = preferred.find(field => value[field] !== null && value[field] !== undefined && value[field] !== '');
    if (readable) return crmValue(value[readable], readable);
    return Object.entries(value).map(([field, item]) => `${crmFieldLabel(field)}: ${crmValue(item, field)}`).join(' · ');
  }
  if (typeof value === 'boolean') return value ? 'Sí' : 'No';
  if ((key.toLowerCase().includes('date') || key.toLowerCase().endsWith('at')) && !Number.isNaN(Date.parse(value))) {
    return formatArgentinaDate(value);
  }
  return String(value);
}

function formatArgentinaDate(value, options = {}) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value ?? '—');
  return date.toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', ...options });
}

function formatArgentinaTime(value = new Date()) {
  return formatArgentinaDate(value, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function crmFieldLabel(key) {
  const normalized = String(key).replace(/[ _-]/g, '').toLowerCase();
  const match = Object.keys(CRM_FIELD_LABELS).find(label => label.replace(/[ _-]/g, '').toLowerCase() === normalized);
  return (match && CRM_FIELD_LABELS[match]) || key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, char => char.toUpperCase());
}

function crmEscape(value, key = '') {
  return crmValue(value, key).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

function renderCrmCards(data) {
  const cards = document.getElementById('crm-cards');
  cards.innerHTML = Object.entries(CRM_LABELS).map(([key, label]) =>
    `<article class="crm-card"><strong>${data[key] == null ? '—' : data[key]}</strong><span>${label}</span></article>`
  ).join('');
}

function normalizeCrmPassenger(item) {
  const rawPayload = item?.raw_payload;
  if (!rawPayload || typeof rawPayload !== 'object' || Array.isArray(rawPayload)) return item;
  return {
    ...rawPayload,
    id: item.id,
    raw_payload: rawPayload,
  };
}

function crmColumns(resource, items) {
  const available = new Set(items.flatMap(item => [...Object.keys(item.raw_payload || {}), ...Object.keys(item)]));
  if (resource === 'passengers') {
    // Columnas fijas de Clientes: una sola por dato, sin campos técnicos ni repetidos.
    const clientFields = [
      ['firstName', 'name'],
      ['lastName', 'surname'],
      ['phone', 'phoneNumber', 'cellphone'],
      ['email', 'passengerUserEmail'],
    ];
    return clientFields.map(keys => keys.find(key => available.has(key))).filter(Boolean);
  }
  if (resource === 'travels') ['state', 'travelDate', 'passengerId', 'driverId'].forEach(key => available.add(key));
  const preferred = CRM_FIELD_ORDER[resource] || [];
  const ordered = [...preferred.filter(key => available.has(key)), ...available].filter((key, index, all) => all.indexOf(key) === index);
  const hidden = CRM_HIDDEN_FIELDS[resource] || new Set();
  return ordered.filter(key => {
    if (hidden.has(key)) return false;
    if (['photo', 'documents', 'additionalTypes'].includes(key)) return resource === 'vehicles' && key === 'photo';
    return true;
  }).slice(0, 12);
}

function crmPhotoUrl(value) {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.find(item => crmPhotoUrl(item)) ? crmPhotoUrl(value.find(item => crmPhotoUrl(item))) : '';
  if (value && typeof value === 'object') {
    for (const key of ['url', 'src', 'photo', 'path']) {
      const url = crmPhotoUrl(value[key]);
      if (url) return url;
    }
  }
  return '';
}

function renderCrmCell(value, key) {
  const url = key === 'photo' ? crmPhotoUrl(value) : '';
  if (url && /^https?:\/\//i.test(url)) {
    const safeUrl = crmEscape(url);
    return `<button type="button" class="vehicle-photo-button" data-photo-url="${safeUrl}"><img src="${safeUrl}" alt="Foto del vehículo" loading="lazy"></button>`;
  }
  return crmEscape(value, key);
}

function renderCrmTable(data) {
  const wrap = document.getElementById('crm-table-wrap');
  if (!data.items.length) { wrap.innerHTML = '<p class="crm-empty">No hay resultados.</p>'; return; }
  const resource = data.resource;
  const columns = crmColumns(resource, data.items);
  const rows = data.items.map(item => {
    const payload = { ...item,
      ...(item.raw_payload || {}),
      ...(item.state !== undefined ? { state: item.state } : {}),
      ...(item.status !== undefined ? { state: item.status } : {}),
      ...(item.created_at !== undefined ? { travelDate: item.created_at } : {}),
      ...(item.travel_date !== undefined ? { travelDate: item.travel_date } : {}),
      ...(item.origen !== undefined ? { origin: item.origen } : {}),
      ...(item.destino !== undefined ? { destination: item.destino } : {}),
      ...(item.passenger_id !== undefined ? { passengerId: item.passenger_id } : {}),
      ...(item.driver_id !== undefined ? { driverId: item.driver_id } : {}),
    };
    return `<tr><td data-label="ID">${crmEscape(item.id ?? item.id, 'id')}</td>${columns.map(key => `<td data-label="${crmEscape(crmFieldLabel(key))}" title="${crmEscape(payload[key], key)}">${renderCrmCell(payload[key], key)}</td>`).join('')}${resource === 'passengers' ? `<td data-label="Acciones"><button type="button" class="vehicle-action" data-client-edit="${crmEscape(item.id)}" aria-label="Editar cliente" title="Editar cliente">✏️</button></td>` : ''}</tr>`;
  });
  const total = Number(data.total) || 0;
  const size = Number(data.size) || crmPageSize;
  const page = Number(data.page) || Math.floor(crmOffset / size) + 1;
  const totalPages = Math.max(1, Math.ceil(total / size));
  wrap.innerHTML = `<div class="crm-table-scroll"><table><thead><tr><th>ID</th>${columns.map(key => `<th>${crmEscape(crmFieldLabel(key))}</th>`).join('')}${resource === 'passengers' ? '<th>Acciones</th>' : ''}</tr></thead><tbody>${rows.join('')}</tbody></table></div><div class="crm-table-footer"><span>Total: ${total}</span><label>Mostrar <select data-crm-size><option value="20" ${size === 20 ? 'selected' : ''}>20</option><option value="50" ${size === 50 ? 'selected' : ''}>50</option><option value="100" ${size === 100 ? 'selected' : ''}>100</option></select></label><span>Página ${page} de ${totalPages}</span><button type="button" data-crm-page="${page - 1}" ${page <= 1 ? 'disabled' : ''}>Anterior</button><button type="button" data-crm-page="${page + 1}" ${page >= totalPages ? 'disabled' : ''}>Siguiente</button></div>`;
  wrap.querySelectorAll('[data-client-edit]').forEach(button => button.addEventListener('click', () => editClient(button.dataset.clientEdit)));
  wrap.querySelectorAll('.vehicle-photo-button').forEach(button => {
    button.addEventListener('click', () => openVehiclePhoto(button.dataset.photoUrl));
  });
  wrap.querySelectorAll('[data-crm-page]').forEach(button => button.addEventListener('click', () => {
    crmOffset = (Number(button.dataset.crmPage) - 1) * crmPageSize;
    loadCrmData();
  }));
  wrap.querySelector('[data-crm-size]').addEventListener('change', event => {
    crmPageSize = Number(event.target.value) || 20;
    crmOffset = 0;
    loadCrmData();
  });
}

let operationalSnapshot = null;
let operationalMap = null;
let operationalMapContainerId = null;
let operationalMarkerGroup = null;
let operationalMapRefreshInFlight = false;
// Mapas: oscuros en tema oscuro (como la presentación), con nombres de calles encima.
const DASHBOARD_TILE_LAYERS = [];
function dashboardTileUrl(dark) {
  return dark
    ? 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}'
    : 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}';
}
function dashboardTileLayer(options) {
  const dark = document.documentElement.dataset.theme === 'dark';
  const base = L.tileLayer(dashboardTileUrl(dark), options);
  const labels = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, pane: 'overlayPane', opacity: dark ? 1 : 0 });
  const originalAddTo = base.addTo.bind(base);
  base.addTo = target => { originalAddTo(target); labels.addTo(target); return base; };
  DASHBOARD_TILE_LAYERS.push({ base, labels });
  return base;
}
function applyDashboardMapTheme(theme) {
  const dark = theme === 'dark';
  DASHBOARD_TILE_LAYERS.forEach(({ base, labels }) => { try { base.setUrl(dashboardTileUrl(dark)); labels.setOpacity(dark ? 1 : 0); } catch (_) {} });
}

let mapViewerFilter = 'EN VIAJE';
const FILTER_CHIP_LABELS = { 'EN VIAJE': 'En viaje', 'DISPONIBLE': 'Disponible', 'NO DISPONIBLE': 'No disponible', 'FUERA DE SERVICIO': 'Fuera de servicio', 'GPS PERDIDO': 'GPS perdido', 'TODOS': 'Todos' };
function filterChipLabel(label) { return FILTER_CHIP_LABELS[label] || label; }
let mapViewerFitNext = true;
let operationalStatusFilter = 'EN VIAJE';

function isDriverInTravel(item) {
  return ['assigned', 'arriving', 'in_progress'].includes(String(item.tripStatus || '').toLowerCase());
}

function canonicalOperationalStateLabel(item) {
  // El estado manual define la etiqueta; la sesión GPS define si entra
  // en el filtro DISPONIBLE, pero nunca lo mueve a otro estado manual.
  const effective = String(item.operationalState || item.operability || '').trim().toUpperCase();
  if (effective === 'DISPONIBLE') return 'DISPONIBLE';
  if (effective === 'NO DISPONIBLE') return 'NO DISPONIBLE';
  if (effective === 'FUERA DE SERVICIO') return 'FUERA DE SERVICIO';
  const status = String(item.operationalStatus || '').toLowerCase();
  if (status === 'available') return 'DISPONIBLE';
  if (status === 'unavailable') return 'NO DISPONIBLE';
  if (status === 'out_of_service') return 'FUERA DE SERVICIO';
  return null;
}

function operationalStateLabel(item) {
  if (isDriverInTravel(item)) return 'EN VIAJE';
  const canonical = canonicalOperationalStateLabel(item);
  if (canonical) return canonical;
  const legacyStatus = String(item.operationalState || item.driverState || item.vehicleState || item.operability || '').toUpperCase();
  if (['F', 'FREE', 'AVAILABLE', 'DISPONIBLE'].includes(legacyStatus)) return 'DISPONIBLE';
  if (['T', 'TRAVEL', 'EN_TRAVEL', 'EN VIAJE'].includes(legacyStatus)) return 'EN VIAJE';
  return 'NO DISPONIBLE';
}

function operationalFilterMatches(item, filter) {
  if (filter === 'TODOS') return true;
  if (filter === 'GPS PERDIDO') return item.gpsLostToday === true && item.sessionActive !== true;
  if (filter === 'DISPONIBLE') return operationalStateLabel(item) === filter && item.sessionActive === true;
  return operationalStateLabel(item) === filter;
}

const OPERATIONAL_STATUS_LABELS = {
  available: 'Disponible',
  unavailable: 'No disponible',
  out_of_service: 'Fuera de servicio',
};

async function changeOperationalDriverStatus(driverUserId, status, control) {
  if (!Object.prototype.hasOwnProperty.call(OPERATIONAL_STATUS_LABELS, status)) return;
  control.disabled = true;
  try {
    const response = await fetch(`${HASH_CLOUD_URL}/crm/operational/driver/${encodeURIComponent(driverUserId)}/status`, {
      method: 'PUT',
      headers: { Authorization: 'Bearer ' + getToken(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    const data = await response.json();
    if (!response.ok || data.status !== status) throw new Error(data.detail || 'No se pudo actualizar el estado operativo.');
    const snapshot = await apiOperational();
    renderOperationalDashboard(snapshot);
    document.getElementById('crm-status').textContent = `Estado actualizado: ${OPERATIONAL_STATUS_LABELS[data.status]}.`;
  } catch (error) {
    document.getElementById('crm-status').textContent = error.message || 'No se pudo actualizar el estado operativo.';
    if (operationalSnapshot) renderOperationalDashboard(operationalSnapshot);
  } finally {
    control.disabled = false;
  }
}

// Escala toda la interfaz (objetos, textos, espacios) a partir de 16 px = 100 %.
// Usa el tamaño base del navegador en rem (no zoom): así no cambia el ancho
// que ve el CSS ni se multiplica con el zoom de Brave.
function applyUiScale(px) {
  const value = Math.min(22, Math.max(12, Number(px) || 16));
  document.documentElement.style.zoom = '';
  document.documentElement.style.fontSize = value + 'px';
}

const OPERATIONAL_EMPTY_TEXT = {
  'EN VIAJE': 'Ningún chofer en viaje ahora.',
  'DISPONIBLE': 'Ningún chofer disponible con GPS activo ahora.',
  'NO DISPONIBLE': 'Ningún chofer marcado como no disponible.',
  'FUERA DE SERVICIO': 'Ningún chofer fuera de servicio.',
  'GPS PERDIDO': 'Ningún chofer perdió el GPS hoy.',
  'TODOS': 'Todavía no hay choferes que usen la app hoy.',
};

function renderOperationalDashboard(snapshot) {
  operationalSnapshot = snapshot;
  const dashboard = snapshot.drivers || snapshot.drivers_by_vehicle || snapshot.driver_statuses || [];
  const items = Array.isArray(dashboard) ? dashboard : dashboard.items || dashboard.content || dashboard.page?.content || [];
  const stateLabel = operationalStateLabel;
  const search = (document.getElementById('operational-driver-search')?.value || '').toLowerCase();
  const activeFilter = document.querySelector('#operational-status-filters button.active')?.dataset.filter || operationalStatusFilter;
  const filtered = items.filter(item => {
    const vehicle = item.vehicle || {};
    const text = [item.driverIdForCarrier, item.driverUserId, item.firstName, item.lastName, vehicle.domain, vehicle.model, vehicle.mark].join(' ').toLowerCase();
    return (!search || text.includes(search)) && operationalFilterMatches(item, activeFilter);
  });
  // Las tarjetas resumen toda la operación: no dependen del filtro ni del buscador.
  const activity = snapshot.activity || {};
  const tripStatuses = activity.trips?.by_status_and_type || {};
  const countTripStatus = statuses => Object.entries(tripStatuses)
    .filter(([key]) => statuses.includes(key.split(':', 1)[0]))
    .reduce((total, [, amount]) => total + (Number(amount) || 0), 0);
  const completedTrips = countTripStatus(['completed']);
  const cancelledTrips = countTripStatus(['cancelled', 'canceled']);
  const whatsappRequests = activity.whatsapp?.trip_requests;
  const crmRequests = activity.crm?.trip_requests;
  const WA_ICON_SVG = `<svg class="kpi-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 21l1.6-4.7A9 9 0 1 1 8 19.5z"/><path d="M9 10.5c.3 1.6 1.9 3.4 3.5 3.9l1.2-1.2-1.6-.9-.7.6c-.7-.3-1.6-1.2-1.9-1.9l.6-.7-.9-1.6z"/></svg>`;
  const ADMIN_ICON_SVG = `<svg class="kpi-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.5-.5-.5-2.5z"/></svg>`;
  const STREET_ICON_SVG = `<svg class="kpi-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 16v-4l2-5h12l2 5v4z"/><path d="M4 12h16"/><circle cx="7.5" cy="17" r="1.8"/><circle cx="16.5" cy="17" r="1.8"/></svg>`;
  const kpis = [
    ['Viajes en curso', countTripStatus(['assigned', 'arriving', 'in_progress']), 'operational-kpi--primary', 'Asignados, en camino o en viaje'],
    ['Viajes realizados', completedTrips, '', 'Viajes finalizados'],
    ['Viajes cancelados', cancelledTrips, '', 'Viajes cancelados'],
    ['Pedidos', `<span class="kpi-pair">${WA_ICON_SVG}<b>${whatsappRequests ?? 0}</b><i>·</i>${ADMIN_ICON_SVG}<b>${crmRequests ?? 0}</b><i>·</i>${STREET_ICON_SVG}<b>${activity.street?.trips ?? 0}</b></span>`, '', 'WhatsApp · Dashboard · Calle'],
  ];
  document.getElementById('operational-kpis').innerHTML = kpis.map(([label, amount, modifier, note]) =>
    `<article class="operational-kpi ${modifier}"><span>${crmEscape(label)}</span><strong>${typeof amount === 'string' && amount.startsWith('<span class="kpi-pair"') ? amount : crmEscape(amount)}</strong><small>${crmEscape(note)}</small></article>`
  ).join('');
  const TABLE_LIMIT = 50;
  const shown = filtered.slice(0, TABLE_LIMIT);
  const rows = shown.map(item => {
    const vehicle = item.vehicle || {};
    const name = String(item.firstName || item.driverName || '').trim().split(/\s+/)[0] || '—';
    const state = stateLabel(item);
    const stateClass = state === 'DISPONIBLE' ? 'available' : state === 'EN VIAJE' ? 'travel' : state === 'FUERA DE SERVICIO' ? 'out-of-service' : 'unavailable';
    const gpsLabel = item.sessionActive === true ? 'ACTIVO' : 'SIN SEÑAL';
    const gpsClass = item.sessionActive === true ? 'available' : 'unavailable';
    const statusOptions = Object.entries(OPERATIONAL_STATUS_LABELS).map(([value, label]) => `<option value="${value}" ${item.operationalStatus === value ? 'selected' : ''}>${label}</option>`).join('');
    return `<tr><td><strong>${crmEscape(name)}</strong><small>${crmEscape(item.lastSee ? 'Visto: ' + formatArgentinaTime(new Date(item.lastSee)) : 'Sin registro')}</small></td><td>${crmEscape(vehicle.plate || vehicle.domain || '—')}<small>${crmEscape(`${vehicle.mark || ''} ${vehicle.model || ''}`.trim())}</small></td><td><span class="vehicle-state vehicle-state--${stateClass}">${state}</span></td><td><span class="vehicle-state vehicle-state--${gpsClass}">${gpsLabel}</span><small>${crmEscape(item.lastSee || 'Sin registro')}</small></td><td><select class="operational-status-control" data-driver-user-id="${crmEscape(item.driverUserId)}" aria-label="Estado operativo">${statusOptions}</select></td></tr>`;
  }).join('');
  document.getElementById('operational-drivers').innerHTML = `<div class="operational-table-scroll"><table><thead><tr><th>Chofer</th><th>Vehículo</th><th>Estado</th><th>GPS</th><th>Actualizar estado</th></tr></thead><tbody>${rows || `<tr><td colspan="5">${OPERATIONAL_EMPTY_TEXT[activeFilter] || 'No hay choferes para este filtro.'}</td></tr>`}</tbody></table></div><small>Mostrando ${shown.length} de ${filtered.length} choferes que coinciden${filtered.length > TABLE_LIMIT ? ' (usá el buscador o los filtros para ver más)' : ''}.</small>`;
  document.querySelectorAll('.operational-status-control').forEach(control => control.addEventListener('change', event => changeOperationalDriverStatus(control.dataset.driverUserId, event.target.value, control)));
  const filters = [['EN VIAJE', items.filter(i => stateLabel(i) === 'EN VIAJE').length], ['DISPONIBLE', items.filter(i => operationalFilterMatches(i, 'DISPONIBLE')).length], ['NO DISPONIBLE', items.filter(i => stateLabel(i) === 'NO DISPONIBLE').length], ['FUERA DE SERVICIO', items.filter(i => stateLabel(i) === 'FUERA DE SERVICIO').length], ['GPS PERDIDO', items.filter(i => operationalFilterMatches(i, 'GPS PERDIDO')).length], ['TODOS', items.length]];
  const filterNode = document.getElementById('operational-status-filters');
  filterNode.innerHTML = filters.map(([label, count]) => `<button type="button" data-filter="${label}" class="${label === activeFilter ? 'active' : ''}">${filterChipLabel(label)}<b>${crmEscape(count)}</b></button>`).join('');
  filterNode.querySelectorAll('button').forEach(button => button.addEventListener('click', () => { operationalStatusFilter = button.dataset.filter || 'EN VIAJE'; filterNode.querySelectorAll('button').forEach(b => b.classList.remove('active')); button.classList.add('active'); renderOperationalDashboard(operationalSnapshot); }));
  // El mapa sigue al filtro elegido: lo que ves en la lista es lo que aparece en el mapa.
  const mapItems = items.filter(item => operationalFilterMatches(item, activeFilter));
  renderOperationalMap(mapItems);
  const withoutLocation = mapItems.filter(item => !isLiveMapLocation(item)).length;
  const note = document.getElementById('operational-map-note');
  if (note) note.textContent = withoutLocation
    ? `${withoutLocation} chofer${withoutLocation === 1 ? '' : 'es'} sin ubicación reciente en este filtro (no aparecen en el mapa).`
    : 'Todos los choferes de este filtro tienen ubicación reciente.';
}

function renderOperationalMap(items, targetId = 'operational-map', options = {}) {
  const node = document.getElementById(targetId);
  if (!node || typeof L === 'undefined') return;
  if (!operationalMap || operationalMapContainerId !== targetId) {
    if (operationalMap) operationalMap.remove();
    operationalMap = L.map(node).setView([-38.7183, -62.2663], 12);
    operationalMapContainerId = targetId;
    const base = dashboardTileLayer({
      maxZoom: 19,
      attribution: '© Esri, HERE, Garmin, © OpenStreetMap contributors',
    }).addTo(operationalMap);
    operationalMarkerGroup = typeof L.markerClusterGroup === 'function'
      ? L.markerClusterGroup({
        showCoverageOnHover: false,
        maxClusterRadius: 45,
        iconCreateFunction: cluster => L.divIcon({ className: 'operational-cluster-marker', html: `<span>${cluster.getChildCount()}</span>`, iconSize: [40, 40], iconAnchor: [20, 20] }),
      })
      : L.layerGroup();
    operationalMarkerGroup.addTo(operationalMap);
    requestAnimationFrame(() => requestAnimationFrame(() => operationalMap?.invalidateSize()));
  }
  operationalMarkerGroup.clearLayers();
  const points = items.filter(item => isLiveMapLocation(item) || (item.gpsLostToday && lastKnownCoords(item))).map(item => ({ item, lat: Number(item.lastPlace?.latitude), lng: Number(item.lastPlace?.longitude) })).filter(point => Number.isFinite(point.lat) && Number.isFinite(point.lng));
  const uniquePoints = new Map();
  points.forEach(point => {
    const identity = String(point.item.driverUserId ?? point.item.driverId ?? point.item.driver_id ?? point.item.driver?.id ?? point.item.vehicleId ?? point.item.vehicle_id ?? point.item.vehicle?.id ?? `${point.lat.toFixed(6)}:${point.lng.toFixed(6)}`);
    const previous = uniquePoints.get(identity);
    if (!previous || new Date(point.item.lastSee || 0) > new Date(previous.item.lastSee || 0)) uniquePoints.set(identity, point);
  });
  const visiblePoints = [...uniquePoints.values()];
  const coordinateGroups = new Map();
  visiblePoints.forEach(point => { const key = `${point.lat.toFixed(5)}:${point.lng.toFixed(5)}`; if (!coordinateGroups.has(key)) coordinateGroups.set(key, []); coordinateGroups.get(key).push(point); });
  const spreadPoints = [];
  coordinateGroups.forEach(group => { if (group.length === 1) { spreadPoints.push(group[0]); return; } const radius = Math.min(0.0035, 0.00045 + group.length * 0.00008); group.forEach((point,index) => { const angle = (index / group.length) * Math.PI * 2; spreadPoints.push({...point,lat:point.lat + Math.sin(angle) * radius,lng:point.lng + Math.cos(angle) * radius}); }); });
function passengerVehicleIcon(item = {}) {
  const state = item.gpsLostToday && item.sessionActive !== true ? 'GPS PERDIDO' : operationalStateLabel(item);
  const color = {
    'DISPONIBLE': '#16a34a',
    'EN VIAJE': '#2563eb',
    'NO DISPONIBLE': '#8f98a3',
    'FUERA DE SERVICIO': '#e8003d',
    'GPS PERDIDO': '#5b6470',
  }[state] || '#8f98a3';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="44" height="44" viewBox="0 0 44 44"><circle cx="22" cy="22" r="20" fill="#101820" stroke="#fff" stroke-width="2.5"/><g transform="translate(22,22)"><path d="M0,-12 L-7,4 L-5,4 L-5,8 L5,8 L5,4 L7,4 Z" fill="#fff" opacity=".95"/><rect x="-7" y="-13" width="14" height="5" rx="2" fill="${color}"/><rect x="-5" y="4" width="4" height="3" rx="1" fill="#555"/><rect x="1" y="4" width="4" height="3" rx="1" fill="#555"/><rect x="-6" y="-10" width="5" height="3" rx="1" fill="#101820" opacity=".6"/><rect x="1" y="-10" width="5" height="3" rx="1" fill="#101820" opacity=".6"/></g></svg>`;
  return L.divIcon({ className: 'operational-vehicle-marker', html: svg, iconSize: [44, 44], iconAnchor: [22, 22], popupAnchor: [0, -22] });
}

  if (options.fit && spreadPoints.length) {
    const bounds = spreadPoints.map(({ lat, lng }) => [lat, lng]);
    operationalMap.fitBounds(bounds, { padding: [32, 32], maxZoom: 15 });
  }
  spreadPoints.forEach(({ item, lat, lng }) => {
    const gpsLabel = item.sessionActive === true ? 'GPS activo' : 'Última ubicación conocida';
    L.marker([lat, lng], { icon: passengerVehicleIcon(item) }).bindPopup(`<strong>${crmEscape(firstNameOnly(item.firstName || item.driverName) || 'Conductor')}</strong><br>${crmEscape(item.vehicle?.plate || item.vehicle?.domain || 'Sin vehículo')}<br><strong>${crmEscape(operationalStateLabel(item))}</strong><br><strong>${gpsLabel}</strong><br><small>Último dato (Argentina): ${crmEscape(item.lastSee ? formatArgentinaDate(item.lastSee) : '—')}</small>`).addTo(operationalMarkerGroup);
  });
}

function firstNameOnly(value) {
  return String(value || '').trim().split(/\s+/)[0] || '';
}

function lastKnownCoords(item) {
  const latitude = Number(item?.lastPlace?.latitude);
  const longitude = Number(item?.lastPlace?.longitude);
  return Number.isFinite(latitude) && Number.isFinite(longitude);
}

function isLiveMapLocation(item) {
  const latitude = Number(item?.lastPlace?.latitude);
  const longitude = Number(item?.lastPlace?.longitude);
  return item?.locationFresh === true
    && Number.isFinite(latitude)
    && Number.isFinite(longitude)
    && latitude >= -90 && latitude <= 90
    && longitude >= -180 && longitude <= 180;

}

async function loadMapViewer() {
  const status = document.getElementById('map-view-status');
  const refresh = document.getElementById('crm-refresh');
  if (!status) return;
  if (operationalMapRefreshInFlight) return;
  operationalMapRefreshInFlight = true;
  if (refresh) refresh.disabled = true;
  try {
    const snapshot = await apiCrm('operational');
    const items = snapshot.drivers || snapshot.drivers_by_vehicle || snapshot.driver_statuses || [];
    const rawList = Array.isArray(items) ? items : items.items || items.content || items.page?.content || [];
    // Ambos mapas renderizan el mismo snapshot; el mapa conserva sólo GPS activo.
    // Misma lista que Operaciones: el filtro decide qué se ve, y GPS perdido muestra la última ubicación conocida.
    const list = rawList;
    const count = label => list.filter(item => operationalFilterMatches(item, label)).length;
    const filters = [
      ['EN VIAJE', 'EN VIAJE', count('EN VIAJE')],
      ['DISPONIBLE', 'DISPONIBLE', count('DISPONIBLE')],
      ['NO DISPONIBLE', 'NO DISPONIBLE', count('NO DISPONIBLE')],
      ['FUERA DE SERVICIO', 'FUERA DE SERVICIO', count('FUERA DE SERVICIO')],
      ['GPS PERDIDO', 'GPS PERDIDO', count('GPS PERDIDO')],
      ['TODOS', 'TODOS', list.length],
    ];
    const filterNode = document.getElementById('map-view-filters');
    if (!filters.some(([value]) => value === mapViewerFilter)) mapViewerFilter = 'EN VIAJE';
    filterNode.innerHTML = filters.map(([value, label, count]) => `<button type="button" data-filter="${value}" class="${value === mapViewerFilter ? 'active' : ''}">${filterChipLabel(label)}<b>${crmEscape(count)}</b></button>`).join('');
    filterNode.querySelectorAll('button').forEach(button => button.addEventListener('click', () => {
      mapViewerFilter = button.dataset.filter || 'TODOS';
      mapViewerFitNext = true;
      filterNode.querySelectorAll('button').forEach(item => item.classList.toggle('active', item === button));
      const filtered = list.filter(item => operationalFilterMatches(item, mapViewerFilter));
      renderOperationalMap(filtered, 'map-view-map', { fit: mapViewerFitNext });
      mapViewerFitNext = false;
      status.textContent = `Actualizado ${formatArgentinaTime()} · ${filtered.length} vehículo(s)`
    }));
    const filtered = list.filter(item => operationalFilterMatches(item, mapViewerFilter));
    renderOperationalMap(filtered, 'map-view-map');
    operationalMap?.invalidateSize();
    status.textContent = `Actualizado ${formatArgentinaTime()} · ${filtered.length} vehículo(s)`;
  } catch (error) {
    status.textContent = 'No se pudieron cargar las ubicaciones.';
    console.error(error);
  } finally {
    operationalMapRefreshInFlight = false;
    if (refresh) refresh.disabled = false;
  }
}

function ensureLiviEmptyState() {
  const list = document.getElementById('message-list');
  if (!list || list.children.length) return;
  list.innerHTML = '<div class="livi-empty-state livi-empty-state--live"><span class="livi-empty-kicker">LIVI IA</span><strong>¿En qué te ayudo?</strong><p>Escribí una consulta sobre viajes, conductores u operaciones.</p><div class="livi-suggestions"><button type="button" data-livi-prompt="¿Cuál fue el último viaje?">Último viaje</button><button type="button" data-livi-prompt="¿Qué viajes están pendientes?">Viajes pendientes</button></div></div>';
  list.querySelectorAll('[data-livi-prompt]').forEach(button => button.addEventListener('click', async () => { const prompt = button.dataset.liviPrompt; if (!prompt || isSending) return; const input = document.getElementById('message-input'); if (input) input.value = ''; await saveMessage(prompt); }));
}

function setChatWorkspaceVisible(visible) {
  const workspace = document.getElementById('chat-workspace');
  const messageList = document.getElementById('message-list');
  const composer = document.getElementById('composer');
  if (workspace) { workspace.hidden = !visible; workspace.style.display = visible ? 'flex' : 'none'; workspace.dataset.view = visible ? 'livi' : 'inactive'; workspace.dataset.state = visible ? 'ready' : 'inactive'; }
  if (messageList) { messageList.hidden = !visible; messageList.style.display = visible ? 'block' : ''; }
  if (composer) { composer.hidden = !visible; composer.style.display = visible ? 'block' : ''; }
  document.body.classList.toggle('chat-mode-active', visible);
}

async function refreshVisibleCrm() {
  try {
    if (crmMode === 'map') await loadMapViewer();
    else if (crmMode === 'tariff') {
      // No pisar una tarifa que el operador está editando.
      if (!document.activeElement?.closest('#tariff-form')) await loadTariff();
    } else if (crmMode === 'agency-commissions') await loadAgencyCommissions();
    else if (crmMode === 'owners') await loadVehicleOwners();
    else if (crmMode === 'review') await loadReview();
    else if (crmMode === 'base-handie') await loadBaseHandie();
    else await loadCrmData();
  } finally {
    crmRefreshInFlight = false;
  }
}

function bindCrmLifecycleRefresh() {
  const refresh = () => { void refreshVisibleCrm(); };
  ['pageshow', 'focus', 'online'].forEach(eventName => window.addEventListener(eventName, refresh));
  document.addEventListener('visibilitychange', refresh);
}

function showMapViewer() {
  resetDashboardViews();
  hideTravelHistory();
  crmVisible = true;
  setChatWorkspaceVisible(false);
  crmMode = 'map';
  const crm = document.getElementById('crm-dashboard');
  const map = document.getElementById('map-view');
  const operational = document.getElementById('operational-view');
  if (crm) crm.hidden = false;
  document.querySelectorAll('#crm-dashboard > [id$="-view"], #crm-dashboard > .crm-cards, #crm-dashboard > .crm-toolbar, #crm-dashboard > #crm-table-wrap').forEach(node => { node.hidden = true; });
  if (map) { map.hidden = false; map.style.setProperty('display', 'grid', 'important'); }
  if (operational) { operational.hidden = true; operational.style.setProperty('display', 'none', 'important'); }
  document.getElementById('crm-title').textContent = 'Visor de mapa';
  document.getElementById('crm-subtitle').textContent = 'Ubicación en tiempo real de la operación.';
  ['crm-cards', 'travel-management-view', 'driver-management-view', 'vehicle-management-view', 'owner-management-view', 'agency-commissions-view', 'tariff-view', 'operational-view', 'crm-toolbar', 'crm-table-wrap', 'passenger-chat-view', 'base-handie-view'].forEach(id => { const node = document.getElementById(id) || document.querySelector('.' + id); if (node) node.hidden = true; });
  document.getElementById('map-view').hidden = false;
  document.getElementById('message-list').hidden = true;
  document.getElementById('composer').hidden = true;
  document.getElementById('travel-form-view').hidden = true;
  document.getElementById('active-front-name').textContent = 'Visor de mapa';
  document.getElementById('active-front-description').textContent = 'Ubicación en tiempo real de la operación.';
  document.getElementById('active-front-name').hidden = false;
  document.getElementById('active-front-description').hidden = false;
  document.getElementById('crm-dashboard').hidden = false;
  loadMapViewer();
}
window.showLivreMapViewer = showMapViewer;

function renderDriverManagement(data) {
  const table = document.getElementById('driver-management-table');
  if (!table) return;
  const rows = data.items.map(item => {
    const p = item.raw_payload || item;
    const id = p.driverUserId ?? p.id ?? item.id;
    const name = p.driverName || [p.lastName, p.firstName].filter(Boolean).join(' ') || '—';
    const phone = p.phoneNumber || p.phone || '—';
    const email = p.driverUserEmail || p.mail || p.email || '—';
    const details = Array.isArray(item.vehicleDetails) ? item.vehicleDetails : [];
    const models = details.map(vehicle => vehicle.model).filter(Boolean).join(', ') || p.vehicleModel || p.vehicleType || '—';
    const plates = details.map(vehicle => vehicle.plate).filter(Boolean).join(', ') || (Array.isArray(item.vehicles) && item.vehicles.length ? item.vehicles.join(', ') : (item.vehicle?.plate || '—'));
    const driverImage = crmPhotoUrl(p.driverImage || p.driver_image || p.photo || p.image || p.images);
    return `<tr><td data-label="Nombre">${crmEscape(name)}</td><td data-label="Vehículo"><strong>${crmEscape(models)}</strong></td><td data-label="Dominio">${crmEscape(plates)}</td><td data-label="Teléfono"><span class="driver-phone"><b>🇦🇷</b>${crmEscape(phone)}</span></td><td data-label="Email">${crmEscape(email)}</td><td data-label="Acciones"><button type="button" class="driver-action driver-photo-action" data-driver-photo="${crmEscape(driverImage || '')}" aria-label="Ver foto del chofer" title="Ver foto del chofer" ${driverImage ? '' : 'disabled'}>◉</button><button type="button" class="driver-action" data-driver-edit="${crmEscape(id)}" aria-label="Editar chofer" title="Editar chofer">✏️</button><button type="button" class="driver-action driver-action-danger" data-driver-delete="${crmEscape(id)}" aria-label="Eliminar chofer" title="Eliminar chofer">🗑️</button></td><td data-label="Código">${crmEscape(id)}</td></tr>`;
  }).join('');
  const size = Number(data.size) || crmPageSize;
  const page = Number(data.page) || Math.floor(crmOffset / size) + 1;
  const total = Number(data.total) || 0;
  const totalPages = Math.max(1, Math.ceil(total / size));
  table.innerHTML = `<div class="driver-table-scroll"><table><thead><tr><th>Apellido y Nombre<br><input data-driver-filter="name" placeholder="Buscar"></th><th>Tipo de vehículo<br><input data-driver-filter="vehicleType" placeholder="Buscar"></th><th>Vehículo<br><input data-driver-filter="vehicle" placeholder="Patente"></th><th>Teléfono<br><input data-driver-filter="phone" placeholder="Buscar"></th><th>Email<br><input data-driver-filter="email" placeholder="Buscar"></th><th>Acciones</th><th>Código<br><input data-driver-filter="code" placeholder="Buscar"></th></tr></thead><tbody>${rows || '<tr><td colspan="7">No hay choferes registrados.</td></tr>'}</tbody></table></div><div class="driver-table-footer"><span>Total: ${total}</span><label>Mostrar <select data-driver-size><option value="20" ${size === 20 ? 'selected' : ''}>20</option><option value="50" ${size === 50 ? 'selected' : ''}>50</option><option value="100" ${size === 100 ? 'selected' : ''}>100</option></select></label><span>Página ${page} de ${totalPages}</span><button type="button" data-driver-page="${page - 1}" ${page <= 1 ? 'disabled' : ''}>Anterior</button><button type="button" data-driver-page="${page + 1}" ${page >= totalPages ? 'disabled' : ''}>Siguiente</button></div>`;
  table.querySelectorAll('[data-driver-page]').forEach(button => button.addEventListener('click', () => {
    crmOffset = (Number(button.dataset.driverPage) - 1) * crmPageSize;
    loadCrmData();
  }));
  table.querySelector('[data-driver-size]').addEventListener('change', event => {
    crmPageSize = Number(event.target.value) || 20;
    crmOffset = 0;
    loadCrmData();
  });
  table.querySelectorAll('[data-driver-photo]').forEach(button => button.addEventListener('click', () => {
    if (button.dataset.driverPhoto) openVehiclePhoto(button.dataset.driverPhoto);
  }));

  table.querySelectorAll('[data-driver-edit]').forEach(button => button.addEventListener('click', () => openDriverModal(button.dataset.driverEdit)));
  table.querySelectorAll('[data-driver-delete]').forEach(button => button.addEventListener('click', () => deleteManagedDriver(button.dataset.driverDelete)));
  table.querySelectorAll('[data-driver-filter]').forEach(input => {
    const key = input.dataset.driverFilter;
    input.value = driverFilters[key] || '';
    input.addEventListener('input', () => {
      driverFilters[key] = input.value;
      clearTimeout(crmSearchTimer);
      crmSearchTimer = setTimeout(() => {
        crmOffset = 0;
        loadCrmData();
      }, 300);
    });
  });
}

async function crmSave(path, method, payload, fallback) {
  const response = await fetch(`${HASH_CLOUD_URL}/crm/${path}`, { method, headers: { Authorization: 'Bearer ' + getToken(), 'Content-Type': 'application/json' }, ...(payload ? { body: JSON.stringify(payload) } : {}) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof data.detail === 'string' ? data.detail : fallback);
  return data;
}

// Al editar no se exige lo que nunca se cargó (DNI, ciudad...): sólo nombre y contacto.
function setDriverModalMode(driverId) {
  const modal = document.getElementById('new-driver-modal');
  const editing = Boolean(driverId);
  document.getElementById('new-driver-form').reset();
  if (editing) modal.dataset.editingId = driverId; else delete modal.dataset.editingId;
  document.getElementById('new-driver-title').textContent = editing ? 'Editar chofer' : 'Nuevo chofer';
  document.getElementById('new-driver-submit').textContent = editing ? 'Guardar cambios' : 'Crear chofer';
  ['dni', 'city', 'province', 'phone', 'last-name'].forEach(field => { document.getElementById(`new-driver-${field}`).required = !editing; });
  document.getElementById('new-driver-password').required = !editing;
  document.getElementById('new-driver-password-hint').textContent = editing ? 'Dejala vacía para no cambiarla.' : 'Mínimo 8 caracteres. Entra a la app con su email y esta clave.';
}

async function loadDriverModalOptions() {
  const [vehicles] = await Promise.all([apiCrm('vehicles/options'), loadVehicleOwners()]);
  document.getElementById('new-driver-vehicle').innerHTML = '<option value="">Sin vehículo</option>' + vehicles.items.map(item =>
    `<option value="${crmEscape(item.id)}">${crmEscape([item.plate, item.brand, item.model].filter(Boolean).join(' · '))}</option>`).join('');
}

let driverEditOriginal = null;
async function openDriverModal(driverId) {
  const status = document.getElementById('new-driver-status');
  const submit = document.getElementById('new-driver-submit');
  setDriverModalMode(driverId);
  status.textContent = 'Cargando datos...';
  submit.disabled = true;
  document.getElementById('new-driver-modal').removeAttribute('hidden');
  try {
    const [detail] = await Promise.all([apiCrm(`drivers/${encodeURIComponent(driverId)}/form`), loadDriverModalOptions()]);
    driverEditOriginal = detail;
    const set = (id, value) => { document.getElementById(id).value = value ?? ''; };
    set('new-driver-first-name', detail.firstName);
    set('new-driver-last-name', detail.lastName);
    set('new-driver-dni', detail.dni || '');
    set('new-driver-cuil', detail.cuil);
    set('new-driver-born-date', String(detail.bornDate || '').slice(0, 10));
    set('new-driver-genre', detail.genre);
    set('new-driver-email', detail.email);
    set('new-driver-phone', detail.phone);
    set('new-driver-city', detail.city);
    set('new-driver-province', detail.province);
    set('new-driver-country', detail.country);
    set('new-driver-postal-code', detail.postalCode);
    set('new-driver-street', detail.streetName);
    set('new-driver-street-number', detail.streetNumber);
    set('new-driver-home-type', detail.typeOfLivingPlace || 'HOUSE');
    set('new-driver-floor', detail.floorNumber);
    set('new-driver-travel-percentage', detail.travelPercentage);
    set('new-driver-cost-percentage', detail.costPercentage);
    set('new-driver-owner', detail.vehicleOwnerId);
    set('new-driver-vehicle', detail.vehicleId);
    status.textContent = '';
    submit.disabled = false;
  } catch (error) { status.textContent = 'No se pudo cargar el chofer. Cerrá y volvé a intentar.'; }
}

async function deleteManagedDriver(driverId) {
  if (!window.confirm('¿Eliminar este chofer? Esta acción no se puede deshacer.')) return;
  try {
    await crmSave(`drivers/${encodeURIComponent(driverId)}`, 'DELETE', null, 'No se pudo eliminar el chofer.');
  } catch (error) { window.alert(error.message); return; }
  document.getElementById('crm-status').textContent = 'Chofer eliminado correctamente.';
  loadCrmData();
}

async function loadDriverDetail(driverId) {
  try {
    const detail = await apiCrm(`drivers/${encodeURIComponent(driverId)}/detail`);
    document.getElementById('crm-status').textContent = `Detalle cargado: ${detail.firstName || ''} ${detail.lastName || ''} · ${detail.mail || detail.driverUserEmail || 'sin email'} · ${detail.phoneNumber || 'sin teléfono'}`;
  } catch (error) {
    document.getElementById('crm-status').textContent = 'No se pudo cargar el detalle del chofer.';
  }
}

function renderVehicleManagement(data) {
  const table = document.getElementById('vehicle-management-table');
  const rows = data.items.map(item => {
    const p = item.raw_payload || {};
    const photo = crmPhotoUrl(p.photo || p.image || p.images || item.image_url);
    // La ficha original manda; si no trae el dato, valen las columnas del vehículo en Livre Cloud.
    const raw = p.identificationCard || {};
    const card = { ...raw, domain: raw.domain || p.domain || item.plate, mark: raw.mark || p.brand || item.brand, model: raw.model || p.model || item.model };
    const owner = item.owner_name || p.ownerTitularDescription || p.ownerName || p.owner || p.proprietor ||
      p.vehicleOwner?.name || p.vehicleOwner?.fullName || p.vehicleOwner?.description || (p.ownerId ? `Propietario ${p.ownerId}` : '—');
    return `<tr><td data-label="Código">${crmEscape(item.id)}</td><td data-label="Dominio"><span class="vehicle-domain-cell">${photo && /^https?:\/\//i.test(photo) ? `<img src="${crmEscape(photo)}" alt="Vehículo" loading="lazy">` : '<span class="vehicle-image-empty">—</span>'}${crmEscape(card.domain || p.domain || p.plate || p.licensePlate || '—')}</span></td><td data-label="Marca">${crmEscape(card.mark || p.brand || p.make || '—')}</td><td data-label="Modelo">${crmEscape(card.model || p.model || '—')}</td><td data-label="Tipo">${crmEscape(card.transportType?.name || card.typeTraslated || p.type || p.vehicleType || 'Livre Taxi')}</td><td data-label="Propietario" class="vehicle-owner">${crmEscape(owner)}</td><td data-label="Acciones"><button type="button" class="vehicle-action" data-vehicle-detail="${crmEscape(item.id)}" aria-label="Ver vehículo" title="Ver foto del vehículo">▣</button><button type="button" class="vehicle-action" data-vehicle-edit="${crmEscape(item.id)}" aria-label="Editar vehículo" title="Editar vehículo">✏️</button><button type="button" class="vehicle-action vehicle-action-danger" data-vehicle-delete="${crmEscape(item.id)}" aria-label="Eliminar vehículo" title="Eliminar vehículo">🗑️</button></td></tr>`;
  }).join('');
  const total = Number(data.total) || 0;
  const size = Number(data.size) || crmPageSize;
  const page = Number(data.page) || Math.floor(crmOffset / size) + 1;
  const totalPages = Math.max(1, Math.ceil(total / size));
  table.innerHTML = `<div class="vehicle-table-scroll"><table><thead><tr><th>Código</th><th>Dominio</th><th>Marca</th><th>Modelo</th><th>Tipo</th><th>Propietario</th><th>Acciones</th></tr></thead><tbody>${rows || '<tr><td colspan="8">No hay vehículos registrados.</td></tr>'}</tbody></table></div><div class="vehicle-table-footer"><span>Total: ${total}</span><label>Mostrar <select data-vehicle-size><option value="20" ${size === 20 ? 'selected' : ''}>20</option><option value="50" ${size === 50 ? 'selected' : ''}>50</option><option value="100" ${size === 100 ? 'selected' : ''}>100</option></select></label><span>Página ${page} de ${totalPages}</span><button type="button" data-vehicle-page="${page - 1}" ${page <= 1 ? 'disabled' : ''}>Anterior</button><button type="button" data-vehicle-page="${page + 1}" ${page >= totalPages ? 'disabled' : ''}>Siguiente</button></div>`;
  table.querySelectorAll('[data-vehicle-page]').forEach(button => button.addEventListener('click', () => {
    crmOffset = (Number(button.dataset.vehiclePage) - 1) * crmPageSize;
    loadCrmData();
  }));
  table.querySelectorAll('[data-vehicle-size]').forEach(select => select.addEventListener('change', event => {
    crmPageSize = Number(event.target.value) || 20;
    crmOffset = 0;
    loadCrmData();
  }));
  table.querySelectorAll('[data-vehicle-detail]').forEach(button => button.addEventListener('click', async () => {
    const item = data.items.find(candidate => String(candidate.id) === String(button.dataset.vehicleDetail));
    const payload = item?.raw_payload || item || {};
    const url = crmPhotoUrl(payload.photo || payload.image || payload.images || payload.identificationCard?.photo);
    if (url && /^https?:\/\//i.test(url)) openVehiclePhoto(url);
    else await openVehicleModal(button.dataset.vehicleDetail);
  }));
  table.querySelectorAll('[data-vehicle-edit]').forEach(button => button.addEventListener('click', () => openVehicleModal(button.dataset.vehicleEdit)));
  table.querySelectorAll('[data-vehicle-delete]').forEach(button => button.addEventListener('click', () => deleteManagedVehicle(button.dataset.vehicleDelete)));
}

let ownerEditingId = null;
let ownerPage = 1;
const ownerPageSize = 50;

async function confirmManagedEmail(inputId, role, statusId, button) {
  const email = document.getElementById(inputId).value.trim();
  const status = document.getElementById(statusId);
  if (!email || !/^\S+@\S+\.\S+$/.test(email)) { status.textContent = 'Ingresá un email válido antes de confirmar.'; return; }
  button.disabled = true;
  status.textContent = 'Confirmando email...';
  try {
    const response = await fetch(`${HASH_CLOUD_URL}/crm/confirm-email`, { method: 'POST', headers: { Authorization: 'Bearer ' + getToken(), 'Content-Type': 'application/json' }, body: JSON.stringify({ email, role }) });
    const data = await response.json();
    if (!response.ok) throw new Error(data.detail || 'Livre Cloud no confirmó el email.');
    status.textContent = 'Email confirmado en Livre Cloud.';
  } catch (error) { status.textContent = error.message; } finally { button.disabled = false; }
}

function ownerPayloadFromForm() {
  const value = id => document.getElementById(id).value.trim();
  return {
    carrierId: '', titularType: 'PARTICULAR',
    titularDescription: `${value('new-owner-first-name')} ${value('new-owner-last-name')}`.trim(),
    firstName: value('new-owner-first-name'), lastName: value('new-owner-last-name'),
    cuitNumberTitular: value('new-owner-id-number') || null,
    contactEmail: value('new-owner-email') || null, contactPhone: value('new-owner-phone') || null,
    streetName: value('new-owner-street') || null, streetNumber: value('new-owner-street-number') || null,
    typeOfLivingPlace: 'APARTMENT', postalCode: null, city: value('new-owner-city') || null,
    numberFloor: '0', province: value('new-owner-province') || null,
    country: 'Argentina', identification: 'DNI', notes: value('new-owner-notes') || null,
    vehicles: [], documents: [], existsUser: null,
    cashCollector: true, isOwnerPlatformUser: true,
    paymentSettings: [
      { applyFinancing: true, paymentMethod: 'CHECKING_ACCOUNT' },
      { applyFinancing: true, paymentMethod: 'CREDIT_CARD' },
    ],
  };
}

async function loadVehicleOwners() {
  const q = document.getElementById('owner-management-search')?.value.trim() || '';
  const data = await apiCrm(`vehicle-owners?page=${ownerPage}&size=${ownerPageSize}&q=${encodeURIComponent(q)}`);
  renderVehicleOwners(data);
  const select = document.getElementById('new-driver-owner');
  if (select) {
    const totalPages = Math.max(1, Math.ceil((Number(data.total) || 0) / ownerPageSize));
    const pages = totalPages > 1
      ? await Promise.all(Array.from({ length: totalPages }, (_, index) => apiCrm(`vehicle-owners?page=${index + 1}&size=${ownerPageSize}&q=${encodeURIComponent(q)}`)))
      : [data];
    const owners = pages.flatMap(page => page.items || []);
    select.innerHTML = '<option value="">Sin propietario</option>' + owners.map(item => {
      const p = item.raw_payload || {}; const label = p.titularDescription || [p.firstName, p.lastName].filter(Boolean).join(' ') || `Propietario ${item.id}`;
      return `<option value="${crmEscape(item.id)}">${crmEscape(label)}</option>`;
    }).join('');
  }
}

function renderVehicleOwners(data) {
  const root = document.getElementById('owner-management-table');
  const rows = (data.items || []).map(item => { const p = item.raw_payload || {}; const name = p.titularDescription || [p.firstName, p.lastName].filter(Boolean).join(' ') || '—';    return `<tr><td data-label="Código">${crmEscape(item.id)}</td><td data-label="Nombre">${crmEscape(name)}</td><td data-label="DNI/CUIT">${crmEscape(p.cuitNumberTitular || p.idNumber || '—')}</td><td data-label="Teléfono">${crmEscape(p.contactPhone || '—')}</td><td data-label="Email">${crmEscape(p.contactEmail || '—')}</td><td data-label="Ciudad">${crmEscape(p.city || '—')}</td><td data-label="Acciones"><button type="button" class="vehicle-action" data-owner-edit="${crmEscape(item.id)}" aria-label="Editar propietario" title="Editar propietario">✏️</button><button type="button" class="vehicle-action vehicle-action-danger" data-owner-delete="${crmEscape(item.id)}" aria-label="Eliminar propietario" title="Eliminar propietario">🗑️</button></td></tr>`; }).join('');
  const total = Number(data.total) || 0;
  const totalPages = Math.max(1, Math.ceil(total / ownerPageSize));
  root.innerHTML = `<div class="vehicle-table-scroll"><table><thead><tr><th>Código</th><th>Nombre</th><th>DNI/CUIT</th><th>Teléfono</th><th>Email</th><th>Ciudad</th><th>Acciones</th></tr></thead><tbody>${rows || '<tr><td colspan="7">No hay propietarios registrados.</td></tr>'}</tbody></table></div><div class="vehicle-table-footer"><span>Total: ${total}</span><span>Página ${ownerPage} de ${totalPages}</span><button type="button" data-owner-page="${ownerPage - 1}" ${ownerPage <= 1 ? 'disabled' : ''}>Anterior</button><button type="button" data-owner-page="${ownerPage + 1}" ${ownerPage >= totalPages ? 'disabled' : ''}>Siguiente</button></div>`;
  root.querySelectorAll('[data-owner-edit]').forEach(button => button.addEventListener('click', () => openOwnerModal(button.dataset.ownerEdit)));
  root.querySelectorAll('[data-owner-delete]').forEach(button => button.addEventListener('click', () => deleteVehicleOwner(button.dataset.ownerDelete)));
  root.querySelectorAll('[data-owner-page]').forEach(button => button.addEventListener('click', () => {
    ownerPage = Number(button.dataset.ownerPage);
    loadVehicleOwners();
  }));
}

async function deleteVehicleOwner(ownerId) {
  if (!window.confirm('¿Eliminar este propietario? Esta acción no se puede deshacer.')) return;
  fetch(`${HASH_CLOUD_URL}/crm/vehicle-owners/${encodeURIComponent(ownerId)}`, { method: 'DELETE', headers: { Authorization: 'Bearer ' + getToken() } })
    .then(async response => { const data = await response.json().catch(() => ({})); if (!response.ok) throw new Error(data.detail || 'No se pudo eliminar el propietario.'); return data; })
    .then(() => { document.getElementById('crm-status').textContent = 'Propietario eliminado correctamente.'; loadVehicleOwners(); })
    .catch(error => { window.alert(error.message); });
}

async function openOwnerModal(ownerId = null) {
  ownerEditingId = ownerId;
  document.getElementById('new-owner-form').reset();
  document.getElementById('new-owner-status').textContent = '';
  document.getElementById('new-owner-title').textContent = ownerId ? 'Editar propietario' : 'Nuevo propietario';
  document.getElementById('new-owner-submit').textContent = ownerId ? 'Guardar cambios' : 'Crear propietario';
  if (ownerId) {
    const p = await apiCrm(`vehicle-owners/${encodeURIComponent(ownerId)}`);
    const normalized = p.raw_payload || p.rawPayload || p;
    const set = (id, value) => { document.getElementById(id).value = value ?? ''; };
    set('new-owner-first-name', p.firstName ?? p.first_name ?? normalized.firstName ?? normalized.first_name);
    set('new-owner-last-name', p.lastName ?? p.last_name ?? normalized.lastName ?? normalized.last_name);
    set('new-owner-id-number', p.identification ?? p.cuitNumberTitular ?? p.idNumber ?? normalized.cuitNumberTitular ?? normalized.idNumber);
    set('new-owner-email', p.email ?? p.contactEmail ?? normalized.contactEmail);
    set('new-owner-phone', p.phone ?? p.contactPhone ?? normalized.contactPhone);
    set('new-owner-city', p.city ?? normalized.city);
    set('new-owner-province', p.province ?? normalized.province);
    set('new-owner-street', p.street ?? p.streetName ?? normalized.streetName);
    set('new-owner-street-number', p.street_number ?? p.streetNumber ?? normalized.streetNumber);
    set('new-owner-notes', p.notes ?? normalized.notes);
  }
  document.getElementById('new-owner-modal').removeAttribute('hidden');
  document.getElementById('new-owner-first-name').focus();
}

function closeOwnerModal() { document.getElementById('new-owner-modal').setAttribute('hidden', ''); ownerEditingId = null; }

async function saveVehicleOwner(event) {
  event.preventDefault();
  const status = document.getElementById('new-owner-status'); const submit = document.getElementById('new-owner-submit');
  if (!event.currentTarget.reportValidity()) return;
  submit.disabled = true; status.textContent = ownerEditingId ? 'Guardando...' : 'Creando...';
  try {
    const response = await fetch(`${HASH_CLOUD_URL}/crm/vehicle-owners${ownerEditingId ? `/${encodeURIComponent(ownerEditingId)}` : ''}`, { method: ownerEditingId ? 'PUT' : 'POST', headers: { Authorization: 'Bearer ' + getToken(), 'Content-Type': 'application/json' }, body: JSON.stringify(ownerPayloadFromForm()) });
    const data = await response.json(); if (!response.ok) throw new Error(data.detail || 'No se pudo guardar el propietario.');
    const wasEditing = Boolean(ownerEditingId); closeOwnerModal(); document.getElementById('crm-status').textContent = wasEditing ? 'Propietario actualizado correctamente.' : 'Propietario creado correctamente.'; loadVehicleOwners();
  } catch (error) { status.textContent = error.message; } finally { submit.disabled = false; }
}

function closeNewClientModal() { document.getElementById('new-client-modal').setAttribute('hidden', ''); }

function openClientModal(client = null) {
  const modal = document.getElementById('new-client-modal');
  document.getElementById('new-client-form').reset();
  if (client) modal.dataset.editingId = client.id; else delete modal.dataset.editingId;
  document.getElementById('new-client-title').textContent = client ? 'Editar cliente' : 'Nuevo cliente';
  document.getElementById('new-client-submit').textContent = client ? 'Guardar cambios' : 'Crear cliente';
  document.getElementById('new-client-last-name').required = !client;
  document.getElementById('new-client-first-name').value = client?.firstName || '';
  document.getElementById('new-client-last-name').value = client?.lastName || '';
  document.getElementById('new-client-email').value = client?.email || '';
  document.getElementById('new-client-phone').value = client?.phone || '';
  document.getElementById('new-client-country').value = client?.country || 'Argentina';
  document.getElementById('new-client-status').textContent = '';
  modal.removeAttribute('hidden');
  document.getElementById('new-client-first-name').focus();
}
function openNewClientModal() { openClientModal(); }
async function editClient(clientId) {
  try { openClientModal(await apiCrm(`passengers/${encodeURIComponent(clientId)}`)); }
  catch (error) { window.alert('No se pudo cargar el cliente.'); }
}

async function createManagedClient(event) {
  event.preventDefault();
  const form = event.currentTarget; const status = document.getElementById('new-client-status'); const submit = document.getElementById('new-client-submit');
  if (!form.reportValidity()) return;
  const value = id => document.getElementById(id).value.trim();
  const payload = { firstName: value('new-client-first-name'), lastName: value('new-client-last-name'), email: value('new-client-email') || null, phone: value('new-client-phone'), country: value('new-client-country') || 'Argentina' };
  submit.disabled = true; status.textContent = 'Guardando...';
  try {
    const editingId = document.getElementById('new-client-modal').dataset.editingId;
    await crmSave(editingId ? `clients/${encodeURIComponent(editingId)}` : 'clients', editingId ? 'PUT' : 'POST', payload, 'No se pudo guardar el cliente.');
    closeNewClientModal();
    document.getElementById('crm-status').textContent = editingId ? 'Cliente actualizado correctamente.' : 'Cliente creado correctamente.';
    void refreshVisibleCrm();
  } catch (error) { status.textContent = error.message; } finally { submit.disabled = false; }
}

function closeNewDriverModal() {
  document.getElementById('new-driver-modal').setAttribute('hidden', '');
}

function openNewDriverModal() {
  setDriverModalMode(null);
  document.getElementById('new-driver-status').textContent = '';
  document.getElementById('new-driver-submit').disabled = false;
  document.getElementById('new-driver-modal').removeAttribute('hidden');
  loadDriverModalOptions().catch(() => { document.getElementById('new-driver-status').textContent = 'No se pudieron cargar los vehículos y propietarios.'; });
  document.getElementById('new-driver-first-name').focus();
}

async function createManagedDriver(event) {
  event?.preventDefault();
  const form = document.getElementById('new-driver-form');
  const status = document.getElementById('new-driver-status');
  const submit = document.getElementById('new-driver-submit');
  if (!form.reportValidity()) return;
  const value = id => document.getElementById(id).value.trim();
  const editingId = document.getElementById('new-driver-modal').dataset.editingId;
  const bornDate = value('new-driver-born-date');
  const imageFile = document.getElementById('new-driver-image').files[0];
  const driverImage = imageFile ? await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(imageFile); }) : null;
  const payload = {
    cuil: value('new-driver-cuil') || null,
    dni: Number(value('new-driver-dni')),
    driverImage,
    bornDate: bornDate ? `${bornDate}T03:00:00.000Z` : null,
    firstName: value('new-driver-first-name'), lastName: value('new-driver-last-name'),
    genre: value('new-driver-genre') || null, age: null,
    city: value('new-driver-city'), province: value('new-driver-province'), country: value('new-driver-country') || 'Argentina',
    driverUserEmail: value('new-driver-email'), phoneNumber: value('new-driver-phone'),
    streetName: value('new-driver-street'), streetNumber: value('new-driver-street-number'),
    typeOfLivingPlace: value('new-driver-home-type'), floorNumber: value('new-driver-floor'), postalCode: value('new-driver-postal-code'),
    languages: [{ name: 'carrier.drivers.new_edit.languages.spanish', languageLevel: 5 }],
    driverSchedule: [2, 3, 4, 5, 6, 7, 1].map(dayNumber => ({ dayNumber, from: null, to: null })),
    travelPercentage: value('new-driver-travel-percentage') || '15', costPercentage: Number(value('new-driver-cost-percentage') || 0),
    paymentSettings: [
      { applyFinancing: false, isEnabled: true, paymentMethod: 'CREDIT_CARD' },
      { applyFinancing: false, isEnabled: true, paymentMethod: 'CHECKING_ACCOUNT' },
      { applyFinancing: false, isEnabled: true, paymentMethod: 'CASH' },
    ],
    vehicles: [], documents: [], vehicleOwnerId: Number(value('new-driver-owner')) || null,
    vehicleId: Number(value('new-driver-vehicle')) || null,
    password: document.getElementById('new-driver-password').value || undefined,
  };
  submit.disabled = true;
  if (editingId) {
    status.textContent = 'Guardando...';
    try {
      const original = driverEditOriginal || {};
      const changes = {
        email: payload.driverUserEmail, phone: payload.phoneNumber, dni: payload.dni || null, vehicleId: payload.vehicleId, vehicleOwnerId: payload.vehicleOwnerId,
        cuil: payload.cuil, bornDate: payload.bornDate, genre: payload.genre, city: payload.city, province: payload.province, country: payload.country,
        streetName: payload.streetName, streetNumber: payload.streetNumber, typeOfLivingPlace: payload.typeOfLivingPlace, floorNumber: payload.floorNumber,
        postalCode: payload.postalCode, travelPercentage: payload.travelPercentage, costPercentage: payload.costPercentage,
      };
      // El vehículo se manda sólo si cambió: algunos choferes históricos tienen más de uno.
      if ((changes.vehicleId || null) === (original.vehicleId || null)) delete changes.vehicleId;
      if (payload.firstName !== (original.firstName || '') || payload.lastName !== (original.lastName || '')) changes.name = `${payload.firstName} ${payload.lastName}`.trim();
      if (driverImage) changes.driverImage = driverImage;
      if (payload.password) changes.password = payload.password;
      await crmSave(`drivers/${encodeURIComponent(editingId)}`, 'PUT', changes, 'No se pudo guardar el chofer.');
      closeNewDriverModal();
      document.getElementById('crm-status').textContent = 'Chofer actualizado correctamente.';
      void refreshVisibleCrm();
    } catch (error) { status.textContent = error.message; } finally { submit.disabled = false; }
    return;
  }
  status.textContent = 'Creando chofer...';
  try {
    const response = await fetch(`${HASH_CLOUD_URL}/crm/drivers`, { method: 'POST', headers: { Authorization: 'Bearer ' + getToken(), 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    const data = await response.json();
    if (!response.ok) throw new Error(data.detail || 'No se pudo crear el chofer.');
    closeNewDriverModal();
    document.getElementById('crm-status').textContent = 'Chofer creado correctamente.';
    loadCrmData();
  } catch (error) { status.textContent = error.message; } finally { submit.disabled = false; }
}

function closeNewVehicleModal() {
  document.getElementById('new-vehicle-modal').setAttribute('hidden', '');
}

function setVehicleModalMode(vehicleId) {
  const modal = document.getElementById('new-vehicle-modal');
  if (vehicleId) modal.dataset.editingId = vehicleId; else delete modal.dataset.editingId;
  modal.querySelectorAll('input').forEach(input => { input.value = ''; });
  document.getElementById('new-vehicle-title').textContent = vehicleId ? 'Editar vehículo' : 'Nuevo vehículo';
  document.getElementById('new-vehicle-submit').textContent = vehicleId ? 'Guardar cambios' : 'Crear vehículo';
}

async function loadVehicleModalOptions() {
  vehicleTypesPromise = vehicleTypesPromise || apiCrm('vehicles/types');
  let types;
  try { types = await vehicleTypesPromise; } catch (error) { vehicleTypesPromise = null; throw error; }
  await loadVehicleOwners();
  document.getElementById('new-vehicle-type').innerHTML = (types.items || []).map(type => `<option value="${crmEscape(type.id)}">${crmEscape(type.name || type.description || type.id)}</option>`).join('');
  document.getElementById('new-vehicle-owner').innerHTML = document.getElementById('new-driver-owner').innerHTML;
}

function openNewVehicleModal() {
  const modal = document.getElementById('new-vehicle-modal');
  const status = document.getElementById('new-vehicle-status');
  setVehicleModalMode(null);
  status.textContent = 'Cargando tipos...';
  document.getElementById('new-vehicle-submit').disabled = false;
  // Abrir primero evita que la latencia de Livre Cloud bloquee el popup.
  modal.removeAttribute('hidden');
  document.getElementById('new-vehicle-domain').focus();
  loadVehicleModalOptions().then(() => { status.textContent = ''; })
    .catch(() => { status.textContent = 'No se pudieron cargar los tipos de vehículo.'; });
}

async function createManagedVehicle() {
  const status = document.getElementById('new-vehicle-status');
  const submit = document.getElementById('new-vehicle-submit');
  const value = id => document.getElementById(id).value.trim();
  const card = { domain: value('new-vehicle-domain'), mark: value('new-vehicle-brand'), model: value('new-vehicle-model'), yearOfVehicle: value('new-vehicle-year'), color: value('new-vehicle-color'), vehicleTypeId: value('new-vehicle-type'), chassis: value('new-vehicle-chassis') || null, motor: value('new-vehicle-motor') || null };
  if ([card.domain, card.mark, card.model, card.yearOfVehicle, card.color, card.vehicleTypeId].some(item => !item)) { status.textContent = 'Completá todos los campos obligatorios.'; return; }
  submit.disabled = true; status.textContent = 'Guardando...';
  try {
    const image = document.getElementById('new-vehicle-image').files[0];
    const photo = image ? await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(image); }) : null;
    const editingId = document.getElementById('new-vehicle-modal').dataset.editingId;
    const vehicleOwnerId = Number(value('new-vehicle-owner')) || null;
    if (editingId) await crmSave(`vehicles/${encodeURIComponent(editingId)}`, 'PUT', { identificationCard: card, vehicleOwnerId, photo }, 'No se pudo guardar el vehículo.');
    else await crmSave('vehicles', 'POST', { documents: [], identificationCard: card, characteristics: { haveAirConditioner: false, haveGas: false, haveDiesel: false, haveLuggage: false, haveMascotsPlace: false, kmsTraveled: 0 }, vehicleOwnerId, photo }, 'No se pudo crear el vehículo.');
    document.getElementById('new-vehicle-modal').setAttribute('hidden', '');
    document.getElementById('crm-status').textContent = editingId ? 'Vehículo actualizado correctamente.' : 'Vehículo creado correctamente.';
    loadCrmData();
  } catch (error) { status.textContent = error.message; } finally { submit.disabled = false; }
}

async function openVehicleModal(vehicleId) {
  const status = document.getElementById('new-vehicle-status');
  const submit = document.getElementById('new-vehicle-submit');
  setVehicleModalMode(vehicleId);
  status.textContent = 'Cargando datos...';
  submit.disabled = true;
  document.getElementById('new-vehicle-modal').removeAttribute('hidden');
  try {
    const [data] = await Promise.all([apiCrm(`vehicles/${encodeURIComponent(vehicleId)}`), loadVehicleModalOptions()]);
    const card = (data.raw_payload || {}).identificationCard || {};
    const set = (id, value) => { document.getElementById(id).value = value ?? ''; };
    const type = String(data.vehicle_type || card.vehicleTypeId || '');
    const select = document.getElementById('new-vehicle-type');
    // Los vehículos históricos usan otros nombres de tipo: se conservan.
    if (type && ![...select.options].some(option => option.value === type)) select.add(new Option(type, type));
    set('new-vehicle-domain', data.plate || card.domain);
    set('new-vehicle-brand', data.brand || card.mark);
    set('new-vehicle-model', data.model || card.model);
    set('new-vehicle-year', data.year || card.yearOfVehicle);
    set('new-vehicle-color', data.color || card.color);
    set('new-vehicle-type', type);
    set('new-vehicle-chassis', data.chassis || card.chassis);
    set('new-vehicle-motor', data.motor || card.motor);
    set('new-vehicle-owner', data.owner_id);
    status.textContent = '';
    submit.disabled = false;
  } catch (error) { status.textContent = 'No se pudo cargar el vehículo. Cerrá y volvé a intentar.'; }
}

async function deleteManagedVehicle(vehicleId) {
  if (!window.confirm('¿Eliminar este vehículo? Esta acción no se puede deshacer.')) return;
  try {
    await crmSave(`vehicles/${encodeURIComponent(vehicleId)}`, 'DELETE', null, 'No se pudo eliminar el vehículo.');
  } catch (error) { window.alert(error.message); return; }
  document.getElementById('crm-status').textContent = 'Vehículo eliminado correctamente.';
  loadCrmData();
}

function renderTravelDistribution(distribution = {}) {
  const render = (elementId, points, formatLabel) => {
    const target = document.getElementById(elementId);
    if (!target) return;
    const values = Array.isArray(points) ? points : [];
    const max = Math.max(1, ...values.map(point => Number(point.total) || 0));
    target.classList.add('distribution-bars');
    target.innerHTML = values.length ? values.map(point => {
      const total = Number(point.total) || 0;
      const label = formatLabel(point.label);
      return `<div class="distribution-bar" title="${crmEscape(`${label}: ${total} viajes`)}"><span class="distribution-bar-value">${total}</span><i style="height:${Math.max(2, (total / max) * 100)}%"></i><small>${crmEscape(label)}</small></div>`;
    }).join('') : '<span>Sin datos de distribución</span>';
  };
  render('travel-distribution-hourly', distribution.hourly, label => String(label || '').slice(11, 16));
  render('travel-distribution-daily', distribution.daily, label => String(label || '').slice(5));
}

// Viaje de la calle: el conductor levantó a alguien sin pedido previo y cobra lo recorrido.
function streetTripDestination(trip) {
  if (trip.status === 'in_progress') return 'En curso, se define al finalizar';
  if (trip.status !== 'completed') return '—';
  const km = Number(trip.route_distance_km);
  return `${trip.destino || '—'}${Number.isFinite(km) && trip.route_distance_km != null ? ` · ${km.toFixed(1).replace('.', ',')} km` : ''}`;
}

function renderTravelManagement(data, summary) {
  const table = document.getElementById('travel-management-table');
  const stateLabels = {
    SEARCHING_DRIVER: 'Buscando conductor', WITH_DRIVER_ASSIGNED: 'Conductor asignado', RESERVED: 'Reservado',
    CLOSING_TRAVEL: 'Cerrando viaje', GOING_TO_CLIENT: 'En camino al pasajero', GOING_TO_DESTINATION: 'En camino al destino',
    SCHEDULED: 'Programado', NO_AUTH: 'Sin autorización', NO_PAY: 'Sin pago', IN_CONFLICT: 'En conflicto',
    LOST: 'Perdido', CANCELED: 'Cancelado', CANCELLED: 'Cancelado', DONE: 'Finalizado',
  };
  const pick = (payload, keys) => { for (const key of keys) if (payload[key] !== undefined && payload[key] !== null && payload[key] !== '') return payload[key]; return '—'; };
  const cancellableStates = new Set(['SEARCHING_DRIVER', 'WITH_DRIVER_ASSIGNED', 'RESERVED', 'GOING_TO_CLIENT', 'GOING_TO_DESTINATION', 'CLOSING_TRAVEL', 'SCHEDULED', 'IN_CONFLICT']);
  const rows = data.items.map(item => {
    const p = { ...item, ...(item.raw_payload || {}) };
    if (p.origen !== undefined) p.origin = p.origen;
    if (p.destino !== undefined) p.destination = p.destino;
    if (p.created_at !== undefined) p.travelDate = p.created_at;
    if (p.status === 'pending' || p.status === 'searching') p.state = 'SEARCHING_DRIVER';
    if (p.status === 'confirmed' || p.status === 'assigned') p.state = 'WITH_DRIVER_ASSIGNED';
    if (p.status === 'arriving') p.state = 'GOING_TO_CLIENT';
    if (p.status === 'in_progress') p.state = 'GOING_TO_DESTINATION';
    if (p.status === 'scheduled') p.state = 'SCHEDULED';
    if (p.status === 'conflict') p.state = 'IN_CONFLICT';
    if (p.status === 'lost') p.state = 'LOST';
    if (p.status === 'completed' || p.status === 'done') p.state = 'DONE';
    if (p.status === 'cancelled') p.state = 'CANCELLED';
    const state = pick(p, ['state', 'status', 'travelStatus']);
    const driver = firstNameOnly(p.driverFirstName || p.driverName || p.driver || p.tracking_driver_name) || (p.assigned_driver_user_id ? `ID ${p.assigned_driver_user_id}` : '—');
    const passenger = p.passengerFirstName || firstNameOnly(p.passengerName || p.passenger) || '—';
    const isStreet = p.source === 'street';
    const streetFare = isStreet && p.status === 'completed' && p.original_fare != null ? ` · ${formatHistoryAmount(p.original_fare)}` : '';
    const destinationText = isStreet ? streetTripDestination(p) + streetFare : (shortAddressText(p.destination || p.to) || '—');
    const streetTag = isStreet ? '<br><small>Viaje de la calle</small>' : '';
    const readableState = state.split('-').map(value => stateLabels[value] || value).join(' · ');
    const travelId = p.travelId ?? p.id ?? item.id;
    const canCancel = state.split('-').some(value => cancellableStates.has(value));
    const action = canCancel ? `<button type="button" class="travel-cancel-row" data-travel-cancel="${crmEscape(travelId)}">Cancelar</button>` : '—';
    const serviceType = p.service_type_id === 2 || String(p.service_type_id) === '2' ? 'Ahorro' : p.service_type_id === 1 || String(p.service_type_id) === '1' ? 'Express' : p.service_type_name || p.serviceType || p.type || p.travelType || '—';
    const travelDate = p.scheduled_at || p.scheduledAt || p.travelDate || p.creationDate;
    const scheduledBanner = p.status === 'scheduled' && travelDate ? `<div class="scheduled-trip-banner"><strong>PROGRAMADO</strong><span>${crmEscape(formatArgentinaDate(travelDate))}</span><small>La búsqueda de chofer comienza con anticipación</small></div>` : '';
    return `<tr class="${p.status === 'scheduled' ? 'scheduled-trip-row' : ''}"><td>${crmEscape(serviceType)}${streetTag}${scheduledBanner}</td><td class="travel-addr" title="${crmEscape(p.origin || p.from || '')}">${crmEscape(shortAddressText(p.origin || p.from) || '—')}</td><td class="travel-addr" title="${crmEscape(isStreet ? destinationText : p.destination || p.to || '')}">${crmEscape(destinationText)}</td><td>${action}</td><td>${crmEscape(driver)}</td><td>${crmEscape(passenger)}</td><td>${crmEscape(travelId)}</td><td>${crmEscape(travelDate ? formatArgentinaDate(travelDate) : '—')}</td><td><span class="travel-state">${crmEscape(readableState)}</span></td></tr>`;
  }).join('');
  const size = Number(data.size) || travelPageSize;
  const page = Number(data.page) || 1;
  const totalPages = Math.max(1, Math.ceil((Number(data.total) || 0) / size));
  table.innerHTML = `<div class="travel-table-scroll"><table><thead><tr><th>Tipo</th><th>Origen</th><th>Destino</th><th>Acciones</th><th>Chofer</th><th>Pasajero</th><th>Código</th><th>Fecha</th><th>Estado</th></tr></thead><tbody>${rows || '<tr><td colspan="9">No hay viajes registrados.</td></tr>'}</tbody></table></div><div class="travel-table-footer"><span>Total: ${data.total || 0}</span><label>Mostrar <select data-travel-size><option value="20" ${size === 20 ? 'selected' : ''}>20</option><option value="50" ${size === 50 ? 'selected' : ''}>50</option><option value="100" ${size === 100 ? 'selected' : ''}>100</option></select></label><span>Página ${page} de ${totalPages}</span><button type="button" data-travel-page="${page - 1}" ${page <= 1 ? 'disabled' : ''}>Anterior</button><button type="button" data-travel-page="${page + 1}" ${page >= totalPages ? 'disabled' : ''}>Siguiente</button></div>`;
  table.querySelectorAll('[data-travel-cancel]').forEach(button => button.addEventListener('click', () => cancelManagedTravel(button)));
  table.querySelectorAll('[data-travel-page]').forEach(button => button.addEventListener('click', () => {
    crmOffset = (Number(button.dataset.travelPage) - 1) * travelPageSize;
    loadCrmData();
  }));
  table.querySelector('[data-travel-size]').addEventListener('change', event => {
    travelPageSize = Number(event.target.value) || 20;
    crmOffset = 0;
    loadCrmData();
  });
  const sync = summary.last_sync && (summary.last_sync.finished_at || summary.last_sync.started_at);
  document.getElementById('travel-management-sync').textContent = sync ? `Última actualización: ${sync}` : 'Última actualización: —';
  renderTravelDistribution(data.distribution);
}
async function cancelManagedTravel(button) {
  const travelId = button.dataset.travelCancel;
  if (!travelId || !window.confirm(`¿Cancelar el viaje ${travelId}?`)) return;
  button.disabled = true;
  button.textContent = 'Cancelando...';
  try {
    const response = await fetch(`${HASH_CLOUD_URL}/crm/travels/${encodeURIComponent(travelId)}/cancel`, {
      method: 'PUT', headers: { Authorization: 'Bearer ' + getToken() },
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.detail || 'No se pudo cancelar el viaje.');
    document.getElementById('crm-status').textContent = data.message || 'Viaje cancelado correctamente.';
    loadCrmData();
  } catch (error) {
    button.disabled = false;
    button.textContent = 'Cancelar';
    document.getElementById('crm-status').textContent = error.message || 'No se pudo cancelar el viaje.';
  }
}

async function loadCrmData() {
  const status = document.getElementById('crm-status');
  const loadSequence = ++crmLoadSequence;
  crmLoadController?.abort();
  crmLoadController = new AbortController();
  const requestOptions = { signal: crmLoadController.signal };
  status.textContent = 'Cargando datos...';
  try {
    const resource = document.getElementById('crm-resource').value;
    const params = new URLSearchParams({ limit: resource === 'vehicles' ? '20' : '50', offset: String(crmOffset) });
    const query = resource === 'travels'
      ? document.getElementById('travel-management-search').value
      : resource === 'vehicles'
        ? document.getElementById('vehicle-management-search').value
        : document.getElementById('crm-search').value;
    if (query.trim()) params.set('q', query.trim());
    if (resource === 'travels') {
      const dateFrom = document.getElementById('travel-management-date-from').value;
      const dateTo = document.getElementById('travel-management-date').value;
      if (dateFrom) params.set('date_from', dateFrom);
      if (dateTo) params.set('date_to', dateTo);
      if (travelStateFilter) params.set('state', travelStateFilter);
    }
    if (crmMode === 'control') {
      const snapshot = await apiCrm('operational', requestOptions);
      if (loadSequence !== crmLoadSequence) return;
      renderOperationalDashboard(snapshot);
      status.textContent = 'Datos operativos actualizados.';
      return;
    }
    if (resource === 'travels') {
      const liveParams = new URLSearchParams({
        page: String(Math.floor(crmOffset / travelPageSize) + 1),
        size: String(travelPageSize),
        q: query.trim(),
        state: travelStateFilter,
        date_to: document.getElementById('travel-management-date').value,
      });
      if (document.getElementById('travel-management-date-from').value) {
        liveParams.set('date_from', document.getElementById('travel-management-date-from').value);
      }
      const data = await apiCrm('travels/live?' + liveParams.toString(), requestOptions);
      renderTravelManagement(data, {});
      const totals = data.totals || {};
      const counts = ['toAsignQuantity', 'inProgressQuantity', 'scheduledQuantity', 'inConflictQuantity', 'lostQuantity', 'cancelledQuantity', 'doneQuantity'];
      document.querySelectorAll('#travel-management-view .travel-status-tabs small').forEach((node, index) => {
        node.textContent = totals[counts[index]] ?? 0;
      });
      status.textContent = 'Viajes actualizados desde Livre Cloud.';
      return;
    }
    if (resource === 'passengers') {
      const liveParams = new URLSearchParams({
        page: String(Math.floor(crmOffset / crmPageSize) + 1),
        size: String(crmPageSize),
        q: query.trim(),
      });
      const data = await apiCrm('passengers?' + liveParams.toString(), requestOptions);
      if (loadSequence !== crmLoadSequence) return;
      renderCrmTable({
        resource: 'passengers',
        items: data.items.map(normalizeCrmPassenger),
        total: data.total,
        page: data.page,
        size: data.size,
      });
      status.textContent = 'Clientes actualizados desde la base local.';
      return;
    }
    if (resource === 'vehicles') {
      const liveParams = new URLSearchParams({ page: String(Math.floor(crmOffset / crmPageSize) + 1), size: String(crmPageSize), q: query.trim() });
      const data = await apiCrm('vehicles/live?' + liveParams.toString(), requestOptions);
      if (loadSequence !== crmLoadSequence) return;
      renderVehicleManagement(data);
      status.textContent = 'Vehículos actualizados desde Livre Cloud.';
      return;
    }
    if (resource === 'drivers') {
      const liveParams = new URLSearchParams({
        page: String(Math.floor(crmOffset / crmPageSize) + 1),
        size: String(crmPageSize),
        driver_code: driverFilters.code.trim(),
        driver_name: driverFilters.name.trim(),
        phone: driverFilters.phone.trim(),
        email: driverFilters.email.trim(),
        vehicle: driverFilters.vehicle.trim(),
        vehicle_type: driverFilters.vehicleType.trim(),
      });
      const data = await apiCrm('drivers/live?' + liveParams.toString(), requestOptions);
      if (loadSequence !== crmLoadSequence) return;
      renderDriverManagement(data);
      status.textContent = 'Choferes actualizados desde Livre Cloud.';
      return;
    }
    const [summary, data] = await Promise.all([
      apiCrm('summary', requestOptions),
      apiCrm(resource + '?' + params.toString(), requestOptions),
    ]);
    if (loadSequence !== crmLoadSequence) return;
    if (resource === 'drivers') renderDriverManagement(data);
    else if (resource === 'vehicles') renderVehicleManagement(data);
    else {
      renderCrmCards(summary);
      renderCrmTable(data);
    }
    status.textContent = summary.last_sync ? `Última sincronización: ${new Date(summary.last_sync.finished_at || summary.last_sync.started_at).toLocaleString('es-AR')}` : '';
  } catch (error) {
    if (error.name === 'AbortError' || loadSequence !== crmLoadSequence) return;
    status.textContent = 'No se pudieron cargar los datos del CRM.';
    console.error(error);
  }
}


async function loadAgencyCommissions() {
  const status = document.getElementById('agency-commissions-status');
  const from = document.getElementById('agency-commissions-from').value;
  const to = document.getElementById('agency-commissions-to').value;
  const owner = document.getElementById('agency-commissions-owner').value;
  status.textContent = 'Consultando Livre Cloud...';
  try {
    const params = new URLSearchParams({ date_from: from, date_to: to, owner_id: owner, size: '50' });
    const data = await apiCrm('agency-commissions?' + params.toString());
    const ownerSelect = document.getElementById('agency-commissions-owner');
    const selected = ownerSelect.value;
    ownerSelect.innerHTML = '<option value="">Todos</option>' + (data.owners || []).map(item =>
      `<option value="${crmEscape(item.id)}">${crmEscape(item.name || '')}</option>`
    ).join('');
    ownerSelect.value = selected || data.owner_id || '';
    const totals = data.totals || {};
    document.getElementById('agency-commissions-totals').innerHTML = [
      ['Viajes', totals.trips], ['De la calle', totals.street_trips ?? 0], ['Vehículos', totals.vehicles], ['Total liquidado', totals.total],
      ['Comisión', totals.commission], ['Porcentaje', totals.commission_percent == null ? '—' : `${totals.commission_percent}%`],
    ].map(([label, value]) => `<article class="crm-card"><strong>${crmEscape(value)}</strong><span>${label}</span></article>`).join('');
    const rows = (data.items || []).map(row => `<tr><td>${crmEscape(row.travel_id)}</td><td>${row.source === 'street' ? 'Viaje de la calle' : 'Pedido'}</td><td>${crmEscape(row.vehicle)}</td><td>${crmEscape(row.vehicle_model)}</td><td>${crmEscape(row.owner)}</td><td>${crmEscape(row.total)}</td><td>${crmEscape(row.commission)}</td><td>${crmEscape(row.commission_percent)}%</td><td>${row.settled ? 'Liquidada' : 'Pendiente'}</td></tr>`).join('');
    document.getElementById('agency-commissions-table').innerHTML = rows ? `<div class="vehicle-table-scroll"><table><thead><tr><th>Viaje</th><th>Tipo</th><th>Vehículo</th><th>Modelo</th><th>Propietario</th><th>Total</th><th>Comisión</th><th>%</th><th>Estado</th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="crm-empty">No hay viajes Express completados para el período seleccionado.</p>';
    status.textContent = `${data.total || 0} liquidación(es) encontradas.`;
  } catch (error) {
    status.textContent = 'No se pudieron cargar las comisiones.';
    console.error(error);
  }
}

async function settleAgencyCommissions() {
  const status = document.getElementById('agency-commissions-status');
  const button = document.getElementById('agency-commissions-settle');
  if (!window.confirm('¿Liquidar únicamente viajes Express completados pendientes?')) return;
  button.disabled = true;
  status.textContent = 'Liquidando viajes Express...';
  try {
    const data = await apiCrm('agency-commissions/settle', { method: 'POST' });
    status.textContent = `${data.settled_count || 0} viaje(s) Express liquidado(s).`;
    await loadAgencyCommissions();
  } catch (error) {
    status.textContent = 'No se pudieron liquidar las comisiones.';
    console.error(error);
  } finally { button.disabled = false; }
}

function showTariff() {
  hideTravelHistory();
  crmVisible = true;
  setChatWorkspaceVisible(false);
  crmMode = 'tariff';
  document.getElementById('crm-title').textContent = 'Tarifa';
  document.getElementById('crm-subtitle').textContent = 'Configuración administrable de Express y Ahorro.';
  ['crm-cards', 'travel-management-view', 'driver-management-view', 'vehicle-management-view', 'owner-management-view', 'agency-commissions-view', 'tariff-view', 'operational-view', 'map-view', 'crm-toolbar', 'crm-table-wrap'].forEach(id => { const node = document.getElementById(id) || document.querySelector('.' + id); if (node) node.hidden = true; });
  document.getElementById('tariff-view').hidden = false;
  document.getElementById('travel-management-view').hidden = true;
  document.getElementById('passenger-chat-view').hidden = true;
  document.getElementById('message-list').hidden = true;
  document.getElementById('composer').hidden = true;
  document.getElementById('travel-form-view').hidden = true;
  document.getElementById('crm-dashboard').hidden = false;
  document.getElementById('active-front-name').textContent = 'Tarifa';
  document.getElementById('active-front-description').textContent = 'Configuración administrable de Express y Ahorro.';
  document.getElementById('active-front-name').hidden = false;
  document.getElementById('active-front-description').hidden = false;
  loadTariff();
}

async function loadTariff() {
  const status = document.getElementById('tariff-status');
  status.textContent = 'Cargando configuración...';
  try {
    const data = await apiCrm('tariff');
    document.getElementById('tariff-premium-km').value = data.premium_price_per_km ?? '';
    document.getElementById('tariff-premium-fixed').value = data.premium_fixed_cost ?? '';
    document.getElementById('tariff-ahorro-discount').value = data.ahorro_discount_percentage ?? '';
    document.getElementById('tariff-formula').textContent = data.formula || '—';
    const tariffForm = document.getElementById('tariff-form');
    tariffForm.querySelectorAll('input').forEach(input => { input.disabled = !window.canEditTariff; });
    const saveButton = tariffForm.querySelector('button[type="submit"]');
    saveButton.hidden = !window.canEditTariff;
    status.textContent = window.canEditTariff ? 'Configuración vigente cargada.' : 'Modo lectura: solo un administrador puede modificar la tarifa.';
  } catch (error) {
    status.textContent = 'No se pudo cargar la tarifa.';
    console.error(error);
  }
}

async function saveTariff(event) {
  event.preventDefault();
  const status = document.getElementById('tariff-status');
  const button = event.currentTarget.querySelector('button[type="submit"]');
  const payload = {
    premium_price_per_km: Number(document.getElementById('tariff-premium-km').value),
    premium_fixed_cost: Number(document.getElementById('tariff-premium-fixed').value),
    ahorro_discount_percentage: Number(document.getElementById('tariff-ahorro-discount').value),
  };
  if (!Number.isFinite(payload.premium_price_per_km) || payload.premium_price_per_km <= 0 || !Number.isFinite(payload.premium_fixed_cost) || payload.premium_fixed_cost < 0 || !Number.isFinite(payload.ahorro_discount_percentage) || payload.ahorro_discount_percentage < 0 || payload.ahorro_discount_percentage > 100) {
    status.textContent = 'Revisá los valores: km > 0, fijo >= 0 y Ahorro entre 0 y 100%.';
    return;
  }
  button.disabled = true;
  status.textContent = 'Guardando tarifa...';
  try {
    const saved = await apiCrm('tariff', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    const verified = await apiCrm('tariff');
    document.getElementById('tariff-premium-km').value = verified.premium_price_per_km ?? '';
    document.getElementById('tariff-premium-fixed').value = verified.premium_fixed_cost ?? '';
    document.getElementById('tariff-ahorro-discount').value = verified.ahorro_discount_percentage ?? '';
    document.getElementById('tariff-formula').textContent = verified.formula || saved.formula || '—';
    status.textContent = 'Tarifa guardada y verificada desde Livre Cloud.';
  } catch (error) {
    status.textContent = 'No se pudo guardar la tarifa.';
    console.error(error);
  } finally { button.disabled = false; }
}

function showAgencyCommissions() {
  hideTravelHistory();
  crmVisible = true;
  setChatWorkspaceVisible(false);
  crmMode = 'agency-commissions';
  document.getElementById('crm-title').textContent = 'Comisiones de agencia';
  document.getElementById('crm-subtitle').textContent = 'Liquidaciones consultadas desde Livre Cloud.';
  ['crm-cards', 'travel-management-view', 'driver-management-view', 'vehicle-management-view', 'owner-management-view', 'agency-commissions-view', 'tariff-view', 'operational-view', 'map-view', 'crm-toolbar', 'crm-table-wrap'].forEach(id => { const node = document.getElementById(id) || document.querySelector('.' + id); if (node) node.hidden = true; });
  document.getElementById('agency-commissions-view').hidden = false;
  document.getElementById('passenger-chat-view').hidden = true;
  document.getElementById('message-list').hidden = true;
  document.getElementById('composer').hidden = true;
  document.getElementById('travel-form-view').hidden = true;
  document.getElementById('crm-dashboard').hidden = false;
  document.getElementById('active-front-name').textContent = 'Comisiones de agencia';
  document.getElementById('active-front-description').textContent = 'Liquidaciones consultadas desde Livre Cloud.';
  document.getElementById('active-front-name').hidden = false;
  document.getElementById('active-front-description').hidden = false;
  const today = new Date().toISOString().slice(0, 10);
  const from = document.getElementById('agency-commissions-from');
  const to = document.getElementById('agency-commissions-to');
  if (!from.value) from.value = today;
  if (!to.value) to.value = today;
  loadAgencyCommissions();
}

function resetDashboardViews() {
  document.querySelectorAll('#crm-dashboard > *').forEach(node => { node.hidden = true; node.style.removeProperty('display'); });
  document.getElementById('crm-dashboard').hidden = false;
  document.getElementById('message-list').hidden = true;
  document.getElementById('composer').hidden = true;
  document.getElementById('travel-form-view').hidden = true;
}

function showCrm(resource) {
  hideTravelHistory();
  resetDashboardViews();
  crmVisible = true;
  document.body.classList.remove('chat-mode-active');
  setChatWorkspaceVisible(false);
  crmMode = resource === 'control' ? 'control' : 'resource';
  if (resource === 'control') resource = 'travels';
  crmOffset = 0;
  crmPageSize = 20;
  travelStateFilter = '';
  const titles = {
    travels: ['Viajes', 'Listado y estado de los viajes.'],
    drivers: ['Choferes', 'Listado de choferes registrados.'],
    vehicles: ['Vehículos', 'Listado de vehículos registrados.'],
    passengers: ['Clientes', 'Listado de clientes registrados.'],
  };
  const title = crmMode === 'control' ? ['Operaciones', 'Resumen actualizado de la operación.'] : (titles[resource] || ['Gestión de datos', 'Datos registrados.']);
  document.getElementById('crm-title').textContent = title[0];
  document.getElementById('crm-subtitle').textContent = title[1];
  document.getElementById('active-front-name').textContent = title[0];
  document.getElementById('active-front-description').textContent = title[1];
  document.getElementById('active-front-name').hidden = false;
  document.getElementById('active-front-description').hidden = false;
  if (resource === 'travels') {
    resetTravelDateFilterToToday();
    travelStateFilter = TRAVEL_STATE_FILTERS[0];
    document.getElementById('travel-management-table')?.replaceChildren();
    document.querySelectorAll('#travel-management-view .travel-status-tabs button').forEach((button, index) => {
      button.classList.toggle('active', index === 0);
      button.setAttribute('aria-selected', index === 0 ? 'true' : 'false');
    });
  }
  document.getElementById('crm-cards').hidden = true;
  document.getElementById('travel-management-view').hidden = crmMode !== 'resource' || resource !== 'travels';
  document.getElementById('driver-management-view').hidden = crmMode !== 'resource' || resource !== 'drivers';
  document.getElementById('vehicle-management-view').hidden = crmMode !== 'resource' || resource !== 'vehicles';
  document.getElementById('owner-management-view').hidden = true;
  document.getElementById('agency-commissions-view').hidden = true;
  document.getElementById('passenger-chat-view').hidden = true;
  document.getElementById('tariff-view').hidden = true;
  document.getElementById('operational-view').hidden = crmMode !== 'control';
  document.getElementById('map-view').hidden = true;
  document.getElementById('passenger-chat-view').hidden = true;
  document.querySelector('.crm-toolbar').hidden = crmMode === 'control' || (crmMode === 'resource' && (resource === 'travels' || resource === 'vehicles' || resource === 'drivers'));
  const genericTable = document.getElementById('crm-table-wrap');
  const usesDedicatedView = crmMode === 'resource' && ['travels', 'drivers', 'vehicles'].includes(resource);
  genericTable.hidden = crmMode === 'control' || usesDedicatedView;
  genericTable.style.display = usesDedicatedView || crmMode === 'control' ? 'none' : '';
  if (usesDedicatedView) genericTable.replaceChildren();
  if (resource) document.getElementById('crm-resource').value = resource;
  document.getElementById('client-new-button').hidden = resource !== 'passengers';
  document.getElementById('message-list').hidden = true;
  document.getElementById('composer').hidden = true;
  document.getElementById('chat-workspace').hidden = true;
  document.getElementById('travel-form-view').hidden = true;
  document.getElementById('crm-dashboard').hidden = false;
  loadCrmData();
}

// Datos a revisar: fichas incompletas o repetidas, con el botón para corregir cada una.
let reviewKind = 'drivers';
let reviewPage = 1;
const REVIEW_LISTS = {
  drivers: ['Choferes sin vehículo', 'Tocá Editar y elegí el vehículo que maneja.'],
  repeated: ['Clientes repetidos', 'Tienen el mismo teléfono. Quitá la ficha que sobra: los viajes hechos se conservan.'],
  missing: ['Clientes sin teléfono', 'Sin un teléfono completo no se los puede reconocer cuando escriben o llaman.'],
};

async function loadReview() {
  const status = document.getElementById('crm-status');
  try {
    const data = await apiCrm(`review?kind=${reviewKind}&page=${reviewPage}`);
    if (crmMode !== 'review') return;
    if (!data.items.length && reviewPage > 1) { reviewPage -= 1; await loadReview(); return; }
    const root = document.getElementById('review-view');
    const tabs = Object.entries(REVIEW_LISTS).map(([kind, [label]]) => `<button type="button" role="tab" data-review-kind="${kind}" aria-selected="${kind === reviewKind}" class="${kind === reviewKind ? 'active' : ''}">${label} <small>${data.counts[kind]}</small></button>`).join('');
    const people = data.items.map(item => {
      const name = reviewKind === 'drivers' ? item.name : [item.first_name, item.last_name].filter(part => part && part !== '-').join(' ');
      const remove = reviewKind === 'repeated' ? `<button type="button" class="vehicle-action vehicle-action-danger" data-review-remove="${crmEscape(item.id)}" aria-label="Quitar ficha repetida" title="Quitar ficha repetida">🗑️</button>` : '';
      return `<tr><td data-label="Nombre">${crmEscape(name || '—')}</td>${reviewKind === 'drivers' ? '' : `<td data-label="Teléfono">${crmEscape(item.phone || '—')}</td>`}<td data-label="Email">${crmEscape(item.email || '—')}</td><td data-label="Acciones"><button type="button" class="vehicle-action" data-review-edit="${crmEscape(item.id)}" aria-label="Editar" title="Editar">✏️</button>${remove}</td></tr>`;
    }).join('');
    const pages = Math.max(1, Math.ceil(data.total / data.size));
    root.innerHTML = `<div class="operational-status-filters" role="tablist">${tabs}</div><p class="review-help">${REVIEW_LISTS[reviewKind][1]}</p>
      <div class="vehicle-management-table"><div class="vehicle-table-scroll"><table><thead><tr><th>Nombre</th>${reviewKind === 'drivers' ? '' : '<th>Teléfono</th>'}<th>Email</th><th>Acciones</th></tr></thead><tbody>${people || '<tr><td colspan="4">No hay nada para revisar.</td></tr>'}</tbody></table></div>
      <div class="vehicle-table-footer"><span>Total: ${data.total}</span><span><button type="button" data-review-page="${data.page - 1}" ${data.page <= 1 ? 'disabled' : ''}>‹</button> ${data.page} de ${pages} <button type="button" data-review-page="${data.page + 1}" ${data.page >= pages ? 'disabled' : ''}>›</button></span></div></div>`;
    root.querySelectorAll('[data-review-kind]').forEach(button => button.addEventListener('click', () => { reviewKind = button.dataset.reviewKind; reviewPage = 1; loadReview(); }));
    root.querySelectorAll('[data-review-page]').forEach(button => button.addEventListener('click', () => { reviewPage = Number(button.dataset.reviewPage); loadReview(); }));
    root.querySelectorAll('[data-review-edit]').forEach(button => button.addEventListener('click', () => (reviewKind === 'drivers' ? openDriverModal : editClient)(button.dataset.reviewEdit)));
    root.querySelectorAll('[data-review-remove]').forEach(button => button.addEventListener('click', async () => {
      if (!window.confirm('¿Quitar esta ficha repetida? Queda la otra con el mismo teléfono.')) return;
      button.disabled = true;
      try { await crmSave(`clients/${encodeURIComponent(button.dataset.reviewRemove)}`, 'DELETE', null, 'No se pudo quitar la ficha.'); await loadReview(); }
      catch (error) { button.disabled = false; window.alert(error.message); }
    }));
    status.textContent = '';
  } catch (error) { if (crmMode === 'review') status.textContent = 'No se pudieron cargar los datos a revisar.'; }
}

function showReview() {
  hideTravelHistory();
  resetDashboardViews();
  crmVisible = true;
  crmMode = 'review';
  document.body.classList.remove('chat-mode-active');
  setChatWorkspaceVisible(false);
  document.getElementById('active-front-name').textContent = 'Datos a revisar';
  document.getElementById('active-front-description').textContent = 'Fichas incompletas o repetidas.';
  document.getElementById('crm-status').hidden = false;
  document.getElementById('review-view').hidden = false;
  loadReview();
}

function showVehicleOwnerManagement() {
  hideTravelHistory();
  crmVisible = true;
  setChatWorkspaceVisible(false);
  crmMode = 'owners';
  document.getElementById('crm-title').textContent = 'Propietarios';
  document.getElementById('crm-subtitle').textContent = 'Propietarios registrados y disponibles para asignar.';
  document.getElementById('active-front-name').textContent = 'Propietarios';
  document.getElementById('active-front-description').textContent = 'Propietarios registrados y disponibles para asignar.';
  document.getElementById('crm-cards').hidden = true;
  document.getElementById('travel-management-view').hidden = true;
  document.getElementById('driver-management-view').hidden = true;
  document.getElementById('vehicle-management-view').hidden = true;
  document.getElementById('owner-management-view').hidden = false;
  document.getElementById('agency-commissions-view').hidden = true;
  document.getElementById('passenger-chat-view').hidden = true;
  document.getElementById('tariff-view').hidden = true;
  document.getElementById('operational-view').hidden = true;
  document.querySelector('.crm-toolbar').hidden = true;
  document.getElementById('crm-table-wrap').hidden = true;
  document.getElementById('message-list').hidden = true;
  document.getElementById('composer').hidden = true;
  document.getElementById('travel-form-view').hidden = true;
  document.getElementById('crm-dashboard').hidden = false;
  loadVehicleOwners().catch(error => { document.getElementById('crm-status').textContent = error.message; });
}

function hideCrm() {
  crmVisible = false;
  document.getElementById('crm-dashboard').hidden = true;
  document.getElementById('message-list').hidden = false;
  document.getElementById('composer').hidden = false;
}

function showChat() {
  hideTravelHistory();
  setChatWorkspaceVisible(true);
  const chatPanel = document.getElementById('chat-panel');
  if (chatPanel && !document.getElementById('mobile-chat-toggle')) {
    const toggle = document.createElement('button');
    toggle.id = 'mobile-chat-toggle';
    toggle.type = 'button';
    toggle.textContent = 'Conversaciones';
    toggle.onclick = () => document.body.classList.toggle('mobile-inbox-open');
    chatPanel.prepend(toggle);
  }
  const chatHistory = document.getElementById('chat-history');
  const chatHeader = chatHistory?.querySelector('.chat-history-header');
  if (chatHeader && !chatHeader.dataset.bound) { chatHeader.dataset.bound = '1'; chatHeader.addEventListener('click', event => { if (event.target.closest('button')) return; chatHistory.classList.toggle('chat-list-open'); }); }
  const historyToggle = document.getElementById('chat-history-toggle');
  if (historyToggle && !historyToggle.dataset.bound) { historyToggle.dataset.bound = '1'; historyToggle.addEventListener('click', event => { event.stopPropagation(); const open = chatHistory.classList.toggle('chat-list-open'); historyToggle.setAttribute('aria-expanded', String(open)); }); }
  document.getElementById('travel-form-view').hidden = true;
  document.getElementById('crm-dashboard').hidden = true;
  document.getElementById('message-list').hidden = false;
  document.getElementById('composer').hidden = false;
  ensureLiviEmptyState();
  crmVisible = false;
}

let travelMap = null;
let travelMapMarkers = [];
let travelRoute = null;
// Dirección corta para mostrar: "Calle número, Localidad, Provincia". No cambia el dato guardado.
function shortAddressText(address) {
  const raw = String(address || '').replace(/,\s*Argentina$/i, '').trim();
  if (!raw) return '';
  const clean = p => p.trim().replace(/^[A-Z]?\d{4}[A-Z]{0,3}\s+/i, '');
  const parts = raw.split(',').map(clean).filter(Boolean)
    .filter(p => !/^Provincia de /i.test(p) && !/^Buenos Aires$/i.test(p) && !/^[A-Z]?\d{4}[A-Z]{0,3}$/i.test(p));
  if (!parts.length) return raw;
  const isNumber = x => /^\d+[a-zA-Z]?$/.test(x);
  const isNoise = x => /^(Centro .*|Cuartel .*|Barrio .*|Partido de .*|Municipio .*)$/i.test(x);
  let street = parts[0];
  if (isNumber(parts[0]) && parts[1]) street = `${parts[1]} ${parts[0]}`;
  else if (parts[1] && isNumber(parts[1])) street = `${parts[0]} ${parts[1]}`;
  const streetName = street.split(' ').slice(0, -1).join(' ');
  const rest = parts.filter(x => x !== street && x !== streetName && !isNumber(x));
  const partido = parts.find(x => /^Partido de /i.test(x));
  const city = rest.find(x => !isNoise(x)) || (partido ? partido.replace(/^Partido de\s+/i, '') : '');
  return city ? `${street}, ${city}` : street;
}
let geocodeTimers = {};
let geocodeRequests = {};
let geocodePoints = {};
let travelSuggestions = {};
let travelLocations = null;
let travelSuggestionTimers = {};
let travelSuggestionRequests = {};
let travelMapResizeObserver = null;
let travelTileLayer = null;
let travelTileFallbackUsed = false;
let travelRouteRequest = 0;

function scheduleTravelMapInit() {
  let attempts = 0;
  const retry = () => {
    initTravelMap();
    if (travelMap || attempts++ >= 20) return;
    setTimeout(retry, 100);
  };
  requestAnimationFrame(() => requestAnimationFrame(retry));
}

function initTravelMap() {
  const container = document.getElementById('travel-map');
  if (!container || !window.L) return;
  if (!travelMap) {
    travelMap = L.map(container).setView([-38.7183, -62.2663], 12);
    travelTileLayer = dashboardTileLayer({
      maxZoom: 19,
      maxNativeZoom: 19,
      detectRetina: true,
      attribution: '© Esri, HERE, Garmin, © OpenStreetMap contributors',
    }).addTo(travelMap);
  }
  requestAnimationFrame(() => requestAnimationFrame(() => travelMap?.invalidateSize()));
  if (!travelMapResizeObserver && window.ResizeObserver) {
    travelMapResizeObserver = new ResizeObserver(() => travelMap?.invalidateSize());
    travelMapResizeObserver.observe(container);
  }
}

function clearTravelMapGraphics() {
  travelMapMarkers.forEach(marker => marker.remove());
  travelMapMarkers = [];
  travelRoute?.remove();
  travelRoute = null;
}

async function renderTravelAddressPoints(points) {
  if (!travelMap || !window.L) return;
  clearTravelMapGraphics();
  const validPoints = points.filter(Boolean);
  validPoints.forEach((point, index) => {
    const label = index === 0 ? 'Origen' : 'Destino';
    travelMapMarkers.push(L.marker(point).addTo(travelMap).bindPopup(label));
  });
  if (validPoints.length === 2) {
    const requestId = ++travelRouteRequest;
    const coordinates = validPoints.map(([latitude, longitude]) => `${longitude},${latitude}`).join(';');
    try {
      const response = await fetch(`https://router.project-osrm.org/route/v1/driving/${coordinates}?overview=full&geometries=geojson`, { headers: { Accept: 'application/json' } });
      if (!response.ok) return;
      const data = await response.json();
      const geometry = data.routes?.[0]?.geometry?.coordinates;
      if (requestId !== travelRouteRequest || !Array.isArray(geometry) || geometry.length < 2) return;
      travelRoute = L.polyline(geometry.map(([longitude, latitude]) => [latitude, longitude]), {
        color: '#e9003f', weight: 8, opacity: 0.95, lineCap: 'round', lineJoin: 'round', className: 'travel-route-line',
      }).addTo(travelMap);
    } catch (_) {
      // Keep the verified address markers visible if routing is unavailable.
    }
  }
  if (validPoints.length) travelMap.fitBounds(validPoints, { padding: [24, 24], maxZoom: 16 });
}

async function geocodeTravelAddress(field, value) {
  const address = normalizeTravelAddress(value);
  if (!address) return null;
  const requestId = (geocodeRequests[field] || 0) + 1;
  geocodeRequests[field] = requestId;
  try {
    const response = await fetch(HASH_CLOUD_URL + '/mobility/geocode?address=' + encodeURIComponent(address), {
      headers: { Authorization: 'Bearer ' + getToken(), Accept: 'application/json' },
      cache: 'no-store',
    });
    if (!response.ok) return null;
    const result = await response.json();
    if (requestId !== geocodeRequests[field] || !result?.latitude || !result?.longitude) return null;
    return [Number(result.latitude), Number(result.longitude)];
  } catch (_) {
    return null;
  }
}

async function loadTravelSuggestions(field, value) {
  const text = normalizeTravelAddress(value);
  const requestId = (travelSuggestionRequests[field] || 0) + 1;
  travelSuggestionRequests[field] = requestId;
  clearTimeout(travelSuggestionTimers[field]);
  const list = document.getElementById(`travel-${field}-suggestions`);
  if (!list) return;
  if (text.length < 3) {
    travelSuggestions[field] = [];
    list.hidden = true;
    return;
  }
  travelSuggestionTimers[field] = setTimeout(async () => {
    try {
      const response = await fetch(HASH_CLOUD_URL + '/mobility/geocode/suggestions?address=' + encodeURIComponent(text), {
        headers: { Authorization: 'Bearer ' + getToken(), Accept: 'application/json' },
        cache: 'no-store',
      });
      if (requestId !== travelSuggestionRequests[field] || !response.ok) return;
      const data = await response.json();
      if (requestId !== travelSuggestionRequests[field]) return;
      travelSuggestions[field] = Array.isArray(data.suggestions) ? data.suggestions : [];
      list.replaceChildren(...travelSuggestions[field].map((item, index) => {
        const option = document.createElement('button');
        option.type = 'button';
        option.className = 'travel-suggestion-option';
        option.setAttribute('role', 'option');
        const label = item.label || shortAddressText(item.formatted_address) || '';
        const [street, ...rest] = label.split(',');
        option.innerHTML = '<span class="travel-suggestion-pin" aria-hidden="true"></span><span class="travel-suggestion-text"><strong></strong><small></small></span>';
        option.querySelector('strong').textContent = street.trim();
        option.querySelector('small').textContent = rest.join(',').trim() || 'Bahía Blanca';
        option.title = item.formatted_address || '';
        option.dataset.index = String(index);
        option.addEventListener('mousedown', event => event.preventDefault());
        option.addEventListener('click', () => {
          const input = document.getElementById(`travel-${field}`);
          input.value = item.label || shortAddressText(item.formatted_address) || item.formatted_address || '';
          input.dataset.fullAddress = item.formatted_address || '';
          geocodeRequests[field] = (geocodeRequests[field] || 0) + 1;
          geocodePoints[field] = [Number(item.latitude), Number(item.longitude)];
          list.hidden = true;
          renderTravelAddressPoints([geocodePoints.origin, geocodePoints.destination]);
        });
        return option;
      }));
      list.hidden = !travelSuggestions[field].length;
      // Alineada con el campo de texto (no con el punto de color).
      const fieldInput = document.getElementById(`travel-${field}`);
      if (fieldInput) { list.style.left = fieldInput.offsetLeft + 'px'; list.style.right = '0'; }
    } catch (_) {
      if (requestId === travelSuggestionRequests[field]) {
        travelSuggestions[field] = [];
        list.replaceChildren();
        list.hidden = true;
      }
    }
  }, 300);
}

function normalizeTravelAddress(value) {
  return String(value || '').trim().replace(/\s+/g, ' ');
}

function findTravelSuggestion(field, value) {
  const normalized = normalizeTravelAddress(value).toLocaleLowerCase('es-AR');
  return (travelSuggestions[field] || []).find(item =>
    [item.formatted_address, shortAddressText(item.formatted_address)]
      .some(text => normalizeTravelAddress(text).toLocaleLowerCase('es-AR') === normalized)
  );
}
// Valor que se envía: la dirección completa elegida de la lista, aunque se muestre la corta.
function travelFullValue(input) {
  return input?.dataset.fullAddress || input?.value || '';
}

function applyTravelSuggestion(field) {
  const input = document.getElementById(`travel-${field}`);
  const item = findTravelSuggestion(field, input?.value || '');
  if (!item || !Number.isFinite(Number(item.latitude)) || !Number.isFinite(Number(item.longitude))) return false;
  geocodeRequests[field] = (geocodeRequests[field] || 0) + 1;
  geocodePoints[field] = [Number(item.latitude), Number(item.longitude)];
  renderTravelAddressPoints([geocodePoints.origin, geocodePoints.destination]);
  return true;
}

function refreshTravelMap(field = null) {
  travelQuote = null;
  travelQuoteOptions = [];
  const quoteBox = document.getElementById("travel-quote");
  if (quoteBox) { quoteBox.hidden = true; quoteBox.textContent = ""; }
  const status = document.getElementById("travel-form-status");
  if (status) status.textContent = "";
  initTravelMap();
  if (!travelMap || !field) return;
  travelLocations = null;
  travelRouteRequest += 1;
  clearTimeout(geocodeTimers[field]);
  const value = normalizeTravelAddress(document.getElementById(`travel-${field}`)?.value || '');
  geocodeRequests[field] = (geocodeRequests[field] || 0) + 1;
  const requestId = geocodeRequests[field];
  clearTravelMapGraphics();
  if (!value) {
    delete geocodePoints[field];
    renderTravelAddressPoints([geocodePoints.origin, geocodePoints.destination]);
    return;
  }
  geocodeTimers[field] = setTimeout(async () => {
    const currentValue = normalizeTravelAddress(document.getElementById(`travel-${field}`)?.value || '');
    if (value !== currentValue || requestId !== geocodeRequests[field]) return;
    const point = await geocodeTravelAddress(field, value);
    if (requestId !== geocodeRequests[field]) return;
    if (point) geocodePoints[field] = point;
    else if (!applyTravelSuggestion(field)) delete geocodePoints[field];
    renderTravelAddressPoints([geocodePoints.origin, geocodePoints.destination]);
  }, 450);
}

function toggleTravelSchedule() {
  const enabled = document.getElementById('travel-programmed').checked;
  document.getElementById('travel-schedule-fields').hidden = !enabled;
  document.getElementById('travel-date').required = enabled;
  document.getElementById('travel-time').required = enabled;
}

async function loadTravelPassengers() {
  const select = document.getElementById('travel-passenger');
  const input = document.getElementById('travel-passenger-search');
  const datalist = document.getElementById('travel-passenger-options');
  if (!select || select.dataset.loaded === 'true') return;
  try {
    const data = await apiCrm('passengers?page=1&size=100&q=', {});
    const items = Array.isArray(data.items) ? data.items : [];
    const normalized = items.map(item => {
      const payload = item.raw_payload && typeof item.raw_payload === 'object' ? item.raw_payload : item;
      const first = payload.firstName || payload.first_name || '';
      const last = payload.lastName || payload.last_name || '';
      const rawName = [first, last].filter(value => value && value !== '-').join(' ').trim() || payload.name || `Cliente #${item.id}`;
      const name = rawName.replace(/\s+/g, ' ').trim();
      const identity = payload.whatsappUser || payload.whatsapp_user || payload.phone || payload.phoneNumber || payload.cellphone || item.id;
      const phone = payload.phone || payload.phoneNumber || payload.cellphone || identity || '';
      return { name, identity: String(identity), phone: String(phone) };
    });
    select.innerHTML = '<option value="">Seleccioná un cliente de la base de datos</option>' + normalized.map(item => `<option value="${crmEscape(item.identity)}" data-name="${crmEscape(item.name)}" data-phone="${crmEscape(item.phone)}">${crmEscape(item.name)}</option>`).join('');
    select.style.display = 'none';
    if (datalist) datalist.innerHTML = '';
    if (input) input.setAttribute('autocomplete', 'off');
    select.dataset.loaded = 'true';
    if (input) {
      input.disabled = false;
      input.placeholder = 'Escribí para buscar un cliente';
      const results = document.getElementById('travel-passenger-results');
      if (!results) {
        const node = document.createElement('div');
        node.id = 'travel-passenger-results';
        node.className = 'travel-passenger-results';
        input.insertAdjacentElement('afterend', node);
      }
      input.addEventListener('input', () => {
        const q = input.value.trim().toLocaleLowerCase();
        const matches = q ? normalized.filter(item => item.name.toLocaleLowerCase().includes(q)).slice(0, 8) : [];
        const resultsNode = document.getElementById('travel-passenger-results');
        resultsNode.innerHTML = matches.map(item => `<button type="button" class="travel-passenger-result" data-identity="${crmEscape(item.identity)}"><span>${crmEscape(item.name)}</span><small>${crmEscape(item.phone)}</small></button>`).join('');
        resultsNode.hidden = !matches.length;
        resultsNode.querySelectorAll('button').forEach(button => button.addEventListener('click', () => {
          const item = normalized.find(candidate => candidate.identity === button.dataset.identity);
          if (!item) return;
          input.value = item.name;
          select.value = item.identity;
          resultsNode.hidden = true;
          select.dispatchEvent(new Event('change', { bubbles: true }));
        }));
      });
    }
  } catch (error) {
    const status = document.getElementById('travel-form-status');
    if (status) status.textContent = error.message === 'CRM 401: Token requerido' ? 'Iniciá sesión para cargar los clientes del CRM.' : 'No se pudieron cargar los pasajeros del CRM.';
  }
}

function showTravelForm() {
  hideTravelHistory();
  document.getElementById('active-front-name').textContent = 'Crear un viaje';
  document.getElementById('active-front-description').textContent = 'Ingresá las direcciones de origen y destino.';
  document.getElementById('active-front-name').hidden = false;
  document.getElementById('active-front-description').hidden = false;
  const lockScreen = document.getElementById('lock-screen');
  const app = document.getElementById('app');
  const view = document.getElementById('travel-form-view');
  const form = document.getElementById('travel-create-form');
  setChatWorkspaceVisible(false);
  lockScreen.hidden = true;
  lockScreen.style.removeProperty('display');
  app.hidden = false;
  view.hidden = false;
  // Clear any stale inline state left by a previous panel/render transition.
  view.style.removeProperty('display');
  view.style.removeProperty('pointer-events');
  form.querySelectorAll('input, select, textarea').forEach(field => {
    field.disabled = false;
    field.readOnly = false;
    field.style.removeProperty('pointer-events');
  });
  document.getElementById('crm-dashboard').hidden = true;
  document.getElementById('message-list').hidden = true;
  document.getElementById('composer').hidden = true;
  crmVisible = false;
  scheduleTravelMapInit();
  void loadTravelPassengers();
  form.elements.origin.focus();
}

function openVehiclePhoto(url) {
  const modal = document.getElementById('vehicle-photo-modal');
  const image = document.getElementById('vehicle-photo-large');
  image.src = url;
  modal.removeAttribute('hidden');
}

function closeVehiclePhoto() {
  const modal = document.getElementById('vehicle-photo-modal');
  const image = document.getElementById('vehicle-photo-large');
  modal.setAttribute('hidden', '');
  image.removeAttribute('src');
}

let travelQuote = null;
let travelQuoteOptions = [];
let travelPassenger = null;
let createdTravelTrackingToken = null;
const PANEL_WHATSAPP_USER = '5492915650870';

function decodeGooglePolyline(encoded) {
  const points = [];
  let index = 0;
  let latitude = 0;
  let longitude = 0;
  while (index < encoded.length) {
    let result = 0;
    let shift = 0;
    let byte;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index < encoded.length);
    latitude += (result & 1) ? ~(result >> 1) : (result >> 1);
    result = 0;
    shift = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index < encoded.length);
    longitude += (result & 1) ? ~(result >> 1) : (result >> 1);
    points.push([latitude / 1e5, longitude / 1e5]);
  }
  return points;
}

function travelMapPoint(value) {
  if (!value) return null;
  const latitude = Number(value.latitude ?? value.lat ?? value[0]);
  const longitude = Number(value.longitude ?? value.lng ?? value.lon ?? value[1]);
  return Number.isFinite(latitude) && Number.isFinite(longitude) ? [latitude, longitude] : null;
}

function renderTravelMapFromQuote(option) {
  travelRouteRequest += 1;
  let routeMap = option?.routeMap || option?.route_map || option?.geometry || option?.route || null;
  if (typeof routeMap === 'string') {
    try { routeMap = JSON.parse(routeMap); } catch (_) {}
  }
  const route = Array.isArray(routeMap) ? routeMap : routeMap?.coordinates || routeMap?.points || null;
  const encoded = typeof (option?.polyline || option?.encoded_polyline || routeMap) === 'string'
    ? (option?.polyline || option?.encoded_polyline || routeMap) : null;
  if (!window.L) return false;
  const points = encoded ? decodeGooglePolyline(encoded) : (Array.isArray(route) ? route.map(point => Array.isArray(point) ? [Number(point[1]), Number(point[0])] : travelMapPoint(point)).filter(point => point.every(Number.isFinite)) : []);
  initTravelMap();
  if (!travelMap) return false;
  travelMapMarkers.forEach(marker => marker.remove());
  travelMapMarkers = [];
  travelRoute?.remove();
  const origin = travelMapPoint(travelLocations?.origin);
  const destination = travelMapPoint(travelLocations?.destination);
  const routePoints = points.length > 1 ? points : (origin && destination ? [origin, destination] : points);
  if (routePoints.length) travelRoute = L.polyline(routePoints, { color: '#e9003f', weight: 8, opacity: 0.95, lineCap: 'round', lineJoin: 'round', className: 'travel-route-line' }).addTo(travelMap);
  const bounds = routePoints.slice();
  [[origin, 'Origen'], [destination, 'Destino']].forEach(([point, label]) => {
    if (!point) return;
    travelMapMarkers.push(L.marker(point).addTo(travelMap).bindPopup(label));
    bounds.push(point);
  });
  if (routePoints.length) {
    if (bounds.length) travelMap.fitBounds(bounds, { padding: [24, 24], maxZoom: 16 });
  } else if (origin && destination) {
    travelMap.fitBounds([origin, destination], { padding: [24, 24], maxZoom: 16 });
  } else if (bounds.length) {
    travelMap.fitBounds(bounds, { padding: [24, 24], maxZoom: 16 });
  }
  return Boolean(routePoints.length || bounds.length);
}

function quoteOptionId(option) {
  return String(option?.transportTypeId ?? option?.service_type_id ?? '');
}

function quoteOptionFare(option) {
  return Number(option?.pricePointToPoint ?? option?.fare ?? 0);
}

function quoteOptionDistance(option) {
  return option?.distance ?? option?.distance_km ?? option?.routeDistance ?? null;
}

function renderTravelQuotes(options) {
  const quoteBox = document.getElementById('travel-quote');
  const available = (options || []).filter(option => {
    const id = quoteOptionId(option);
    const state = String(option.serviceStatus ?? option.status ?? 'AVAILABLE').toUpperCase();
    return ['1', '2'].includes(id) && state !== 'UNAVAILABLE' && state !== 'INACTIVE';
  });
  const displayOptions = available.map((option, index) => {
    const id = quoteOptionId(option);
    const premium = id === '1';
    return {
      option,
      id,
      label: premium ? 'Livre Express' : 'Livre Ahorro',
      icon: premium ? '🚘' : '🚗',
      speed: premium ? 'Más rápido' : 'Más lento',
      selected: index === 0 ? ' checked' : '',
    };
  });
  travelQuoteOptions = displayOptions.map(item => item.option);
  quoteBox.innerHTML = displayOptions.map(item => `<label class="travel-quote-option"><input type="radio" name="travel-service" value="${crmEscape(quoteOptionId(item.option))}"${item.selected}><span><strong>${item.icon} ${item.label}</strong><small>${item.id === '2' ? 'Cobro gestionado desde CRM' : 'Pago en efectivo'}</small><small>${crmEscape(item.option.duration || 'Tiempo no informado')} · ${crmEscape(quoteOptionDistance(item.option) != null ? `${quoteOptionDistance(item.option)} km` : 'Distancia no informada')}</small><small>Créditos dentro de la app</small></span><b>$ ${quoteOptionFare(item.option).toLocaleString('es-AR')}</b></label>`).join('');
  quoteBox.hidden = !available.length;
  return available;
}

async function createTravelFromForm(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const status = document.getElementById('travel-form-status');
  const quoteBox = document.getElementById('travel-quote');
  const cancelButton = document.getElementById('travel-cancel-button');
  const submit = form.querySelector('button[type="submit"]');
  const origin = normalizeTravelAddress(travelFullValue(form.elements.origin));
  const destination = normalizeTravelAddress(travelFullValue(form.elements.destination));
  const originSuggestion = findTravelSuggestion('origin', origin);
  const destinationSuggestion = findTravelSuggestion('destination', destination);
  // Toda dirección necesita localidad (Bahía Blanca, Cerri, Ingeniero White o Grünbein): si no, no se cotiza.
  const LOCALITY_RE = /bah[ií]a blanca|cerri|ingeniero white|gr[uü]nbein/i;
  if (!LOCALITY_RE.test(origin) || !LOCALITY_RE.test(destination)) {
    if (status) status.textContent = 'Elegí cada dirección de la lista para que incluya la localidad.';
    return;
  }
  if (originSuggestion) applyTravelSuggestion('origin');
  if (destinationSuggestion) applyTravelSuggestion('destination');
  const programmed = form.elements.programmed.checked;
  const date = form.elements.date.value;
  const time = form.elements.time.value;
  if (!origin || !destination) return;
  const passengerSelect = document.getElementById('travel-passenger');
  const passengerOption = passengerSelect?.selectedOptions?.[0];
  const passengerIdentity = passengerSelect?.value?.trim() || 'web-test';
  travelPassenger = {
    whatsapp_user: passengerIdentity,
    name: passengerOption?.dataset.name || document.getElementById('travel-passenger-search')?.value?.trim() || 'Pasajero web',
    phone: passengerOption?.dataset.phone || '',
  };
  const scheduledAt = programmed ? `${date}T${time}:00-03:00` : null;
  const missingFields = [
    ['origin', origin],
    ['destination', destination],
  ].filter(([field]) => !geocodePoints[field]);
  if (missingFields.length) {
    status.textContent = 'Validando direcciones...';
    await Promise.all(missingFields.map(async ([field, value]) => {
      const point = await geocodeTravelAddress(field, value);
      if (point) geocodePoints[field] = point;
      else applyTravelSuggestion(field);
    }));
  }
  if (!geocodePoints.origin || !geocodePoints.destination) {
    status.textContent = 'No se pudo validar una dirección exacta. Revisá el número de puerta.';
    return;
  }
  if (programmed && (!date || !time)) {
    status.textContent = 'Elegí fecha y hora para programar el viaje.';
    return;
  }

  const payload = {
    origin: origin,
    destination: destination,
    origen: origin,
    destino: destination,
    origin_latitude: geocodePoints.origin?.[0] ?? null,
    origin_longitude: geocodePoints.origin?.[1] ?? null,
    destination_latitude: geocodePoints.destination?.[0] ?? null,
    destination_longitude: geocodePoints.destination?.[1] ?? null,
    passenger: travelPassenger.name,
    whatsapp_user: travelPassenger.whatsapp_user,
    whatsapp_phone: travelPassenger.phone,
    fare: quoteOptionFare(travelQuoteOptions.find(option => String(quoteOptionId(option)) === String(document.querySelector('input[name="travel-service"]:checked')?.value))) || null,
    service_type_id: Number(document.querySelector('input[name="travel-service"]:checked')?.value) || null,
    activity_type: document.getElementById('travel-test-mode')?.checked ? 'test' : 'real',
    quote_id: travelQuote?.quote_id || null,
    conversation_id: travelQuote?.conversation_id || null,
    scheduled_at: scheduledAt,
  };
  const confirming = Boolean(travelQuote
    && travelQuote.origin === origin
    && travelQuote.destination === destination
    && travelQuote.programmed === programmed
    && travelQuote.date === date
    && travelQuote.time === time
    && travelQuote.passenger_identity === travelPassenger.whatsapp_user);
  status.textContent = confirming ? 'Registrando viaje...' : 'Cotizando viaje...';
  submit.disabled = true;
  try {
    const endpoint = confirming ? '/mobility/requests' : '/mobility/quote';
    const response = await fetch(HASH_CLOUD_URL + endpoint, {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + getToken(), 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.detail || 'No se pudo procesar el viaje.');
    const result = data.result || data.message || '';

    if (!confirming) {
      const options = Array.isArray(data.options) ? data.options : [];
      if (!options.length && (!result || /no pude cotizar|error:/i.test(result))) {
        throw new Error(result || 'No se pudo obtener la cotización.');
      }
      travelQuote = {
        quote_id: data.quote_id,
        conversation_id: data.conversation_id || data.system__conversation_id || null,
        origin,
        destination,
        programmed,
        date,
        time,
        passenger_identity: travelPassenger.whatsapp_user,
      };
      travelLocations = data.locations || null;
      travelRouteRequest += 1;
      geocodeRequests.origin = (geocodeRequests.origin || 0) + 1;
      geocodeRequests.destination = (geocodeRequests.destination || 0) + 1;
      if (travelLocations?.origin && travelLocations?.destination) {
        geocodeRequests.origin = (geocodeRequests.origin || 0) + 1;
        geocodeRequests.destination = (geocodeRequests.destination || 0) + 1;
        geocodePoints = {
          origin: travelMapPoint(travelLocations.origin),
          destination: travelMapPoint(travelLocations.destination),
        };
      }
      renderTravelQuotes(options);
      renderTravelMapFromQuote(travelQuoteOptions[0]);
      status.textContent = options.length ? 'Elegí Livre Express o Livre Ahorro y confirmá el viaje.' : result;
      submit.textContent = 'Confirmar y crear viaje';
      return;
    }

    createdTravelTrackingToken = data.tracking_token || null;
    status.textContent = result || 'Viaje creado correctamente.';
    const tripCreated = /(Viaje (pedido|registrado|ya registrado|creado correctamente)|Pedido recibido)/i.test(result);
    cancelButton.hidden = !tripCreated;
    form.reset();
    quoteBox.hidden = true;
    quoteBox.textContent = '';
    submit.textContent = 'Cotizar viaje';
    travelQuote = null;
    travelPassenger = null;
    geocodePoints = { origin: null, destination: null };
    travelLocations = null;
    document.getElementById('travel-passenger').value = '';
  } catch (error) {
    status.textContent = error.message || 'No se pudo procesar el viaje.';
  } finally {
    submit.disabled = false;
  }
}
async function cancelCreatedTravel() {
  const status = document.getElementById('travel-form-status');
  const cancelButton = document.getElementById('travel-cancel-button');
  cancelButton.disabled = true;
  status.textContent = 'Cancelando viaje...';
  try {
    if (!createdTravelTrackingToken) throw new Error('No hay un viaje creado para cancelar.');
    const response = await fetch(HASH_CLOUD_URL + '/mobility/tracking/' + encodeURIComponent(createdTravelTrackingToken) + '/cancel', {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + getToken(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'Cancelación solicitada desde la Central Livre' }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.detail || 'No se pudo cancelar el viaje.');
    const result = data.result || '';
    status.textContent = result || 'Viaje cancelado.';
    if (/cancelado correctamente/i.test(result)) cancelButton.hidden = true;
  } catch (error) {
    status.textContent = error.message || 'No se pudo cancelar el viaje.';
  } finally {
    cancelButton.disabled = false;
  }
}


// ── Sesión ─────────────────────────────────────────────────────────────────

const TOKEN_KEY = 'hash_token';
const TOKEN_EXPIRY_KEY = 'hash_token_expiry';
const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 días

function getToken() {
  const token = localStorage.getItem(TOKEN_KEY);
  const expiry = parseInt(localStorage.getItem(TOKEN_EXPIRY_KEY) || '0', 10);
  if (!token || Date.now() > expiry) {
    clearToken();
    return null;
  }
  return token;
}

function setToken(t) {
  localStorage.setItem(TOKEN_KEY, t);
  localStorage.setItem(TOKEN_EXPIRY_KEY, String(Date.now() + TOKEN_TTL_MS));
}

function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(TOKEN_EXPIRY_KEY);
}

// Verificación periódica: si el token expiró, forzar logout
setInterval(() => {
  if (!getToken()) {
    clearToken();
    renderLoginScreen();
  }
}, 5 * 60 * 1000);

async function fetchIdentity() {
  const token = getToken();
  if (!token) return null;
  try {
    const res = await fetch(HASH_CLOUD_URL + '/auth/me', {
      headers: { 'Authorization': 'Bearer ' + token },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch { return null; }
}

async function apiLogin(username, password) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(HASH_CLOUD_URL + '/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
      signal: controller.signal
    });
    clearTimeout(id);
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || 'Credenciales inválidas');
    return data.token;
  } catch (err) {
    clearTimeout(id);
    if (err.name === 'AbortError') throw new Error('El servidor tardó demasiado en responder. Intentá de nuevo.');
    throw err;
  }
}


function logout() {
  clearToken();
  renderLoginScreen();
}

// ── Red: Chats ────────────────────────────────────────────────────────────

async function apiListChats() {
  const token = getToken();
  const res = await fetch(HASH_CLOUD_URL + '/chat/list', {
    headers: { 'Authorization': 'Bearer ' + token },
  });
  if (!res.ok) throw new Error('Error ' + res.status);
  return await res.json(); // [{chat_id, title, updated_at}, ...]
}

async function apiNewChat() {
  const token = getToken();
  const res = await fetch(HASH_CLOUD_URL + '/chat/new', {
    method: 'POST',
    headers: { 'Authorization': 'Bearer ' + token },
  });
  if (!res.ok) throw new Error('Error ' + res.status);
  return await res.json(); // {chat_id, title}
}

async function apiGetMessages(chatId) {
  const token = getToken();
  const res = await fetch(HASH_CLOUD_URL + '/chat/' + chatId + '/messages', {
    headers: { 'Authorization': 'Bearer ' + token },
  });
  if (!res.ok) throw new Error('Error ' + res.status);
  return await res.json(); // {chat_id, title, messages: [{role, content}]}
}

async function apiRenameChat(chatId, title) {
  const token = getToken();
  const res = await fetch(HASH_CLOUD_URL + '/chat/' + chatId + '/title', {
    method: 'PATCH',
    headers: { 'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ title }),
  });
  if (!res.ok) throw new Error('Error ' + res.status);
}

async function apiDeleteChat(chatId) {
  const token = getToken();
  const res = await fetch(HASH_CLOUD_URL + '/chat/' + chatId, {
    method: 'DELETE',
    headers: { 'Authorization': 'Bearer ' + token },
  });
  if (!res.ok) throw new Error('Error ' + res.status);
}

async function apiDeleteAllChats() {
  const token = getToken();
  const res = await fetch(HASH_CLOUD_URL + '/chat/all', { method: 'DELETE', headers: { 'Authorization': 'Bearer ' + token } });
  if (!res.ok) throw new Error('Error ' + res.status);
  return await res.json();
}

async function askHash(messages, onChunk) {
  const token = getToken();
  const last = messages[messages.length - 1];
  const query = String(last?.content || '');
  const isYesterday = /\bayer\b/i.test(query) && !/\b(conductor|conductores|chofer|choferes|veh[ií]culo|vehiculos|pasajero|cliente|viaje|viajes|tarifa|precio|whatsapp)\b/i.test(query);
  if (isYesterday || /ultim|cliente|chofer|conductor|veh[ií]culo|modelo|fabio|perez|hoy|datos de la empresa|podes crear|pod[eé]s crear|cu[aá]nto|cuanto|cotiza|cotizar|tarifa|precio|qu[ié]en|quien|historial|viajes? hizo|hizo viajes?/i.test(query)) {
    const verified = await fetch(HASH_CLOUD_URL + '/chat/verified?query=' + encodeURIComponent(query), { headers: { 'Authorization': 'Bearer ' + token } });
    if (verified.ok) {
      const result = await verified.json();
      if (result.reply) { onChunk(result.reply); return result.reply; }
    }
  }
  const res = await fetch(HASH_CLOUD_URL + '/chat/stream', {
    method: 'POST',
    headers: {
      'Authorization': 'Bearer ' + token,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ messages, provider: activeProvider, chat_id: activeChatId || null, mode: activeMode }),
  });
  if (res.status === 403) { showUpgradeModal(); return ''; }
  if (!res.ok) throw new Error('Error ' + res.status);

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let fullReply = '';
  let buffer = '';

  const processLine = (rawLine) => {
    const line = rawLine.replace(/\r$/, '');
    if (!line.startsWith('data: ')) return false;
    const chunk = line.slice(6);
    if (chunk === '[DONE]') return true;
    if (chunk.startsWith('[CHAT_ID] ')) {
      activeChatId = chunk.slice(10).trim();
      localStorage.setItem('hash_active_chat', activeChatId);
      return false;
    }
    if (chunk.startsWith('[ERROR]')) throw new Error(chunk.slice(8));
    fullReply += chunk.replace(/\\n/g, '\n');
    onChunk(fullReply);
    return false;
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      if (buffer) processLine(buffer);
      break;
    }
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop();
    for (const line of lines) {
      if (processLine(line)) return fullReply;
    }
  }
  return fullReply;
}

// ── Estado ─────────────────────────────────────────────────────────────────

let FRONTS = [];         // [{chat_id, title, updated_at}]
function getSavedChatId() {
  const raw = localStorage.getItem('hash_active_chat');
  if (!raw || !/^[a-zA-Z0-9_-]{4,128}$/.test(raw)) {
    localStorage.removeItem('hash_active_chat');
    return null;
  }
  return raw;
}

let activeChatId = getSavedChatId();
let activeFrontId = activeChatId; // alias para compatibilidad con render
let messages = [];       // [{id, role, content/message, created_at}]
const chatCache = {};    // {chat_id: [messages]} — caché en memoria
let activeProvider = localStorage.getItem('hash_provider') || 'gemini';
let activeMode = localStorage.getItem('hash_mode') || 'conspiranoico';
let activeVoiceId = localStorage.getItem('hash_voice_id') || '2KrcT8wE5IyKnWz2nknz';

const PROVIDERS = [
  { id: 'gemini', label: 'Gemini' },
  { id: 'groq',   label: 'Groq'   },
];

const VOICES = [
  { id: '2KrcT8wE5IyKnWz2nknz', label: 'Livi' },
  { id: 'dfcda842af714d7ab87960f87a2b8deb', label: 'Javier Milei' },
  { id: '7294b76a7e4f4f3090f1c91cdcefe359', label: 'Cristina Kirchner' },
];

// ── Lógica ─────────────────────────────────────────────────────────────────

async function loadFronts() {
  try {
    const chats = await apiListChats();
    FRONTS = chats.map(c => ({ id: c.chat_id, name: c.title, chat_id: c.chat_id }));
  } catch {
    FRONTS = [];
  }

  if (!activeChatId || !FRONTS.find(f => f.chat_id === activeChatId)) {
    activeChatId = FRONTS[0]?.chat_id || null;
    activeFrontId = activeChatId;
  }

  renderFrontList();
  // No cambiar la vista operativa ni mostrar el chat al cargar conversaciones.
  if (!document.body.classList.contains('chat-mode-active')) return;
  renderHeader();
  if (activeChatId) await syncFront(activeChatId);
}

async function syncFront(chatId) {
  // Si ya tenemos los mensajes en caché, los mostramos de inmediato
  if (chatCache[chatId]) {
    messages = chatCache[chatId];
    renderMessages();
    return;
  }
  setSyncStatus('loading', 'Cargando...');
  try {
    const data = await apiGetMessages(chatId);
    messages = data.messages.map((m, i) => ({
      id: String(i),
      role: m.role === 'assistant' ? 'hash' : m.role,
      message: m.content,
      created_at: new Date().toISOString(),
    }));
    chatCache[chatId] = messages;
    renderMessages();
    setSyncStatus('success', '');
  } catch {
    setSyncStatus('error', 'No se pudo cargar.');
  }
}



async function openNewChat() {
  const chat = await apiNewChat();
  const front = { id: chat.chat_id, name: chat.title || 'Nueva conversación', chat_id: chat.chat_id };
  FRONTS = [front, ...FRONTS.filter(item => item.chat_id !== front.chat_id)];
  activeChatId = front.chat_id;
  activeFrontId = front.chat_id;
  messages = [];
  chatCache[front.chat_id] = [];
  localStorage.setItem('hash_active_chat', activeChatId);
  renderFrontList();
  renderHeader();
  renderMessages();
  document.getElementById('message-input').focus();
}

async function createFront(name, _description) {
  // En el nuevo sistema el chat se crea en el back al mandar el primer mensaje.
  // Esta función solo actualiza el título una vez que ya tenemos activeChatId.
  if (activeChatId) {
    await apiRenameChat(activeChatId, name);
    FRONTS = FRONTS.map(f => f.chat_id === activeChatId ? { ...f, name } : f);
    renderFrontList();
    renderHeader();
  }
}

let isSending = false;



async function apiListMemoryDocs() {
  const token = getToken();
  const res = await fetch(HASH_CLOUD_URL + '/memory', {
    headers: { 'Authorization': 'Bearer ' + token },
  });
  if (!res.ok) throw new Error('Error ' + res.status);
  const data = await res.json();
  // Filtrar solo los TXTs subidos manualmente (no chat logs)
  return (data.documents || []).filter(d => !d.key.startsWith('chat_log'));
}

async function apiDeleteMemoryDoc(key) {
  const token = getToken();
  const res = await fetch(HASH_CLOUD_URL + '/memory/' + encodeURIComponent(key), {
    method: 'DELETE',
    headers: { 'Authorization': 'Bearer ' + token },
  });
  if (!res.ok) throw new Error('Error ' + res.status);
  return await res.json();
}

async function uploadMemoryTxt(file) {
  const token = getToken();
  if (!token) return;
  const formData = new FormData();
  formData.append('file', file);
  const res = await fetch(HASH_CLOUD_URL + '/memory/upload', {
    method: 'POST',
    headers: { 'Authorization': 'Bearer ' + token },
    body: formData,
  });
  if (!res.ok) throw new Error('Error al subir el archivo');
  return await res.json();
}



async function uploadTextAsMemory(text) {
  const token = getToken();
  if (!token) return;
  const blob = new Blob([text], { type: 'text/plain' });
  const file = new File([blob], 'paste_' + Date.now() + '.txt', { type: 'text/plain' });
  const formData = new FormData();
  formData.append('file', file);
  const uploadUrl = new URL(HASH_CLOUD_URL + '/memory/upload');
  if (activeChatId) uploadUrl.searchParams.set('chat_id', activeChatId);
  const res = await fetch(uploadUrl.toString(), {
    method: 'POST',
    headers: { 'Authorization': 'Bearer ' + token },
    body: formData,
  });
  if (res.status === 403) { showUpgradeModal(); return null; }
  if (!res.ok) throw new Error('Error al guardar en memoria');
  return await res.json();
}

async function prepareLiviAction(reply) {
  const marker = reply.match(/LIVI_ACTION_PROPOSAL\s+(\{[^\n]*\})/);
  if (!marker) return reply;
  try {
    const proposal = JSON.parse(marker[1]);
    const res = await fetch(HASH_CLOUD_URL + '/chat/actions/preview', { method: 'POST', headers: { 'Authorization': 'Bearer ' + getToken(), 'Content-Type': 'application/json' }, body: JSON.stringify({ action_type: proposal.action_type, payload: proposal.payload, chat_id: activeChatId || null }) });
    if (!res.ok) throw new Error('No se pudo preparar la acción');
    const prepared = await res.json();
    localStorage.setItem('livi_pending_action', JSON.stringify({ proposal: prepared.action_id, chat_id: activeChatId, summary: prepared.summary }));
    return reply.replace(marker[0], `\n\n**Confirmación requerida**\n${prepared.summary}\n\nEscribí **confirmo** para ejecutarlo o **cancelar** para descartarlo.`);
  } catch (error) {
    return reply.replace(marker[0], `\n\nNo pude preparar la acción: ${error.message}`);
  }
}

async function confirmPendingLiviAction() {
  const raw = localStorage.getItem('livi_pending_action');
  if (!raw) return null;
  const pending = JSON.parse(raw);
  const res = await fetch(HASH_CLOUD_URL + '/chat/actions/confirm', { method: 'POST', headers: { 'Authorization': 'Bearer ' + getToken(), 'Content-Type': 'application/json' }, body: JSON.stringify({ proposal: pending.proposal, chat_id: pending.chat_id || null }) });
  const data = await res.json();
  localStorage.removeItem('livi_pending_action');
  if (!res.ok) throw new Error(data.detail || 'No se pudo ejecutar la acción');
  return `Acción ejecutada correctamente. Viaje #${data.trip.trip_id || data.trip.id} creado y enviado a los conductores.`;
}

function updatePendingLiviMessage(text) {
  const pending = [...messages].reverse().find(message => message.loading);
  if (pending) { pending.message = text; pending.loading = false; renderMessages(); }
}

async function saveMessage(texto, attachedFile) {
  if (isSending) return;
  // Mostrar mensaje del usuario de inmediato
  const userMsg = {
    id: crypto.randomUUID(),
    role: 'user',
    message: texto,
    attachedFile: attachedFile || null,
    created_at: new Date().toISOString(),
  };
  messages = [...messages, userMsg];
  renderMessages();

  // Burbuja de espera
  const tempMsg = {
    id: crypto.randomUUID(),
    role: 'hash',
    message: '',
    created_at: new Date().toISOString(),
    loading: true,
  };
  messages = [...messages, tempMsg];
  renderMessages();
  setSyncStatus('loading', 'LIVRE está pensando...');

  isSending = true;
  try {
    const pending = localStorage.getItem('livi_pending_action');
    if (pending && /^(confirmo|confirmar|sí|si|acepto|ejecuta|cancelar|cancelo|no)$/i.test(texto.trim())) {
      if (/^(cancelar|cancelo|no)$/i.test(texto.trim())) {
        localStorage.removeItem('livi_pending_action');
        updatePendingLiviMessage('Acción cancelada. No se modificó ningún dato.');
      } else {
        const result = await confirmPendingLiviAction();
        updatePendingLiviMessage(result || 'Acción ejecutada.');
      }
      return;
    }
    // Construir historial para el back (sin el tempMsg)
    const contextMessages = messages
      .filter(m => !m.loading && m.message && m.message.trim())
      .map(m => ({
        role: m.role === 'hash' ? 'assistant' : 'user',
        content: m.message,
      }));

    const updateTempMessage = (partial, loading = false) => {
      const index = messages.findIndex(m => m.id === tempMsg.id);
      if (index < 0) return;
      messages[index].message = partial;
      messages[index].loading = loading;
      renderMessages();
    };

    const reply = await askHash(contextMessages, (partial) => {
      updateTempMessage(partial, false);
    });
    const visibleReply = await prepareLiviAction(reply);

    const tempIndex = messages.findIndex(m => m.id === tempMsg.id);
    if (tempIndex < 0) return;
    messages[tempIndex].message = visibleReply;
    messages[tempIndex].loading = false;
    // Si la respuesta es vacía (ej: límite alcanzado), quitamos la burbuja
    if (!visibleReply) {
      messages = messages.filter(m => m.id !== tempMsg.id);
      renderMessages();
      return;
    }
    if (activeChatId) chatCache[activeChatId] = messages;
    renderMessages();

    // Si es el primer mensaje, agregar el chat al sidebar
    if (!FRONTS.find(f => f.chat_id === activeChatId)) {
      const autoTitle = texto.slice(0, 50).trim();
      FRONTS = [{ id: activeChatId, chat_id: activeChatId, name: autoTitle }, ...FRONTS];
      activeFrontId = activeChatId;
      renderFrontList();
      renderHeader();
    }

    setSyncStatus('success', '');
  } catch (err) {
    messages = messages.filter(m => !m.loading);
    renderMessages();
    setSyncStatus('error', 'No se pudo enviar el mensaje. Intentá de nuevo.');
    console.error('saveMessage error:', err);
  } finally {
    isSending = false;
  }
}

async function deleteFront(frontId) {
  await apiDeleteChat(frontId);
  FRONTS = FRONTS.filter(f => f.chat_id !== frontId);
  if (activeChatId === frontId) {
    activeChatId = FRONTS[0]?.chat_id || null;
    activeFrontId = activeChatId;
    if (activeChatId) localStorage.setItem('hash_active_chat', activeChatId);
    else localStorage.removeItem('hash_active_chat');
    messages = [];
  }
  delete chatCache[frontId];
  renderFrontList();
  renderHeader();
  renderMessages();
  if (activeChatId) await syncFront(activeChatId);
}

async function renameFront(frontId, newName) {
  await apiRenameChat(frontId, newName);
  FRONTS = FRONTS.map(f => f.chat_id === frontId ? { ...f, name: newName } : f);
  renderFrontList();
  renderHeader();
}

function confirmDeleteFront(front) {
  const modal = document.getElementById('confirm-delete-modal');
  document.getElementById('confirm-delete-name').textContent = front.name;
  modal.removeAttribute('hidden');
  document.getElementById('confirm-delete-ok').onclick = async () => {
    modal.setAttribute('hidden', '');
    try {
      await deleteFront(front.chat_id);
    } catch (err) {
      setSyncStatus('error', 'No se pudo eliminar el chat. Intentá de nuevo.');
    }
  };
  document.getElementById('confirm-delete-cancel').onclick = () => modal.setAttribute('hidden', '');
}

function openRenameModal(front) {
  const modal = document.getElementById('rename-modal');
  const input = document.getElementById('rename-input');
  const status = document.getElementById('rename-status');
  input.value = front.name;
  status.textContent = '';
  modal.removeAttribute('hidden');
  input.focus();
  input.select();
  document.getElementById('rename-cancel').onclick = () => modal.setAttribute('hidden', '');
  document.getElementById('rename-submit').onclick = async () => {
    const newName = input.value.trim();
    if (!newName || newName === front.name) { modal.setAttribute('hidden', ''); return; }
    document.getElementById('rename-submit').disabled = true;
    status.textContent = 'Guardando...';
    try {
      await renameFront(front.id, newName);
      modal.setAttribute('hidden', '');
    } catch (err) {
      status.textContent = 'No se pudo renombrar. Intentá de nuevo.';
      console.error('renameFront error:', err);
      document.getElementById('rename-submit').disabled = false;
    }
  };
  input.onkeydown = (e) => {
    if (e.key === 'Enter') document.getElementById('rename-submit').click();
    if (e.key === 'Escape') modal.setAttribute('hidden', '');
  };
}

const draftCache = {};

function saveDraft() {
  const input = document.getElementById('message-input');
  if (activeChatId && input) {
    draftCache[activeChatId] = input.value;
  }
}

function restoreDraft(chatId) {
  const input = document.getElementById('message-input');
  if (input) {
    input.value = draftCache[chatId] || '';
    input.style.height = 'auto';
    if (input.value) input.style.height = input.scrollHeight + 'px';
  }
}

function selectFront(chatId) {
  saveDraft();
  activeChatId = chatId;
  activeFrontId = chatId;
  localStorage.setItem('hash_active_chat', chatId);
  renderFrontList();
  renderHeader();
  syncFront(chatId);
  restoreDraft(chatId);
}

// ── Render ─────────────────────────────────────────────────────────────────

function renderLoginScreen() {
  document.body.classList.add('login-mode');
  document.getElementById('app').setAttribute('hidden', '');
  const screen = document.getElementById('lock-screen');
  screen.removeAttribute('hidden');

  // Estilos inline del lock-screen para centrar y cubrir toda la pantalla
  Object.assign(screen.style, {
    position: 'fixed', inset: '0', display: 'flex',
    alignItems: 'center', justifyContent: 'center',
    background: '#f4f4f4',
  });

  const box = document.getElementById('lock-box');
  Object.assign(box.style, {
    background: '#fff', borderRadius: '16px',
    padding: '40px 36px', width: '100%', maxWidth: '360px',
    boxShadow: '0 4px 24px rgba(0,0,0,0.10)',
    display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px',
    boxSizing: 'border-box',
  });

  box.innerHTML =
    '<img src="images/logo_livre.png" alt="LIVRE" style="height:56px;margin-bottom:8px;">' +
    '<input id="auth-username" type="text" placeholder="Usuario" autocomplete="username" style="width:100%;padding:12px 14px;border:1px solid #ddd;border-radius:8px;font-size:15px;outline:none;box-sizing:border-box;">' +
    '<input id="auth-password" type="password" placeholder="Contraseña" autocomplete="current-password" style="width:100%;padding:12px 14px;border:1px solid #ddd;border-radius:8px;font-size:15px;outline:none;box-sizing:border-box;">' +
    '<p id="auth-error" style="color:#e03;font-size:13px;margin:0;display:none;width:100%;"></p>' +
    '<button id="auth-submit" type="button" style="width:100%;padding:13px;background:#e8154b;color:#fff;border:none;border-radius:8px;font-size:15px;font-weight:600;cursor:pointer;letter-spacing:0.04em;margin-top:4px;">ENTRAR</button>';

  const usernameEl = document.getElementById('auth-username');
  const passwordEl = document.getElementById('auth-password');
  const submitBtn  = document.getElementById('auth-submit');
  const errEl      = document.getElementById('auth-error');

  async function doLogin() {
    const username = usernameEl.value.trim();
    const password = passwordEl.value;
    errEl.style.display = 'none';
    if (!username || !password) { errEl.textContent = 'Completá todos los campos.'; errEl.style.display = 'block'; return; }
    try {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Entrando...';
      console.log('Login iniciado...');
      const token = await apiLogin(username, password);
      console.log('Token recibido, bootApp iniciado...');
      setToken(token);
      await bootApp();
      console.log('bootApp finalizado.');
    } catch (err) {
      console.error('Error en doLogin:', err);
      errEl.textContent = err.message;
      errEl.style.display = 'block';
      submitBtn.disabled = false;
      submitBtn.textContent = 'ENTRAR';
    }
  }

  submitBtn.addEventListener('click', doLogin);
  passwordEl.addEventListener('keydown', e => { if (e.key === 'Enter') doLogin(); });
  usernameEl.addEventListener('keydown', e => { if (e.key === 'Enter') passwordEl.focus(); });
}

function closeSidebar() {
  const s = document.getElementById('sidebar');
  const o = document.getElementById('sidebar-overlay');
  if (s) s.classList.remove('sidebar--open');
  if (o) o.classList.remove('sidebar-overlay--visible');
}

function renderFrontList() {
  const list = document.getElementById('chat-list');
  if (!list) return;
  list.replaceChildren();
  if (!FRONTS.length) {
    const empty = document.createElement('p');
    empty.className = 'chat-list-empty';
    empty.textContent = 'Todavía no hay conversaciones.';
    list.appendChild(empty);
    return;
  }
  FRONTS.forEach(front => {
    const row = document.createElement('div');
    row.className = 'chat-list-row' + (front.chat_id === activeChatId ? ' chat-list-row--active' : '');
    row.setAttribute('role', 'listitem');
    const select = document.createElement('button');
    select.type = 'button';
    select.className = 'chat-list-select';
    select.textContent = front.name || 'Nueva conversación';
    select.title = select.textContent;
    select.onclick = () => selectFront(front.chat_id);
    const actions = document.createElement('div');
    actions.className = 'chat-list-actions';
    const rename = document.createElement('button');
    rename.type = 'button'; rename.className = 'chat-list-action'; rename.textContent = 'Más opciones'; rename.title = 'Más opciones'; rename.setAttribute('aria-label', 'Más opciones');
    rename.onclick = () => openRenameModal(front);
    const remove = document.createElement('button');
    remove.type = 'button'; remove.className = 'chat-list-action chat-list-action--danger'; remove.textContent = '🗑'; remove.title = 'Eliminar conversación'; remove.setAttribute('aria-label', 'Eliminar conversación');
    remove.onclick = async event => { event.preventDefault(); event.stopPropagation(); remove.disabled = true; try { await deleteFront(front.chat_id); } catch (error) { remove.disabled = false; setSyncStatus('error', 'No se pudo eliminar esta conversación.'); console.error('delete chat error:', error); } };
    actions.append(rename, remove);
    row.append(select, actions);
    list.appendChild(row);
  });
}

function renderHeader() {
  const front = FRONTS.find(f => f.chat_id === activeChatId);
  const activeName = document.getElementById('mobile-active-chat-name');
  if (activeName) activeName.textContent = front ? (front.name || 'Nueva conversación') : 'Nueva conversación';
  document.getElementById('active-front-name').textContent = front ? front.name : '—';
  const desc = document.getElementById('active-front-description');
  if (desc) desc.textContent = '';
}

function renderMessages(lastReply) {
  const list = document.getElementById('message-list');
  list.innerHTML = '';

  if (!messages.length) {
    list.innerHTML = '<div class="livi-empty-state"><span class="livi-empty-kicker">LIVI IA</span><strong>¿Qué necesitás resolver?</strong><p>Escribí una consulta sobre viajes, conductores u operaciones.</p><div class="livi-suggestions"><button type="button" data-livi-prompt="¿Cuál fue el último viaje?">Último viaje</button><button type="button" data-livi-prompt="¿Qué viajes están pendientes?">Viajes pendientes</button></div></div>';
    list.querySelectorAll('[data-livi-prompt]').forEach(button => button.addEventListener('click', async () => { const prompt = button.dataset.liviPrompt; if (!prompt || isSending) return; const input = document.getElementById('message-input'); if (input) input.value = ''; await saveMessage(prompt); }));
    return;
  }

  [...messages]
    .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
    .forEach((msg, i) => {
      const isHash = msg.role === 'hash';
      const text = msg.message;
      const isLast = i === messages.length - 1;

      const item = document.createElement('div');
      item.className = 'message-item' + (isHash ? ' message-item--hash' : '');
      item.dataset.messageId = msg.id;

      if (isHash && msg.loading) {
        const safeDate = formatDate(msg.created_at);
        const dateSpan = document.createElement('span');
        dateSpan.className = 'message-item-date';
        dateSpan.textContent = safeDate;
        const thinking = document.createElement('div');
        thinking.className = 'hash-thinking';
        thinking.innerHTML = '<span></span><span></span><span></span>';
        item.appendChild(dateSpan);
        item.appendChild(thinking);
      } else {
        const safeDate = formatDate(msg.created_at);
        const dateSpan = document.createElement('span');
        dateSpan.className = 'message-item-date';
        dateSpan.textContent = safeDate;

        const textP = document.createElement('p');
        textP.className = 'message-item-text';
        textP.innerHTML = renderMarkdown(escapeHtml(text));

        item.appendChild(dateSpan);

        // Chip de archivo adjunto
        if (msg.attachedFile) {
          const fileChip = document.createElement('div');
          fileChip.className = 'message-file-chip';
          fileChip.innerHTML = '<span class="memory-chip-icon">📄</span><span class="memory-chip-label">' + escapeHtml(msg.attachedFile) + '</span>';
          item.appendChild(fileChip);
        }

        if (textP.innerHTML) item.appendChild(textP);

        if (isHash) {
          const actions = document.createElement('div');
          actions.innerHTML = messageActionsHtml();
          item.appendChild(actions.firstChild);
        }
      }



      list.appendChild(item);
    });

  if (lastReply && !isSending) {
    const followups = document.createElement('div');
    followups.className = 'livi-followups';
    followups.innerHTML = '<span>Podés seguir con:</span><button type="button" data-livi-prompt="¿Qué viaje querés revisar en detalle?">Revisar un viaje</button><button type="button" data-livi-prompt="¿Qué acción conviene tomar ahora?">Siguiente acción</button>';
    followups.querySelectorAll('[data-livi-prompt]').forEach(button => button.addEventListener('click', async () => { if (isSending) return; await saveMessage(button.dataset.liviPrompt); }));
    list.appendChild(followups);
  }
  list.scrollTop = list.scrollHeight;
}

// ── Acciones de mensaje (parlante + copy) ─────────────────────────────────

const ICON_SPEAKER =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path></svg>';

const ICON_STOP =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="6" width="12" height="12" rx="1"></rect></svg>';

const ICON_COPY =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>';

const ICON_CHECK =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>';

function messageActionsHtml() {
  return (
    '<div class="message-actions">' +
      '<button type="button" class="message-action-btn message-action-btn--speak" aria-label="Escuchar mensaje">' + ICON_SPEAKER + '</button>' +
      '<button type="button" class="message-action-btn message-action-btn--copy" aria-label="Copiar mensaje">' + ICON_COPY + '</button>' +
    '</div>'
  );
}

let speakingMessageId = null;
let activeAudioCtx = null;
let activeAudioSource = null;

function stopSpeaking(btn) {
  if (activeAudioCtx) {
    try { activeAudioCtx.close(); } catch {}
    activeAudioCtx = null;
    activeAudioSource = null;
  }
  speakingMessageId = null;
  if (btn) {
    btn.classList.remove('message-action-btn--active');
    btn.innerHTML = ICON_SPEAKER;
  }
  document.querySelectorAll('.message-action-btn--speak.message-action-btn--active').forEach(b => {
    b.classList.remove('message-action-btn--active');
    b.innerHTML = ICON_SPEAKER;
  });
}

async function speakMessage(btn, text) {
  const item = btn.closest('.message-item');
  const id = item ? item.dataset.messageId : null;

  // Toggle: si ya está sonando este mensaje, lo paramos
  if (speakingMessageId === id) {
    stopSpeaking(btn);
    return;
  }

  stopSpeaking(null);

  btn.classList.add('message-action-btn--active');
  btn.innerHTML = ICON_STOP;
  speakingMessageId = id;

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'es-AR';
  utterance.onend = () => stopSpeaking(btn);
  utterance.onerror = () => stopSpeaking(btn);
  activeAudioCtx = { close: () => speechSynthesis.cancel() };
  speechSynthesis.speak(utterance);
}

async function playChunks(chunks, btn) {
  try {
    const total = chunks.reduce((s, c) => s + c.length, 0);
    const merged = new Uint8Array(total);
    let offset = 0;
    for (const c of chunks) { merged.set(c, offset); offset += c.length; }

    const blob = new Blob([merged], { type: 'audio/mpeg' });
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    activeAudioCtx = { close: () => { audio.pause(); URL.revokeObjectURL(url); } };

    audio.onended = () => { URL.revokeObjectURL(url); stopSpeaking(btn); };
    audio.onerror = () => { URL.revokeObjectURL(url); stopSpeaking(btn); };
    await audio.play();
  } catch {
    stopSpeaking(btn);
  }
}

async function copyMessage(btn, text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    return;
  }
  btn.classList.add('message-action-btn--active');
  btn.innerHTML = ICON_CHECK;
  setTimeout(() => {
    btn.classList.remove('message-action-btn--active');
    btn.innerHTML = ICON_COPY;
  }, 1200);
}

function initMessageActions() {
  const list = document.getElementById('message-list');
  if (!list) return;
  list.addEventListener('click', (e) => {
    const speakBtn = e.target.closest('.message-action-btn--speak');
    const copyBtn = e.target.closest('.message-action-btn--copy');
    if (!speakBtn && !copyBtn) return;

    const item = e.target.closest('.message-item');
    if (!item) return;
    const id = item.dataset.messageId;
    const msg = messages.find(m => m.id === id);
    if (!msg) return;

    if (speakBtn) speakMessage(speakBtn, msg.message);
    if (copyBtn) copyMessage(copyBtn, msg.message);
  });
}

function setSyncStatus(state, text) {
  const el = document.getElementById('sync-status');
  if (el) { el.dataset.state = state; el.textContent = text; }
  const busy = state === 'loading';
  const syncBtn = document.getElementById('sync-button');
  if (syncBtn) syncBtn.disabled = busy;
  const submitBtn = document.getElementById('message-submit');
  if (submitBtn) submitBtn.disabled = busy;
}

// ── Utilidades ─────────────────────────────────────────────────────────────

function formatDate(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString('es-AR', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

function renderMarkdown(str) {
  // Aplicar después de escapeHtml, así los tags HTML ya están escapados
  return str
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>');
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// ── Init ───────────────────────────────────────────────────────────────────

// ── Modal upgrade ─────────────────────────────────────────────────────────

function showUpgradeModal() {
  let modal = document.getElementById('upgrade-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'upgrade-modal';
    modal.innerHTML = `
      <div id="upgrade-modal-box">
        <button type="button" id="upgrade-modal-close">✕</button>
        <div id="upgrade-modal-icon"><img src="images/favicon.png" alt="HASH" style="width:48px;height:48px;"></div>
        <h3 style="text-transform:uppercase;">Alcanzaste el límite del plan free</h3>
        <p style="font-size:0.78rem;color:#aaa;margin:0 0 10px;">Tus mensajes se restablecen en 24 hs. O pasate a Pro y chateá sin límites.</p>
        <ul>
          <li>✓ Mensajes ilimitados</li>
          <li>✓ Hasta 20 documentos en memoria</li>
          <li>✓ Búsqueda semántica avanzada</li>
        </ul>
        <p class="upgrade-price">$5 USD / mes</p>
        <div class="upgrade-pay-btns">
          <button type="button" class="upgrade-pay-btn" id="upgrade-btn-mp">
            <img class="pay-logo" src="images/mercado_pago.svg" alt="Mercado Pago">
          </button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.setAttribute('hidden', ''); });
    document.getElementById('upgrade-modal-close')?.addEventListener('click', () => modal.setAttribute('hidden', ''));

    // Mercado Pago
    document.getElementById('upgrade-btn-mp')?.addEventListener('click', async () => {
      const btn = document.getElementById('upgrade-btn-mp');
      btn.disabled = true;
      btn.querySelector('span:last-child').textContent = '...';
      const token = getToken();
      try {
        const res = await fetch(HASH_CLOUD_URL + '/payments/mercadopago/create', {
          method: 'POST',
          headers: { 'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json' },
          body: JSON.stringify({ amount: 5, description: "HASH Pro" }),
        });
        const data = await res.json();
        if (data.init_point) window.open(data.init_point, '_blank');
      } catch { }
      btn.disabled = false;
      btn.querySelector('span:last-child').textContent = 'Mercado Pago';
    });

  }
  modal.removeAttribute('hidden');
}


function fallbackCopy(text, statusEl) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.cssText = 'position:fixed;opacity:0;top:0;left:0;';
  document.body.appendChild(ta);
  ta.focus();
  ta.select();
  try {
    document.execCommand('copy');
    if (statusEl) { statusEl.textContent = "✓ Dirección copiada"; setTimeout(() => { statusEl.textContent = ""; }, 2500); }
  } catch(e) {}
  document.body.removeChild(ta);
}


let liveLiviConversation = null;
let liveLiviConnecting = false;

// Client tools for the Livi Dashboard (operaciones) agent. They run in the
// operator's browser with the operator's token. create_trip is intentionally
// not wired yet: it stays on the existing "Crear un viaje" form until it has
// an explicit confirmation step.
function liviDashboardClientTools() {
  let voiceChatId = null;
  const askLivi = async ({ question = '' } = {}) => {
    const text = String(question || '').trim();
    if (!text) return 'No recibí la pregunta.';
    const res = await fetch(`${HASH_CLOUD_URL}/chat/voice-query`, {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + getToken(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: text, chat_id: voiceChatId }),
    });
    if (!res.ok) return `No pude consultar a Livi (${res.status}).`;
    const data = await res.json();
    voiceChatId = data.chat_id || voiceChatId;
    return String(data.reply || 'Sin respuesta.').slice(0, 4000);
  };
  const summarizeTrip = item => ({
    id: item.id,
    origen: item.origen,
    destino: item.destino,
    estado: item.status,
    pasajero: item.source === 'street' ? 'Pasajero de la calle' : item.whatsapp_user || null,
  });
  const fetchLiveTrips = async ({ state = '', limit = 10 } = {}) => {
    const qs = new URLSearchParams({ page: '1', size: String(Math.min(Math.max(Number(limit) || 10, 1), 20)), state });
    const res = await fetch(`${HASH_CLOUD_URL}/crm/travels/live?${qs}`, { headers: { Authorization: 'Bearer ' + getToken() } });
    if (!res.ok) throw new Error(`No se pudieron leer los viajes (${res.status}).`);
    return res.json();
  };
  return {
    get_last_trip: async () => {
      const data = await fetchLiveTrips({ limit: 1 });
      const trip = data.items?.[0];
      return trip ? JSON.stringify(summarizeTrip(trip)) : 'No hay viajes registrados.';
    },
    get_pending_trips: async () => {
      const data = await fetchLiveTrips({ state: 'SEARCHING_DRIVER', limit: 10 });
      return JSON.stringify({ total: data.total ?? (data.items || []).length, viajes: (data.items || []).map(summarizeTrip) });
    },
    get_trip_details: async ({ trip_id } = {}) => {
      if (!trip_id) return 'Falta el ID del viaje.';
      const res = await fetch(`${HASH_CLOUD_URL}/crm/trips/${encodeURIComponent(trip_id)}/timeline`, { headers: { Authorization: 'Bearer ' + getToken() } });
      if (!res.ok) return `No encontré el viaje ${trip_id} (${res.status}).`;
      return JSON.stringify(await res.json()).slice(0, 4000);
    },
    get_operational_summary: async () => {
      const snapshot = await apiOperational();
      const drivers = snapshot.drivers || snapshot.drivers_by_vehicle || snapshot.driver_statuses || [];
      const items = Array.isArray(drivers) ? drivers : drivers.items || drivers.content || [];
      const countState = state => items.filter(item => operationalStateLabel(item) === state).length;
      const pending = await fetchLiveTrips({ state: 'SEARCHING_DRIVER', limit: 1 });
      return JSON.stringify({
        choferes: items.length,
        disponibles: countState('DISPONIBLE'),
        en_viaje: countState('EN VIAJE'),
        viajes_pendientes: pending.total ?? null,
      });
    },
    ask_livi: askLivi,
    create_trip: async (params = {}) => askLivi({ question: params.question || params.pedido || 'Crear un viaje: ' + JSON.stringify(params) }),
  };
}

async function toggleLiveLiviCall() {
  const button = document.getElementById('header-livi-call');
  if (!button || liveLiviConnecting) return;
  if (liveLiviConversation) {
    try { await liveLiviConversation.endSession(); } catch (error) { console.error('Livi call end failed:', error); }
    liveLiviConversation = null;
    button.classList.remove('is-active', 'is-connecting');
    button.setAttribute('aria-label', 'Llamar a Livi');
    return;
  }
  liveLiviConnecting = true;
  button.classList.add('is-connecting');
  button.setAttribute('aria-label', 'Conectando con Livi');
  try {
    const tokenResponse = await fetch(HASH_CLOUD_URL + '/chat/voice-token', { headers: { Authorization: 'Bearer ' + getToken() } });
    const token = await tokenResponse.json();
    if (!tokenResponse.ok || !token.signed_url) throw new Error(token.detail || `No se pudo iniciar la llamada (${tokenResponse.status})`);
    const { Conversation } = await import('https://esm.sh/@elevenlabs/client@1.33.0');
    // WebRTC: audio de llamada real (en Android el websocket se escuchaba desafinado al arrancar).
    const liviConnection = token.conversation_token
      ? { conversationToken: token.conversation_token, connectionType: 'webrtc' }
      : { signedUrl: token.signed_url, connectionType: 'websocket' };
    const liviOptions = {
      clientTools: liviDashboardClientTools(),
      dynamicVariables: { livi_voice_speed: currentLiviSpeed() },
      onConnect: () => { button.classList.remove('is-connecting'); button.classList.add('is-active'); button.setAttribute('aria-label', 'Finalizar llamada con Livi'); },
      onDisconnect: details => { console.info('Livi call disconnected', details); liveLiviConversation = null; button.classList.remove('is-active', 'is-connecting'); button.setAttribute('aria-label', 'Llamar a Livi'); const reason = details?.reason ? `${details.reason}${details.message ? ': ' + details.message : ''}` : 'sin motivo informado'; setSyncStatus('error', `La llamada con Livi se cortó (${reason}).`); },
      onError: error => { console.error('Livi call error:', error); button.classList.remove('is-active', 'is-connecting'); setSyncStatus('error', `Error en la llamada con Livi: ${error?.message || error}`); },
    };
    let session;
    try { session = await Conversation.startSession({ ...liviConnection, ...liviOptions }); }
    catch (error) {
      if (!token.conversation_token) throw error;
      session = await Conversation.startSession({ signedUrl: token.signed_url, connectionType: 'websocket', ...liviOptions });
    }
    liveLiviConversation = session;
  } catch (error) {
    console.error('Livi call start failed:', error);
    button.classList.remove('is-connecting', 'is-active');
    button.setAttribute('aria-label', 'Llamar a Livi');
    setSyncStatus('error', error.message || 'No se pudo iniciar la llamada');
  } finally {
    liveLiviConnecting = false;
  }
}

function initApp() {
  initMessageActions();
  initVoiceChat();
  if (!document.documentElement.dataset.liviCallDelegated) {
    document.documentElement.dataset.liviCallDelegated = '1';
    document.addEventListener('click', event => { if (event.target.closest('#header-livi-call')) toggleLiveLiviCall(); });
  }
  const liviFloatingButton = document.getElementById('livi-floating-button');
  function openLiviWorkspace() {
    const panel = document.getElementById('livi-floating-panel');
    if (panel) panel.classList.remove('is-open');
    setChatWorkspaceVisible(true);
    const dashboard = document.getElementById('crm-dashboard');
    if (dashboard) dashboard.hidden = true;
  }

  if (liviFloatingButton) liviFloatingButton.addEventListener('click', async () => {
    openLiviWorkspace();
    const state = document.getElementById('livi-floating-state');
    if (state) state.textContent = 'Conectando…';
    if (!isRecording) await startRecording();
  });

  const composerLiviButton = document.getElementById('livi-composer-button');
  if (composerLiviButton) composerLiviButton.addEventListener('click', async event => {
    event.preventDefault();
    if (isRecording) { stopRecording(); return; }
    openLiviWorkspace();
    const state = document.getElementById('livi-floating-state');
    if (state) state.textContent = 'Conectando…';
    await startRecording();
  });

  document.querySelectorAll('.mode-btn').forEach(btn => {
    if (btn.dataset.mode === activeMode) btn.classList.add('mode-btn--active');
    btn.addEventListener('click', () => {
      activeMode = btn.dataset.mode;
      localStorage.setItem('hash_mode', activeMode);
      document.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('mode-btn--active'));
      btn.classList.add('mode-btn--active');
    });
  });


  const syncBtn = document.getElementById('sync-button');
  if (syncBtn) syncBtn.addEventListener('click', () => syncFront(activeFrontId));



  document.getElementById('chat-new-button')?.addEventListener('click', async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      await openNewChat();
      document.querySelectorAll('#main-navigation .main-nav-item').forEach(item => item.classList.remove('main-nav-item--active'));
      document.querySelector('#main-navigation [data-view="livi"]').classList.add('main-nav-item--active');
    } catch (err) {
      setSyncStatus('error', 'No se pudo crear la conversación. Intentá de nuevo.');
      console.error('openNewChat error:', err);
    } finally {
      button.disabled = false;
    }
  });

  document.getElementById('chat-delete-all-button')?.addEventListener('click', async (event) => {
    if (!confirm('¿Eliminar todas las conversaciones de LIVI? Esta acción no se puede deshacer.')) return;
    const button = event.currentTarget;
    button.disabled = true;
    try {
      await apiDeleteAllChats();
      FRONTS = [];
      messages = [];
      activeChatId = null;
      activeFrontId = null;
      localStorage.removeItem('hash_active_chat');
      Object.keys(chatCache).forEach(key => delete chatCache[key]);
      renderFrontList();
      renderHeader();
      renderMessages();
      setSyncStatus('success', 'Conversaciones eliminadas.');
    } catch (err) {
      setSyncStatus('error', 'No se pudieron eliminar las conversaciones.');
      console.error('deleteAllChats error:', err);
    } finally {
      button.disabled = false;
    }
  });

  document.getElementById('message-submit')?.addEventListener('click', async () => {
    const input = document.getElementById('message-input');
    const texto = input.value.trim();
    if (!texto) return;
    input.value = '';
    input.style.height = 'auto';
    await saveMessage(texto);
  });

  document.getElementById('message-input')?.addEventListener('keydown', async (e) => {
    const isMobile = window.matchMedia('(pointer: coarse)').matches;
    if (e.key === 'Enter' && !e.shiftKey && !isMobile) {
      if (isSending) return;
      const input = document.getElementById('message-input');
      const texto = input.value.trim();
      if (!texto) return;
      input.value = '';
      input.style.height = 'auto';
      await saveMessage(texto);
    }
  });

  const msgInput = document.getElementById('message-input');
  msgInput.addEventListener('input', () => {
    msgInput.style.height = 'auto';
    msgInput.style.height = Math.min(msgInput.scrollHeight, 200) + 'px';
  });

  const modal       = document.getElementById('new-front-modal');
  const cancelBtn   = document.getElementById('new-front-cancel');
  const submitBtn   = document.getElementById('new-front-submit');
  const nameInput   = document.getElementById('new-front-name');
  const descInput   = document.getElementById('new-front-description');
  const modalStatus = document.getElementById('new-front-status');

  function closeModal() { modal.setAttribute('hidden', ''); }
  cancelBtn.addEventListener('click', closeModal);
  modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });
  modal.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });

  submitBtn.addEventListener('click', async () => {
    const name = nameInput.value.trim();
    if (!name) { nameInput.focus(); return; }
    submitBtn.disabled = true;
    cancelBtn.disabled = true;
    modalStatus.textContent = 'Guardando...';
    try {
      await createFront(name, descInput.value);
      closeModal();
    } catch (err) {
      modalStatus.textContent = 'No se pudo guardar. Intentá de nuevo.';
      console.error('createFront error:', err);
      submitBtn.disabled = false;
      cancelBtn.disabled = false;
    }
  });

  nameInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') submitBtn.click(); });

  // Settings
  const settingsModal = document.getElementById('settings-modal');
  settingsModal.addEventListener('click', (e) => {
    if (e.target === settingsModal) settingsModal.setAttribute('hidden', '');
  });
  settingsModal.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') settingsModal.setAttribute('hidden', '');
  });

  // Cargar memoria desde ajustes
  const settingsMemoryInput = document.createElement('input');
  settingsMemoryInput.type = 'file';
  settingsMemoryInput.accept = '.txt';
  settingsMemoryInput.style.display = 'none';
  settingsMemoryInput.id = 'settings-memory-input';
  settingsMemoryInput.onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const token = getToken();
    const formData = new FormData();
    formData.append('file', file);
    const btn = document.getElementById('settings-load-memory');
    if (btn) { btn.textContent = ''; btn.innerHTML = '<span class="btn-spinner"></span>'; btn.disabled = true; }
    try {
      const res = await fetch(HASH_CLOUD_URL + '/memory/upload', {
        method: 'POST',
        headers: { 'Authorization': 'Bearer ' + token },
        body: formData,
      });
      if (!res.ok) throw new Error('Error ' + res.status);
      if (btn) { btn.innerHTML = '<span class="btn-check">✓</span> Cargada'; btn.classList.add('btn-success'); }
      setTimeout(() => {
        if (btn) { btn.innerHTML = 'Cargar memoria'; btn.disabled = false; btn.classList.remove('btn-success'); }
      }, 3000);
    } catch (err) {
      if (btn) { btn.innerHTML = 'Error ✕'; btn.disabled = false; }
      setTimeout(() => {
        if (btn) { btn.innerHTML = 'Cargar memoria'; }
      }, 3000);
    }
    settingsMemoryInput.value = '';
  };
  document.body.appendChild(settingsMemoryInput);

  const loadMemoryBtn = document.getElementById('settings-load-memory');
  if (loadMemoryBtn) loadMemoryBtn.addEventListener('click', () => settingsMemoryInput.click());

  // Lista de TXTs cargados
  async function renderMemoryDocList() {
    const container = document.getElementById('memory-doc-list');
    if (!container) return;
    container.innerHTML = '<span class="memory-doc-loading">Cargando...</span>';
    try {
      const docs = await apiListMemoryDocs();
      if (!docs.length) {
        container.innerHTML = '<span class="memory-doc-empty">Sin archivos cargados.</span>';
        return;
      }
      container.innerHTML = '';
      docs.forEach(doc => {
        const row = document.createElement('div');
        row.className = 'memory-doc-row';
        const name = document.createElement('span');
        name.className = 'memory-doc-name';
        name.textContent = doc.name;
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'memory-doc-delete';
        delBtn.textContent = 'Eliminar';
        delBtn.onclick = async () => {
          delBtn.disabled = true;
          delBtn.textContent = '...';
          try {
            await apiDeleteMemoryDoc(doc.key);
            row.remove();
            if (!container.children.length) {
              container.innerHTML = '<span class="memory-doc-empty">Sin archivos cargados.</span>';
            }
          } catch {
            delBtn.textContent = 'Error';
            setTimeout(() => { delBtn.textContent = 'Eliminar'; delBtn.disabled = false; }, 2000);
          }
        };
        row.appendChild(name);
        row.appendChild(delBtn);
        container.appendChild(row);
      });
    } catch {
      container.innerHTML = '<span class="memory-doc-empty">No se pudo cargar la lista.</span>';
    }
  }

  // Cargar lista cuando se abre el modal de ajustes
  const settingsModalEl = document.getElementById('settings-modal');
  const settingsObserver = new MutationObserver(() => {
    if (!settingsModalEl.hasAttribute('hidden')) renderMemoryDocList();
  });
  settingsObserver.observe(settingsModalEl, { attributes: true, attributeFilter: ['hidden'] });

  // Cerrar sesión desde ajustes
  const settingsLogoutBtn = document.getElementById('settings-logout');
  if (settingsLogoutBtn) settingsLogoutBtn.addEventListener('click', logout);

  const exportMemoryBtn = document.getElementById('settings-export-memory');
  if (exportMemoryBtn) {
    exportMemoryBtn.addEventListener('click', async () => {
      const token = getToken();
      if (!token) return;
      exportMemoryBtn.textContent = 'Descargando...';
      exportMemoryBtn.disabled = true;
      try {
        const res = await fetch(HASH_CLOUD_URL + '/memory/export', {
          headers: { 'Authorization': 'Bearer ' + token },
        });
        if (!res.ok) throw new Error('Error al exportar');
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'memoria_hash.txt';
        a.click();
        URL.revokeObjectURL(url);
      } catch (err) {
        alert('No se pudo descargar la memoria.');
      } finally {
        exportMemoryBtn.textContent = 'Descargar memoria';
        exportMemoryBtn.disabled = false;
      }
    });
  }

  const fontRange = document.getElementById('settings-font-size');
  const fontLabel = document.getElementById('settings-font-label');
  const savedFont = localStorage.getItem('hash_font_size') || '16';
  fontRange.value = savedFont;
  fontLabel.textContent = Math.round(Number(savedFont) / 16 * 100) + '%';
  applyUiScale(savedFont);
  fontRange.addEventListener('input', () => {
    const val = fontRange.value;
    fontLabel.textContent = Math.round(Number(val) / 16 * 100) + '%';
    applyUiScale(val);
    localStorage.setItem('hash_font_size', val);
  });
  const hamburger = document.getElementById('hamburger');
  const overlay = document.getElementById('sidebar-overlay');
  if (hamburger) {
    hamburger.onclick = event => {
      event.preventDefault();
      event.stopPropagation();
      const sidebar = document.getElementById('sidebar');
      const narrowViewport = window.innerWidth <= 900;
      if (narrowViewport) {
        const isOpen = sidebar.classList.toggle('sidebar--open');
        sidebar.classList.remove('sidebar--hidden');
        sidebar.setAttribute('aria-hidden', isOpen ? 'false' : 'true');
        if (overlay) overlay.classList.toggle('sidebar-overlay--visible', isOpen);
        return;
      }
      sidebar.classList.toggle('sidebar--hidden');
      sidebar.classList.remove('sidebar--open');
      sidebar.setAttribute('aria-hidden', sidebar.classList.contains('sidebar--hidden') ? 'true' : 'false');
    };
  }
  if (overlay) overlay.addEventListener('click', closeSidebar);

  const sidebar = document.getElementById('sidebar');

  // Swipe: izquierda a derecha abre, derecha a izquierda cierra
  // Sin passive:true para poder bloquear el gesto de Safari/PWA
  let touchStartX = null;
  let touchStartY = null;
  let swipeFromEdge = false;

  document.addEventListener('touchstart', (e) => {
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
    swipeFromEdge = touchStartX < 40;
  }, { passive: false });

  document.addEventListener('touchmove', (e) => {
    if (!swipeFromEdge) return;
    e.preventDefault(); // bloquea navegación de Safari cuando viene del borde
  }, { passive: false });

  document.addEventListener('touchend', (e) => {
    if (touchStartX === null) return;
    const dx = e.changedTouches[0].clientX - touchStartX;
    const dy = e.changedTouches[0].clientY - touchStartY;
    const reset = () => { touchStartX = null; touchStartY = null; swipeFromEdge = false; };
    if (Math.abs(dx) < Math.abs(dy) || Math.abs(dx) < 40) { reset(); return; }
    if (dx > 0) {
      sidebar.classList.add('sidebar--open');
      if (overlay) overlay.classList.add('sidebar-overlay--visible');
    } else {
      closeSidebar();
    }
    reset();
  }, { passive: true });
}

// ── Auth ───────────────────────────────────────────────────────────────────

async function bootApp() {
  const identity = await fetchIdentity();
  if (!identity) {
    clearToken();
    renderLoginScreen();
    return;
  }
  const identityRoles = new Set(identity.roles || []);
  const identityUsername = String(identity.username || identity.email || identity.user?.username || '').trim().toLowerCase();
  const privilegedUsernames = new Set(['livreuser', 'smoreno', 'mgiagante']);
  const isPrivilegedUser = privilegedUsernames.has(identityUsername) || privilegedUsernames.has(String(identity.id || '').trim().toLowerCase());
  const canViewTariff = true; // La autorización real está en Livre Cloud; el item debe ser navegable en el CRM.
  const canEditTariff = isPrivilegedUser || identityRoles.has('admin') || identityRoles.has('crm_admin');
  window.canEditTariff = canEditTariff;
  const tariffNav = document.getElementById('tariff-nav-item');
  if (tariffNav) tariffNav.hidden = false;
  const lockScreen = document.getElementById('lock-screen');
  lockScreen.setAttribute('hidden', '');
  lockScreen.style.removeProperty('display');
  document.body.classList.remove('login-mode');
  document.getElementById('app').removeAttribute('hidden');
  try {
    initApp();
    document.querySelectorAll('#main-navigation .main-nav-item').forEach(item => item.classList.toggle('main-nav-item--active', item.dataset.view === 'control'));
    showCrm('control');
  } catch (err) {
    console.error('Error en initApp:', err);
  }
  void loadFronts().catch(err => console.warn('Carga secundaria (chats) falló:', err));
  // La carga de conversaciones nunca debe cambiar la vista inicial de Operaciones.

}

async function checkAuth() {
  await bootApp();
}

document.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  const vehicleModal = document.getElementById('new-vehicle-modal');
  if (vehicleModal && !vehicleModal.hidden) closeNewVehicleModal();
});

function hideTravelHistory() {
  const view = document.getElementById('travel-history-view');
  if (view) view.hidden = true;
  document.getElementById('review-view')?.setAttribute('hidden', '');
}

function updateTravelHistoryDateConstraints() {
  const from = document.getElementById('history-date-from');
  const to = document.getElementById('history-date-to');
  from.max = to.value || '';
  to.min = from.value || '';
  return !from.value || !to.value || from.value <= to.value;
}

async function loadTravelHistory() {
  const status = document.getElementById('history-status');
  const from = document.getElementById('history-date-from');
  const to = document.getElementById('history-date-to');
  const driver = document.getElementById('history-driver');
  if (!from.value || !to.value) {
    const end = new Date();
    const start = new Date(end); start.setDate(start.getDate() - 7);
    const iso = date => date.toISOString().slice(0, 10);
    if (!from.value) from.value = iso(start);
    if (!to.value) to.value = iso(end);
  }
  if (!updateTravelHistoryDateConstraints()) {
    status.textContent = 'La fecha Desde no puede ser posterior a la fecha Hasta.';
    return;
  }
  const params = new URLSearchParams({ page: '1', size: '50', date_from: from.value, date_to: to.value, state: document.getElementById('history-state').value, driver_id: driver.value, q: document.getElementById('history-search').value.trim() });
  status.textContent = 'Cargando histórico unificado desde Livre Cloud...';
  try {
    const result = await apiCrm('travel-history?' + params);
    const selected = driver.value;
    driver.innerHTML = '<option value="">Todos los choferes</option>' + (result.drivers || []).map(item => `<option value="${crmEscape(item.id)}">${crmEscape(item.name)}</option>`).join('');
    driver.value = selected;
    const items = (result.items || []).map(item => item.source !== 'street' ? item : {
      ...item, whatsapp_user: 'Pasajero de la calle', service_type_name: `${item.service_type_name || 'Express'} · Calle`, destino: streetTripDestination(item),
    });
    renderTravelHistory(items, result.summary, result.commission_rule);
    status.textContent = `Histórico actualizado · ${result.total || result.items?.length || 0} viajes`;
  } catch (error) { status.textContent = 'No se pudo cargar el histórico desde Livre Cloud.'; console.error(error); }
}
const TRAVEL_HISTORY_COLUMNS = [
  ['id', 'ID viaje'], ['created_at', 'Fecha'], ['whatsapp_user', 'Pasajero'],
  ['driverFirstName', 'Chofer'], ['tracking_plate', 'Patente'],
  ['tracking_vehicle_model', 'Vehículo'], ['service_type_name', 'Servicio'],
  ['origen', 'Origen'], ['destino', 'Destino'], ['status', 'Estado'],
  ['gross_amount', 'Total'], ['driver_amount', 'Conductor'],
  ['commission_amount', 'Comisión Livre'], ['commission_percentage', '%'],
  ['payment_status', 'Pago'], ['payment_method', 'Medio de pago'], ['payment_provider', 'Proveedor'], ['paid_at', 'Pagado el'],
];

function formatHistoryValue(value, key) {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'object') return JSON.stringify(value);
  if (key === 'gross_amount' || key === 'driver_amount' || key === 'commission_amount') return formatHistoryAmount(value);
  if (key === 'commission_percentage') return `${value}%`;
  if (key === 'payment_method') return ({ cash: 'Efectivo', visa: 'Tarjeta Visa', master: 'Tarjeta Mastercard', amex: 'Tarjeta American Express', account_money: 'Mercado Pago' }[String(value)] || String(value));
  if (key === 'payment_status') return ({ paid: 'Pagado', approved: 'Aprobado', pay_on_trip: 'Pago en el viaje', pending: 'Pendiente', rejected: 'Rechazado' }[String(value)] || String(value));
  if (key === 'created_at' || key === 'updated_at' || key === 'paid_at') {
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) return formatArgentinaDate(date);
  }
  return String(value);
}

function formatHistoryAmount(value) {
  if (value === null || value === undefined || value === '') return '—';
  const number = Number(value);
  return Number.isFinite(number)
    ? `ARS ${new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(number)}`
    : '—';
}

function renderTravelHistory(items, summary = {}, commissionRule = '') {
  const root = document.getElementById('travel-history-table'); root.replaceChildren();
  const summaryRoot = document.getElementById('travel-history-summary');
  summaryRoot.innerHTML = `<article><strong>${summary.trips ?? items.length}</strong><span>Viajes</span>${Number(summary.street_trips) > 0 ? `<small>${Number(summary.street_trips)} de la calle · ${formatHistoryAmount(summary.street_amount)}</small>` : ''}</article><article><strong>${formatHistoryAmount(summary.gross_amount)}</strong><span>Total facturado</span></article><article><strong>${formatHistoryAmount(summary.driver_amount)}</strong><span>Conductor</span></article><article><strong>${formatHistoryAmount(summary.commission_amount)}</strong><span>Comisión Livre</span><small>${crmEscape(commissionRule || 'Sólo Express finalizado')}</small></article>`;
  if (!items.length) { root.innerHTML = '<p class="empty-state">No hay viajes para esos filtros.</p>'; return; }
  const available = new Set(items.flatMap(item => Object.keys(item || {})));
  const columns = TRAVEL_HISTORY_COLUMNS.filter(([key]) => available.has(key));
  const table = document.createElement('table');
  const hasTripIds = items.some(item => item?.id !== null && item?.id !== undefined);
  table.innerHTML = `<thead><tr>${columns.map(([, label]) => `<th>${crmEscape(label)}</th>`).join('')}${hasTripIds ? '<th>Diagnóstico</th>' : ''}</tr></thead>`;
  const tbody = document.createElement('tbody');
  items.forEach(item => {
    const tr = document.createElement('tr');
    columns.forEach(([key]) => { const td = document.createElement('td'); td.textContent = formatHistoryValue(item[key], key); tr.appendChild(td); });
    if (hasTripIds) {
      const td = document.createElement('td');
      td.innerHTML = `<button type="button" class="timeline-open-button" data-timeline-trip="${crmEscape(item.id)}">Ver línea</button>`;
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  });
  table.appendChild(tbody); root.appendChild(table);
  root.querySelectorAll('[data-timeline-trip]').forEach(button => button.addEventListener('click', () => showTripTimeline(button.dataset.timelineTrip)));
}

async function showTripTimeline(tripId) {
  const modal = document.getElementById('trip-timeline-modal');
  const status = document.getElementById('trip-timeline-status');
  const content = document.getElementById('trip-timeline-content');
  modal.hidden = false;
  status.textContent = `Cargando línea del viaje #${tripId}...`;
  content.replaceChildren();
  try {
    const result = await apiCrm(`trips/${encodeURIComponent(tripId)}/timeline`);
    const trip = result.trip || {};
    document.getElementById('trip-timeline-title').textContent = `Línea del viaje #${trip.id}`;
    const summary = document.createElement('p');
    summary.className = 'trip-timeline-summary';
    const isStreet = trip.source === 'street';
    const destination = isStreet ? streetTripDestination({ ...trip, destino: trip.destination }) : trip.destination;
    summary.textContent = `${isStreet ? 'Viaje de la calle · ' : ''}${trip.origin || '—'} → ${destination || '—'}${isStreet && trip.status === 'completed' ? ` · ${formatHistoryAmount(trip.fare)}` : ''} · Estado: ${trip.status || '—'}`;
    content.appendChild(summary);
    const list = document.createElement('ol');
    list.className = 'trip-timeline-list';
    (result.events || []).forEach(event => {
      const item = document.createElement('li');
      const transition = event.event_type === 'street_trip_started' ? 'Viaje de la calle iniciado' : event.previous_status && event.new_status ? `${event.previous_status} → ${event.new_status}` : (event.new_status || event.event_type || 'Evento');
      item.innerHTML = `<strong>${crmEscape(transition)}</strong><span>${crmEscape(event.actor_role || 'sistema')} · ${crmEscape(formatHistoryValue(event.created_at, 'created_at'))}</span>`;
      list.appendChild(item);
    });
    if (!list.children.length) list.innerHTML = '<li><strong>Sin eventos registrados</strong></li>';
    content.appendChild(list);
    status.textContent = `${result.events?.length || 0} eventos registrados.`;
  } catch (error) {
    status.textContent = 'No se pudo cargar la línea operativa del viaje.';
    console.error(error);
  }
}
function showTravelHistory() {
  setChatWorkspaceVisible(false);
  document.getElementById('travel-form-view').hidden = true; document.getElementById('crm-dashboard').hidden = true; document.getElementById('travel-history-view').hidden = false; document.getElementById('message-list').hidden = true; document.getElementById('composer').hidden = true; crmVisible = false; loadTravelHistory();
}
window.showTravelHistory = showTravelHistory;
function initThemeToggle() {
  const button = document.getElementById('theme-toggle');
  const meta = document.querySelector('meta[name="theme-color"]');
  const applyTheme = theme => {
    const next = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.dataset.theme = next;
    document.documentElement.style.colorScheme = next;
    if (meta) meta.content = next === 'dark' ? '#111216' : '#ffffff';
    applyDashboardMapTheme(next);
    button.setAttribute('aria-pressed', String(next === 'dark'));
    button.textContent = next === 'dark' ? '☀️ Light' : '🌙 Dark';
  };
  const savedTheme = localStorage.getItem('livre_theme');
  if (savedTheme !== 'dark' && savedTheme !== 'light') localStorage.setItem('livre_theme', 'light');
  applyTheme(savedTheme === 'dark' ? 'dark' : 'light');
  // Mantener la expresión histórica para la prueba de inicialización y
  // conservar light como default cuando no hay preferencia guardada.
  if (savedTheme === null) applyTheme(localStorage.getItem('livre_theme'));
  button.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    localStorage.setItem('livre_theme', next);
    applyTheme(next);
  });
}

const HANDIE_SEEN_KEY = 'base_handie_seen';
const HANDIE_NOTIFIED_KEY = 'base_handie_notified';
const HANDIE_SOUND_KEY = 'base_handie_sound';
let handieAudioContext;
function playHandieAlertSound() {
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    handieAudioContext ||= new AudioContextClass();
    const oscillator = handieAudioContext.createOscillator();
    const gain = handieAudioContext.createGain();
    oscillator.type = 'sine'; oscillator.frequency.value = 880;
    gain.gain.setValueAtTime(0.0001, handieAudioContext.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.12, handieAudioContext.currentTime + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, handieAudioContext.currentTime + 0.18);
    oscillator.connect(gain).connect(handieAudioContext.destination); oscillator.start(); oscillator.stop(handieAudioContext.currentTime + 0.2);
  } catch {}
}
function handieSoundEnabled() { return localStorage.getItem(HANDIE_SOUND_KEY) === '1'; }
function handieSeen() { try { return JSON.parse(localStorage.getItem(HANDIE_SEEN_KEY) || '{}'); } catch { return {}; } }
function markHandieSeen(sessionId, rows) {
  const seen = handieSeen();
  seen[sessionId] = rows.reduce((latest, item) => Math.max(latest, new Date(item.created_at || 0).getTime()), 0);
  localStorage.setItem(HANDIE_SEEN_KEY, JSON.stringify(seen));
}
function notifyNewHandie(sessionId, driver, row) {
  if (!row || row.sender_role !== 'driver' || !('Notification' in window) || Notification.permission !== 'granted') return;
  const notified = JSON.parse(localStorage.getItem(HANDIE_NOTIFIED_KEY) || '{}');
  const key = `${sessionId}:${row.id}`;
  if (notified[key]) return;
  notified[key] = Date.now();
  localStorage.setItem(HANDIE_NOTIFIED_KEY, JSON.stringify(notified));
  if (handieSoundEnabled()) playHandieAlertSound();
  new Notification(`Mensaje de ${driver}`, { body: row.body || 'Audio del handie', tag: key });
}
function renderHandieWindow(sessionId, rows) {
  const root = document.getElementById('base-handie-windows');
  const driver = firstNameOnly(rows[0]?.driver_name) || `Chofer ${rows[0]?.driver_user_id || ''}`;
  const transcript = rows.slice().reverse().map(item => {
    const mine = item.sender_role === 'base';
    const speaker = item.sender_role === 'assistant' ? 'Livi' : mine ? 'Base' : crmEscape(driver);
    const audio = typeof item.media_data === 'string' && item.media_data.startsWith('data:audio/') ? `<audio controls preload="metadata" src="${item.media_data}"></audio>` : crmEscape(item.body || 'Audio del handie');
    return `<article class="base-driver-message ${mine ? 'is-base' : item.sender_role === 'assistant' ? 'is-livi' : 'is-driver'}"><small>${speaker} · ${crmEscape(item.created_at || '')}</small><p>${audio}</p></article>`;
  }).join('');
  root.querySelectorAll('.base-driver-window').forEach(node => { if (node.dataset.sessionId !== sessionId) node.remove(); });
  root.insertAdjacentHTML('beforeend', `<section class="base-driver-window" data-session-id="${crmEscape(sessionId)}"><header><strong>${crmEscape(driver)}</strong><button type="button" class="base-driver-window-close" aria-label="Cerrar ventana">×</button></header><div class="base-driver-transcript">${transcript || '<p class="empty-state">Todavía no hay mensajes.</p>'}</div></section>`);
  root.querySelector(`[data-session-id="${CSS.escape(sessionId)}"] .base-driver-window-close`).addEventListener('click', event => event.currentTarget.closest('.base-driver-window').remove());
}

async function loadBaseHandie() {
  const status = document.getElementById('base-handie-status');
  const list = document.getElementById('base-handie-list');
  const windows = document.getElementById('base-handie-windows');
  try {
    const response = await fetch(HASH_CLOUD_URL + '/mobility/base/messages', { headers: { Authorization: 'Bearer ' + getToken() }, cache: 'no-store' });
    if (!response.ok) throw Error(response.status === 401 ? 'Sesión vencida. Volvé a iniciar sesión.' : `No se pudo cargar la bandeja (${response.status})`);
    const items = await response.json();
    const groups = new Map();
    items.forEach(item => {
      const key = item.session_id || 'base';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(item);
    });
    const cutoff = Date.now() - 12 * 60 * 60 * 1000;
    const active = [...groups.entries()].filter(([, rows]) => new Date(rows[0]?.created_at || 0).getTime() >= cutoff && rows[0]?.session_id);
    const archived = [...groups.entries()].filter(([key, rows]) => key === 'base' || new Date(rows[0]?.created_at || 0).getTime() < cutoff || !rows[0]?.session_id);
    const seen = handieSeen();
    windows.innerHTML = active.map(([sessionId, rows]) => {
      const driver = firstNameOnly(rows[0].driver_name) || `Chofer ${rows[0].driver_user_id || ''}`;
      const last = rows[0];
      const unread = rows.filter(item => item.sender_role === 'driver' && new Date(item.created_at || 0).getTime() > (seen[sessionId] || 0)).length;
      notifyNewHandie(sessionId, driver, last);
      return `<button type="button" class="base-driver-bubble ${unread ? 'has-unread' : ''}" data-session-id="${crmEscape(sessionId)}" title="Abrir conversación con ${crmEscape(driver)}"><span class="base-driver-avatar">${crmEscape(driver.slice(0, 1).toUpperCase())}</span><span><strong>${crmEscape(driver)}${unread ? ` <em class="base-driver-unread">${unread}</em>` : ''}</strong><small>${crmEscape(last.body || 'Audio del handie')}</small></span></button>`;
    }).join('');
    list.innerHTML = `<section class="base-archive"><header><strong>Base Barrajandi</strong><small>Historial de más de 12 horas</small></header>${archived.flatMap(([, rows]) => rows).map(item => {
      const safeAudio = typeof item.media_data === 'string' && item.media_data.startsWith('data:audio/') && /^[A-Za-z0-9+/=]+$/.test(item.media_data.split(',')[1] || '') ? item.media_data : '';
      const driver = firstNameOnly(item.driver_name) || (item.sender_role === 'driver' ? `Chofer ${item.driver_user_id || ''}` : item.sender_role === 'assistant' ? 'Livi' : 'Base');
      return `<article class="base-handie-item"><header><strong>${crmEscape(driver)}</strong><small>${crmEscape(item.created_at || '')}</small></header><p>${safeAudio ? `<audio controls preload="metadata" src="${safeAudio}"></audio>` : crmEscape(item.body)}</p></article>`;
    }).join('') || '<p>No hay mensajes archivados.</p>'}</section>`;
    windows.querySelectorAll('[data-session-id]').forEach(button => button.addEventListener('click', () => {
      document.getElementById('base-handie-session').value = button.dataset.sessionId;
      const rows = groups.get(button.dataset.sessionId) || [];
      markHandieSeen(button.dataset.sessionId, rows);
      renderHandieWindow(button.dataset.sessionId, rows);
      button.classList.remove('has-unread');
      button.querySelector('.base-driver-unread')?.remove();
      document.getElementById('base-handie-input').placeholder = `Responder a ${button.querySelector('strong')?.textContent || 'chofer'}…`;
      document.querySelectorAll('.base-driver-bubble').forEach(node => node.classList.toggle('is-selected', node === button));
      document.getElementById('base-handie-input').focus();
    }));
    status.textContent = active.length ? `${active.length} conversación${active.length === 1 ? '' : 'es'} activa${active.length === 1 ? '' : 's'}.` : 'No hay conversaciones activas en las últimas 12 horas.';
  } catch (error) {
    status.textContent = error.message === 'Failed to fetch' ? 'No se pudo conectar con Livre Cloud. Revisá la conexión o recargá la sesión.' : error.message;
  }
}
function showPassengerChat() {
  setChatWorkspaceVisible(false);
  document.getElementById('travel-form-view').hidden = true;
  document.getElementById('travel-history-view').hidden = true;
  document.getElementById('crm-dashboard').hidden = false;
  document.getElementById('crm-cards').hidden = true;
  ['driver-management-view', 'vehicle-management-view', 'owner-management-view', 'agency-commissions-view', 'tariff-view', 'travel-management-view', 'operational-view', 'map-view', 'base-handie-view', 'passenger-chat-view'].forEach(id => { const node = document.getElementById(id); if (node) node.hidden = true; });
  document.getElementById('passenger-chat-view').hidden = false;
  document.getElementById('active-front-name').textContent = 'Conversaciones';
  document.getElementById('active-front-description').textContent = 'Chats de los viajes con pasajeros y conductores.';
  document.getElementById('active-front-name').hidden = false;
  document.getElementById('active-front-description').hidden = false;
  document.querySelector('.crm-toolbar').hidden = true;
  loadPassengerChat();
}
const PASSENGER_CHAT_PAGE_SIZE = 10;
let passengerChatGroups = [];
let passengerChatPage = 1;
let passengerChatQuery = '';
function passengerChatMatches(rows, query) {
  if (!query) return true;
  const haystack = rows.map(item => [item.passenger_key, item.trip_id, item.trip_status, item.origen, item.destino, item.body, item.driver_name].join(' ')).join(' ').toLowerCase();
  return query.split(/\s+/).every(term => haystack.includes(term));
}
function renderPassengerChatPage() {
  const list = document.getElementById('passenger-chat-list');
  const status = document.getElementById('passenger-chat-status');
  const pager = document.getElementById('passenger-chat-pager');
  const filtered = passengerChatGroups.filter(rows => passengerChatMatches(rows, passengerChatQuery));
  const pages = Math.max(1, Math.ceil(filtered.length / PASSENGER_CHAT_PAGE_SIZE));
  passengerChatPage = Math.min(Math.max(1, passengerChatPage), pages);
  const from = (passengerChatPage - 1) * PASSENGER_CHAT_PAGE_SIZE;
  const visible = filtered.slice(from, from + PASSENGER_CHAT_PAGE_SIZE);
  list.innerHTML = visible.map(rows => {
    const first = rows[rows.length - 1];
    const passenger = first.passenger_key || 'Pasajero sin teléfono';
    const messages = rows.slice().reverse().map(item => `<article class="passenger-chat-message ${item.sender_role === 'passenger' ? 'is-passenger' : 'is-other'}"><small>${crmEscape(item.sender_role === 'passenger' ? passenger : (firstNameOnly(item.driver_name) || item.sender_role))} · ${crmEscape(item.created_at || '')}</small><p>${crmEscape(item.body || 'Audio sin transcripción')}</p></article>`).join('');
    return `<section class="passenger-chat-card"><header><div><strong>Viaje #${crmEscape(String(first.trip_id))}</strong><small>${crmEscape(passenger)} · ${crmEscape(first.trip_status || '')}</small></div><span>${crmEscape(first.origen || '—')} → ${crmEscape(first.destino || '—')}</span></header><div class="passenger-chat-transcript">${messages}</div></section>`;
  }).join('') || '<p class="empty-state">No hay conversaciones de pasajeros.</p>';
  pager.innerHTML = filtered.length > PASSENGER_CHAT_PAGE_SIZE
    ? `<button type="button" id="passenger-chat-prev" ${passengerChatPage <= 1 ? 'disabled' : ''}>Anterior</button><span>Página ${passengerChatPage} de ${pages}</span><button type="button" id="passenger-chat-next" ${passengerChatPage >= pages ? 'disabled' : ''}>Siguiente</button>`
    : '';
  const total = filtered.length;
  status.textContent = `${total} conversación${total === 1 ? '' : 'es'} encontrada${total === 1 ? '' : 's'}. Solo lectura.`;
}
async function loadPassengerChat() {
  const status = document.getElementById('passenger-chat-status');
  try {
    const response = await fetch(HASH_CLOUD_URL + '/mobility/crm/passenger-messages', { headers: { Authorization: 'Bearer ' + getToken() }, cache: 'no-store' });
    if (!response.ok) throw Error(response.status === 401 ? 'Sesión vencida. Volvé a iniciar sesión.' : `No se pudo cargar la bandeja (${response.status})`);
    const items = await response.json();
    const groups = new Map();
    items.forEach(item => { const key = String(item.trip_id); if (!groups.has(key)) groups.set(key, []); groups.get(key).push(item); });
    passengerChatGroups = [...groups.values()];
    renderPassengerChatPage();
  } catch (error) { status.textContent = error.message === 'Failed to fetch' ? 'No se pudo conectar con Livre Cloud.' : error.message; }
}
document.addEventListener('click', event => {
  if (event.target.closest('#travel-conversations-button')) { showPassengerChat(); return; }
  if (event.target.closest('#passenger-chat-prev')) { passengerChatPage -= 1; renderPassengerChatPage(); }
  if (event.target.closest('#passenger-chat-next')) { passengerChatPage += 1; renderPassengerChatPage(); }
});
document.addEventListener('input', event => {
  if (event.target && event.target.id === 'passenger-chat-search') {
    passengerChatQuery = event.target.value.trim().toLowerCase();
    passengerChatPage = 1;
    renderPassengerChatPage();
  }
});
function showBaseHandie() {
  setChatWorkspaceVisible(false);
  document.getElementById('travel-form-view').hidden = true;
  document.getElementById('travel-history-view').hidden = true;
  document.getElementById('crm-dashboard').hidden = false;
  document.getElementById('crm-cards').hidden = true;
  document.getElementById('driver-management-view').hidden = true;
  document.getElementById('vehicle-management-view').hidden = true;
  document.getElementById('owner-management-view').hidden = true;
  document.getElementById('agency-commissions-view').hidden = true;
  document.getElementById('passenger-chat-view').hidden = true;
  document.getElementById('tariff-view').hidden = true;
  document.getElementById('travel-management-view').hidden = true;
  document.getElementById('operational-view').hidden = true;
  document.getElementById('map-view').hidden = true;
  document.getElementById('base-handie-view').hidden = false;
  document.getElementById('passenger-chat-view').hidden = true;
  document.getElementById('active-front-name').textContent = 'Base / Handie';
  document.getElementById('active-front-description').textContent = 'Mensajes y audios de conductores';
  document.getElementById('active-front-name').hidden = false;
  document.getElementById('active-front-description').hidden = false;
  document.querySelector('.crm-toolbar').hidden = true;
  loadBaseHandie();
}

document.addEventListener('DOMContentLoaded', () => {

  initThemeToggle();
  const mobileActions = document.querySelector('#sidebar .mobile-sidebar-actions');
  if (mobileActions && mobileActions.dataset.bound !== '1') {
    mobileActions.dataset.bound = '1';
    const relocateQuickActions = () => {
      const desktop = window.matchMedia('(min-width: 901px)').matches;
      const target = desktop ? document.getElementById('main-header') : document.getElementById('sidebar');
      if (!target || mobileActions.parentElement === target) return;
      mobileActions.classList.toggle('desktop-quick-actions', desktop);
      mobileActions.hidden = false;
      mobileActions.style.setProperty('display', desktop ? 'grid' : 'grid', 'important');
      mobileActions.style.setProperty('grid-template-columns', desktop ? 'auto auto auto' : '1fr 1fr', 'important');
      mobileActions.style.setProperty('gap', desktop ? '8px' : '6px', 'important');
      mobileActions.style.setProperty('width', desktop ? 'max-content' : '100%', 'important');
      mobileActions.style.setProperty('margin', desktop ? '0 0 0 auto' : '8px 0 12px', 'important');
      [...mobileActions.querySelectorAll('button')].forEach((button, index) => {
        button.style.setProperty('width', desktop ? 'auto' : '100%', 'important');
        button.style.setProperty('min-height', desktop ? '38px' : '40px', 'important');
        button.style.setProperty('padding', desktop ? '0 16px' : '8px 6px', 'important');
        // Colores y tipografía de estos botones: css/ui-refresh.css.
        button.style.setProperty('grid-column', desktop || index > 0 ? 'auto' : '1 / -1', 'important');
      });
      mobileActions.setAttribute('aria-label', 'Acciones rápidas');
      target.insertBefore(mobileActions, desktop ? target.querySelector('.header-actions') : target.querySelector('#main-navigation'));
    };
    relocateQuickActions();
    window.matchMedia('(min-width: 901px)').addEventListener('change', relocateQuickActions);
    window.addEventListener('resize', relocateQuickActions);
    setTimeout(relocateQuickActions, 100);
    mobileActions.querySelector('.mobile-dashboard-refresh-btn')?.addEventListener('click', () => window.location.reload());
    mobileActions.querySelector('.mobile-travel-history-btn')?.addEventListener('click', () => {
      try { showTravelHistory(); } catch (_) {
        document.getElementById('travel-form-view')?.setAttribute('hidden', '');
        document.getElementById('crm-dashboard')?.setAttribute('hidden', '');
        document.getElementById('travel-history-view')?.removeAttribute('hidden');
      }
      document.getElementById('sidebar')?.classList.remove('sidebar--open');
    });
    mobileActions.querySelector('.mobile-theme-toggle')?.addEventListener('click', () => {
      const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      localStorage.setItem('livre_theme', next);
      document.documentElement.dataset.theme = next;
      document.documentElement.style.colorScheme = next;
      document.getElementById('theme-toggle')?.setAttribute('aria-pressed', String(next === 'dark'));
    });
  }
  const savedFont = localStorage.getItem('hash_font_size') || '16';
  applyUiScale(savedFont);
  document.querySelectorAll('#main-navigation .main-nav-item').forEach(btn => {
    btn.addEventListener('click', event => {
      document.querySelectorAll('#main-navigation .main-nav-item').forEach(item => item.classList.remove('main-nav-item--active'));
      btn.classList.add('main-nav-item--active');
      const view = btn.dataset.view;
      event.preventDefault();
      if (view === 'control') {
        showCrm('control');
      } else if (view === 'map-view') {
        showMapViewer();
      } else if (view === 'livi') {
        showChat();
        document.getElementById('active-front-name').textContent = 'LIVI IA';
        document.getElementById('active-front-description').textContent = 'Asistente inteligente del dashboard.';
        document.getElementById('livi-floating-panel')?.setAttribute('hidden', '');
        document.getElementById('livi-floating-panel')?.classList.remove('is-open');
      } else if (view === 'travels' || view === 'drivers' || view === 'vehicles' || view === 'passengers') {
        showCrm(view);
      } else if (view === 'agency-commissions') {
        showAgencyCommissions();
      } else if (view === 'passenger-chat') {
        showPassengerChat();
      } else if (view === 'tariff') {
        showTariff();
      } else if (view === 'vehicle-owners') {
        showVehicleOwnerManagement();
      } else if (view === 'review') {
        showReview();
      } else if (view === 'crear-viaje') {
        showTravelForm();
      } else {
        showChat();
      }
      closeSidebar();
      event.stopPropagation();
    });
  });
  document.getElementById('crm-back')?.addEventListener('click', showChat);
  document.getElementById('travel-history-btn')?.addEventListener('click', showTravelHistory);
  document.getElementById('trip-timeline-close')?.addEventListener('click', () => { document.getElementById('trip-timeline-modal').hidden = true; });
  document.getElementById('history-apply')?.addEventListener('click', loadTravelHistory);
  document.getElementById('history-refresh')?.addEventListener('click', loadTravelHistory);
  ['history-date-from', 'history-date-to'].forEach(id => document.getElementById(id).addEventListener('change', updateTravelHistoryDateConstraints));
  document.getElementById('history-state')?.addEventListener('change', loadTravelHistory);
  document.getElementById('history-search')?.addEventListener('keydown', event => { if (event.key === 'Enter') loadTravelHistory(); });

  document.getElementById('base-handie-refresh')?.addEventListener('click', loadBaseHandie);
  document.getElementById('passenger-chat-refresh')?.addEventListener('click', loadPassengerChat);
  document.getElementById('base-handie-notifications')?.addEventListener('click', async event => {
    if (!('Notification' in window)) { event.currentTarget.textContent = 'Avisos no disponibles'; return; }
    const permission = await Notification.requestPermission();
    if (permission === 'granted') { localStorage.setItem(HANDIE_SOUND_KEY, '1'); playHandieAlertSound(); }
    event.currentTarget.textContent = permission === 'granted' ? 'Avisos activos' : 'Avisos bloqueados';
  });
  document.getElementById('base-handie-form')?.addEventListener('submit', async event => {
    event.preventDefault();
    const input = document.getElementById('base-handie-input');
    const sessionId = document.getElementById('base-handie-session').value;
    const body = input.value.trim();
    if (!body) return;
    if (!sessionId) { document.getElementById('base-handie-status').textContent = 'Elegí primero la ventana del chofer al que querés responder.'; return; }
    try {
      const response = await fetch(HASH_CLOUD_URL + '/mobility/base/messages', { method: 'POST', headers: { Authorization: 'Bearer ' + getToken(), 'Content-Type': 'application/json' }, body: JSON.stringify({ body, session_id: sessionId, client_message_id: crypto.randomUUID?.() || `${Date.now()}-${Math.random()}` }) });
      if (!response.ok) throw Error('No hay un handie abierto');
      input.value = ''; await loadBaseHandie();
    } catch (error) { document.getElementById('base-handie-status').textContent = error.message; }
  });
  document.getElementById('driver-new-button')?.addEventListener('click', openNewDriverModal);
  document.getElementById('owner-new-button')?.addEventListener('click', () => openOwnerModal());
  document.getElementById('new-owner-form')?.addEventListener('submit', saveVehicleOwner);
  document.getElementById('client-new-button')?.addEventListener('click', openNewClientModal);
  document.getElementById('new-client-form')?.addEventListener('submit', createManagedClient);
  document.getElementById('new-client-cancel')?.addEventListener('click', closeNewClientModal);
  document.getElementById('new-client-close')?.addEventListener('click', closeNewClientModal);
  document.getElementById('new-client-modal')?.addEventListener('click', event => { if (event.target.id === 'new-client-modal') closeNewClientModal(); });
  document.getElementById('new-owner-cancel')?.addEventListener('click', closeOwnerModal);
  document.getElementById('new-owner-close')?.addEventListener('click', closeOwnerModal);
  document.getElementById('new-owner-modal')?.addEventListener('click', event => { if (event.target.id === 'new-owner-modal') closeOwnerModal(); });
  document.getElementById('new-owner-email-confirm')?.addEventListener('click', event => confirmManagedEmail('new-owner-email', 'VEHICLEOWNER', 'new-owner-status', event.currentTarget));
  document.getElementById('owner-management-search')?.addEventListener('input', () => { ownerPage = 1; clearTimeout(crmSearchTimer); crmSearchTimer = setTimeout(loadVehicleOwners, 350); });
  document.getElementById('crm-refresh')?.addEventListener('click', () => {
    if (crmMode === 'map' || !document.getElementById('map-view').hidden) return loadMapViewer();
    if (!document.getElementById('owner-management-view').hidden) return loadVehicleOwners();
    if (!document.getElementById('agency-commissions-view').hidden) return loadAgencyCommissions();
    if (!document.getElementById('tariff-view').hidden) return loadTariff();
    return loadCrmData();
  });
  document.getElementById('agency-commissions-apply')?.addEventListener('click', loadAgencyCommissions);
  document.getElementById('agency-commissions-settle')?.addEventListener('click', settleAgencyCommissions);
  document.getElementById('tariff-form')?.addEventListener('submit', saveTariff);
  ['operational-driver-search'].forEach(id => {
    const control = document.getElementById(id);
    if (control) control.addEventListener('input', () => { if (operationalSnapshot) renderOperationalDashboard(operationalSnapshot); });
  });
  document.getElementById('dashboard-refresh-btn')?.addEventListener('click', () => window.location.reload());
  document.getElementById('sidebar-settings')?.addEventListener('click', () => document.getElementById('settings-modal').removeAttribute('hidden'));
  document.getElementById('sidebar-logout')?.addEventListener('click', logout);
  document.getElementById('travel-create-form')?.addEventListener('submit', createTravelFromForm);
  document.getElementById('travel-cancel-button')?.addEventListener('click', cancelCreatedTravel);
  document.getElementById('travel-programmed')?.addEventListener('change', toggleTravelSchedule);
  document.getElementById('travel-origin')?.addEventListener('input', event => { delete event.target.dataset.fullAddress; geocodePoints.origin = null; refreshTravelMap('origin'); loadTravelSuggestions('origin', event.target.value); });
  document.getElementById('travel-origin')?.addEventListener('change', () => applyTravelSuggestion('origin'));
  document.getElementById('travel-destination')?.addEventListener('input', event => { delete event.target.dataset.fullAddress; geocodePoints.destination = null; refreshTravelMap('destination'); loadTravelSuggestions('destination', event.target.value); });
  document.getElementById('travel-destination')?.addEventListener('change', () => applyTravelSuggestion('destination'));
  document.getElementById('vehicle-photo-close')?.addEventListener('click', closeVehiclePhoto);
  document.getElementById('vehicle-photo-modal')?.addEventListener('click', event => {
    if (event.target.id === 'vehicle-photo-modal') closeVehiclePhoto();
  });
  document.getElementById('crm-resource')?.addEventListener('change', () => {
    crmOffset = 0;
    const resource = document.getElementById('crm-resource').value;
    travelStateFilter = resource === 'travels' ? TRAVEL_STATE_FILTERS[0] : '';
    if (resource === 'travels') {
      document.querySelectorAll('#travel-management-view .travel-status-tabs button').forEach((button, index) => {
        button.classList.toggle('active', index === 0);
        button.setAttribute('aria-selected', index === 0 ? 'true' : 'false');
      });
      document.getElementById('travel-management-table')?.replaceChildren();
    }
    document.getElementById('client-new-button').hidden = resource !== 'passengers';
    loadCrmData();
  });
  const reloadFromStart = () => {
    clearTimeout(crmSearchTimer);
    crmOffset = 0;
    crmSearchTimer = setTimeout(loadCrmData, 350);
  };
  document.getElementById('crm-search')?.addEventListener('input', reloadFromStart);
  document.getElementById('travel-management-search')?.addEventListener('input', reloadFromStart);
  document.getElementById('travel-management-date-from')?.addEventListener('change', reloadFromStart);
  document.getElementById('travel-management-date')?.addEventListener('change', reloadFromStart);
  openDatePickerOnClick(document.getElementById('travel-management-date-from'));
  openDatePickerOnClick(document.getElementById('travel-management-date'));
  document.getElementById('vehicle-management-search')?.addEventListener('input', reloadFromStart);
  document.querySelector('.vehicle-new-button').addEventListener('click', openNewVehicleModal);
  document.getElementById('new-vehicle-cancel')?.addEventListener('click', closeNewVehicleModal);
  document.getElementById('new-vehicle-close')?.addEventListener('click', closeNewVehicleModal);
  document.getElementById('new-vehicle-modal')?.addEventListener('click', event => { if (event.target.id === 'new-vehicle-modal') closeNewVehicleModal(); });
  document.getElementById('new-vehicle-submit')?.addEventListener('click', createManagedVehicle);
  document.getElementById('new-driver-form')?.addEventListener('submit', createManagedDriver);
  document.getElementById('new-driver-cancel')?.addEventListener('click', closeNewDriverModal);
  document.getElementById('new-driver-close')?.addEventListener('click', closeNewDriverModal);
  document.getElementById('new-driver-modal')?.addEventListener('click', event => { if (event.target.id === 'new-driver-modal') closeNewDriverModal(); });
  document.getElementById('new-driver-email-confirm')?.addEventListener('click', event => confirmManagedEmail('new-driver-email', 'DRIVER', 'new-driver-status', event.currentTarget));
  document.querySelectorAll('#travel-management-view .travel-status-tabs button').forEach((button, index) => {
    button.addEventListener('click', () => {
      travelStateFilter = TRAVEL_STATE_FILTERS[index] || '';
      crmOffset = 0;
      syncTravelDateFromFilter();
      document.querySelectorAll('#travel-management-view .travel-status-tabs button').forEach(item => {
        item.classList.toggle('active', item === button);
        item.setAttribute('aria-selected', item === button ? 'true' : 'false');
      });
      loadCrmData();
    });
  });
  document.querySelectorAll('#travel-management-view .travel-status-tabs button').forEach((button, index) => {
    button.setAttribute('role', 'tab');
    button.setAttribute('aria-selected', index === 0 ? 'true' : 'false');
  });
  syncTravelDateFromFilter();
  resetTravelDateFilterToToday();
  checkAuth();
  bindCrmLifecycleRefresh();
  setInterval(() => {
    if (document.visibilityState === 'visible') void refreshVisibleCrm();
    const handieVisible = crmMode === 'base-handie';
    if (handieVisible && document.visibilityState === 'visible') loadBaseHandie();
  }, 20000);
});

// ── Red Neural ────────────────────────────────────────────────────────────────
(function () {
  const LIME = "#b4ff00";

  // Datos por defecto — se reemplazarán con datos del back
  const DEFAULT_NODES = [
    { id: "cerebro",          label: "Cerebro",          main: true },
    { id: "salud",            label: "Salud" },
    { id: "proyectos",        label: "Proyectos" },
    { id: "disciplina",       label: "Disciplina" },
    { id: "vulnerabilidades", label: "Vulnerabilidades" },
    { id: "vinculos",         label: "Vínculos" },
    { id: "mente",            label: "Mente" },
  ];
  const DEFAULT_EDGES = [
    ["cerebro","salud"],["cerebro","proyectos"],["cerebro","disciplina"],
    ["cerebro","vulnerabilidades"],["cerebro","vinculos"],["cerebro","mente"],
    ["salud","mente"],["salud","disciplina"],
    ["mente","vulnerabilidades"],["mente","disciplina"],
    ["proyectos","disciplina"],["proyectos","salud"],
    ["vinculos","vulnerabilidades"],
  ];

  let nodes = [], edges = [], raf = null;

  function initPhysics(nodeData, edgeData, W, H) {
    const cx = W / 2, cy = H / 2;
    const R = Math.min(W, H) * 0.28;
    const outerNodes = nodeData.filter(n => !n.main && !n.sub);
    const subNodes = nodeData.filter(n => n.sub);

    nodes = nodeData.map((n) => {
      if (n.main) return { ...n, x: cx, y: cy, vx: 0, vy: 0, r: 36, pinned: true };
      if (n.sub) {
        const subIdx = subNodes.indexOf(n);
        const subTotal = subNodes.length;
        const subAngle = (subIdx / subTotal) * Math.PI * 2 - Math.PI / 2;
        const subR = R * 2.1;
        const words2 = n.label.split(" ");
        const longest2 = Math.max(...words2.map(w => w.length));
        const dynR = words2.length > 1 ? Math.max(14, longest2 * 2.8) : Math.max(12, n.label.length * 2.4);
        return {
          ...n,
          x: cx + subR * Math.cos(subAngle) + (Math.random() - 0.5) * 15,
          y: cy + subR * Math.sin(subAngle) + (Math.random() - 0.5) * 15,
          vx: 0, vy: 0, r: dynR, pinned: false
        };
      }
      const idx = outerNodes.indexOf(n);
      const angle = (idx / outerNodes.length) * Math.PI * 2 - Math.PI / 2;
      return {
        ...n,
        x: cx + R * Math.cos(angle) + (Math.random() - 0.5) * 10,
        y: cy + R * Math.sin(angle) + (Math.random() - 0.5) * 10,
        vx: 0, vy: 0, r: 26, pinned: false
      };
    });
    edges = edgeData;
  }

  let mouse = { x: -1000, y: -1000 };

  function stepPhysics(W, H) {
    const cx = W / 2, cy = H / 2;
    const SPRING = 0.012, DAMP = 0.82;

    // Repulsión entre nodos
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i], b = nodes[j];
        if (a.pinned && b.pinned) continue;
        const dx = b.x - a.x, dy = b.y - a.y;
        const dist = Math.sqrt(dx*dx + dy*dy) || 1;
        const isSubPair = a.sub || b.sub;
        const force = (isSubPair ? 1800 : 4500) / (dist * dist);
        const fx = (dx / dist) * force, fy = (dy / dist) * force;
        if (!a.pinned) { a.vx -= fx; a.vy -= fy; }
        if (!b.pinned) { b.vx += fx; b.vy += fy; }
      }
    }

    // Atracción por aristas
    edges.forEach(([aid, bid]) => {
      const a = nodes.find(n => n.id === aid);
      const b = nodes.find(n => n.id === bid);
      if (!a || !b) return;
      const dx = b.x - a.x, dy = b.y - a.y;
      const dist = Math.sqrt(dx*dx + dy*dy) || 1;
      const isSub = (a.sub || b.sub);
      const target = a.main || b.main ? (b.sub || a.sub ? 120 : 85) : isSub ? 55 : 65;
      const force = (dist - target) * SPRING;
      const fx = (dx / dist) * force, fy = (dy / dist) * force;
      if (!a.pinned) { a.vx += fx; a.vy += fy; }
      if (!b.pinned) { b.vx -= fx; b.vy -= fy; }
    });

    nodes.forEach(n => {
      if (n.pinned) return;

      // Mouse repel — igual que METHOD
      const mdx = n.x - mouse.x, mdy = n.y - mouse.y;
      const md = Math.sqrt(mdx*mdx + mdy*mdy);
      if (md < 220 && md > 30) {
        const force = (220 - md) / 220 * 5.0;
        n.vx += (mdx / md) * force;
        n.vy += (mdy / md) * force;
      } else if (md <= 30 && md > 0) {
        n.vx += (mdx / md) * 2.0;
        n.vy += (mdy / md) * 2.0;
      }

      const gravityStrength = n.sub ? 0.004 : 0.006;
      n.vx += (cx - n.x) * gravityStrength;
      n.vy += (cy - n.y) * gravityStrength;

      n.vx *= DAMP; n.vy *= DAMP;
      n.x += n.vx; n.y += n.vy;

      // Rebote suave en bordes
      if (n.x < n.r + 4)     { n.x = n.r + 4;     n.vx *= -0.4; }
      if (n.x > W - n.r - 4) { n.x = W - n.r - 4; n.vx *= -0.4; }
      if (n.y < n.r + 4)     { n.y = n.r + 4;     n.vy *= -0.4; }
      if (n.y > H - n.r - 4) { n.y = H - n.r - 4; n.vy *= -0.4; }
    });
  }

  function drawFrame(ctx, W, H) {
    ctx.clearRect(0, 0, W, H);

    // Aristas
    edges.forEach(([aid, bid]) => {
      const a = nodes.find(n => n.id === aid);
      const b = nodes.find(n => n.id === bid);
      if (!a || !b) return;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      const isCentral = a.main || b.main;
      ctx.strokeStyle = isCentral ? "rgba(180,255,0,0.3)" : "rgba(180,255,0,0.1)";
      ctx.lineWidth = isCentral ? 1.5 : 1;
      ctx.stroke();
    });

    // Nodos
    nodes.forEach(n => {
      // Glow
      const grd = ctx.createRadialGradient(n.x, n.y, 0, n.x, n.y, n.r * 2.2);
      grd.addColorStop(0, n.main ? "rgba(180,255,0,0.2)" : "rgba(180,255,0,0.08)");
      grd.addColorStop(1, "transparent");
      ctx.beginPath();
      ctx.arc(n.x, n.y, n.r * 2.2, 0, Math.PI * 2);
      ctx.fillStyle = grd;
      ctx.fill();

      // Círculo
      ctx.beginPath();
      ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
      ctx.fillStyle = n.main ? "rgba(180,255,0,0.13)" : "#0e0e0e";
      ctx.strokeStyle = LIME;
      ctx.lineWidth = n.main ? 2 : 1;
      ctx.fill();
      ctx.stroke();

      // Label
      ctx.fillStyle = LIME;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const words = n.label.split(" ");
      if (words.length > 1 && !n.main) {
        const longest = Math.max(...words.map(w => w.length));
        const fs = longest > 6 ? 7 : 8;
        ctx.font = `500 ${fs}px Inter, sans-serif`;
        ctx.fillText(words[0], n.x, n.y - 5);
        ctx.fillText(words.slice(1).join(" "), n.x, n.y + 6);
      } else {
        const fs = n.main ? 11 : n.label.length > 7 ? 8 : 9.5;
        ctx.font = `${n.main ? 600 : 500} ${fs}px Inter, sans-serif`;
        ctx.fillText(n.label, n.x, n.y);
      }
    });
  }

  function stopLoop() {
    if (raf) { cancelAnimationFrame(raf); raf = null; }
  }

  async function openGraph(canvas) {
    canvas.width  = canvas.offsetWidth;
    canvas.height = canvas.offsetHeight;

    // Mostrar nodos default mientras carga
    initPhysics(DEFAULT_NODES, DEFAULT_EDGES, canvas.width, canvas.height);
    startLoop(canvas);

    // Pedir grafo al back
    try {
      const token = getToken();
      const res = await fetch(HASH_CLOUD_URL + "/memory/graph", {
        headers: { "Authorization": "Bearer " + token }
      });
      if (!res.ok) return;
      const data = await res.json();
      if (!data.nodes || data.nodes.length === 0) return;

      // Convertir formato del back al formato interno
      const newNodes = data.nodes.map(n => ({
        id: n.id,
        label: n.label,
        main: !!n.main,
        sub: !!n.sub,
      }));
      const newEdges = data.edges.map(e => [e.from, e.to]);

      stopLoop();
      initPhysics(newNodes, newEdges, canvas.width, canvas.height);
      startLoop(canvas);
    } catch (e) {
      // Si falla el back, dejamos los nodos default
      console.warn("No se pudo cargar el grafo:", e);
    }
  }

  let hoveredNode = null;

  function getNodeAt(canvas, mx, my) {
    const rect = canvas.getBoundingClientRect();
    const x = mx - rect.left, y = my - rect.top;
    return nodes.find(n => Math.hypot(n.x - x, n.y - y) < n.r + 8) || null;
  }

  function drawFrameWithHover(ctx, W, H) {
    ctx.clearRect(0, 0, W, H);

    edges.forEach(([aid, bid]) => {
      const a = nodes.find(n => n.id === aid);
      const b = nodes.find(n => n.id === bid);
      if (!a || !b) return;
      const isHovered = hoveredNode && (hoveredNode.id === aid || hoveredNode.id === bid);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      const isCentral = a.main || b.main;
      ctx.strokeStyle = isHovered
        ? "rgba(180,255,0,0.7)"
        : isCentral ? "rgba(180,255,0,0.3)" : "rgba(180,255,0,0.1)";
      ctx.lineWidth = isHovered ? 2 : isCentral ? 1.5 : 1;
      ctx.stroke();
    });

    nodes.forEach(n => {
      const isHov = hoveredNode && hoveredNode.id === n.id;
      const scale = isHov ? 1.25 : 1;
      const r = n.r * scale;

      const grd = ctx.createRadialGradient(n.x, n.y, 0, n.x, n.y, r * 2.4);
      grd.addColorStop(0, isHov ? "rgba(180,255,0,0.4)" : n.main ? "rgba(180,255,0,0.2)" : "rgba(180,255,0,0.08)");
      grd.addColorStop(1, "transparent");
      ctx.beginPath();
      ctx.arc(n.x, n.y, r * 2.4, 0, Math.PI * 2);
      ctx.fillStyle = grd;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
      ctx.fillStyle = isHov ? "rgba(180,255,0,0.2)" : n.main ? "rgba(180,255,0,0.13)" : "#0e0e0e";
      ctx.strokeStyle = "#b4ff00";
      ctx.lineWidth = isHov ? 2.5 : n.main ? 2 : 1;
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#b4ff00";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const words = n.label.split(" ");
      if (words.length > 1 && !n.main) {
        const longest = Math.max(...words.map(w => w.length));
        const fs = isHov ? (longest > 6 ? 8 : 9) : (longest > 6 ? 7 : 8);
        ctx.font = `500 ${fs}px Inter, sans-serif`;
        ctx.fillText(words[0], n.x, n.y - 5);
        ctx.fillText(words.slice(1).join(" "), n.x, n.y + 6);
      } else {
        const fs = n.main ? (isHov ? 13 : 11) : isHov ? 10 : n.label.length > 7 ? 8 : 9.5;
        ctx.font = `${n.main ? 600 : 500} ${fs}px Inter, sans-serif`;
        ctx.fillText(n.label, n.x, n.y);
      }
    });
  }

  function startLoop(canvas) {
    const ctx = canvas.getContext("2d");
    function loop() {
      const W = canvas.width, H = canvas.height;
      stepPhysics(W, H);
      drawFrameWithHover(ctx, W, H);
      raf = requestAnimationFrame(loop);
    }
    raf = requestAnimationFrame(loop);
  }

  document.addEventListener("DOMContentLoaded", () => {
    const btn    = document.getElementById("neural-btn");
    const modal  = document.getElementById("neural-modal");
    const close  = document.getElementById("neural-close");
    const canvas = document.getElementById("neural-canvas");
    if (!btn) return;

    btn.addEventListener("click", () => {
      modal.hidden = false;
      requestAnimationFrame(() => openGraph(canvas));
    });
    close.addEventListener("click", () => { modal.hidden = true; stopLoop(); });
    modal.addEventListener("click", e => { if (e.target === modal) { modal.hidden = true; stopLoop(); } });

    canvas.addEventListener("mousemove", e => {
      const rect = canvas.getBoundingClientRect();
      mouse.x = e.clientX - rect.left;
      mouse.y = e.clientY - rect.top;
      hoveredNode = getNodeAt(canvas, e.clientX, e.clientY);
      canvas.style.cursor = hoveredNode ? "pointer" : "default";
    });
    canvas.addEventListener("mouseleave", () => {
      mouse.x = -1000; mouse.y = -1000;
      hoveredNode = null;
      canvas.style.cursor = "default";
    });
    canvas.addEventListener("touchmove", e => {
      e.preventDefault();
      e.stopPropagation();
      const rect = canvas.getBoundingClientRect();
      const t = e.touches[0];
      mouse.x = t.clientX - rect.left;
      mouse.y = t.clientY - rect.top;
      hoveredNode = getNodeAt(canvas, t.clientX, t.clientY);
    }, { passive: false });
    canvas.addEventListener("touchstart", e => {
      e.stopPropagation();
    }, { passive: false });
    canvas.addEventListener("touchend", e => {
      e.stopPropagation();
      mouse.x = -1000; mouse.y = -1000;
      hoveredNode = null;
    });

    window.addEventListener("resize", () => {
      if (!modal.hidden) {
        canvas.width  = canvas.offsetWidth;
        canvas.height = canvas.offsetHeight;
        const c = nodes.find(n => n.main);
        if (c) { c.x = canvas.width/2; c.y = canvas.height/2; }
      }
    });
  });
})();

// ── Chat de voz ────────────────────────────────────────────────────────────

let mediaRecorder = null;
let audioChunks = [];
let isRecording = false;
const LIVI_SPEED_KEY = 'livre_dashboard_livi_speed';
function currentLiviSpeed() { return localStorage.getItem(LIVI_SPEED_KEY) || '1'; }

function initVoiceChat() {
  const speed = document.getElementById('livi-voice-speed');
  if (speed) {
    speed.value = currentLiviSpeed();
    speed.addEventListener('change', async () => {
      localStorage.setItem(LIVI_SPEED_KEY, ['1','1.15','1.2'].includes(speed.value) ? speed.value : '1');
      // La velocidad se fija al abrir la llamada: si hay una llamada activa, se reinicia con la nueva velocidad.
      if (liveLiviConversation) {
        try { await liveLiviConversation.endSession(); } catch (error) { console.error('Livi speed restart end failed:', error); }
        liveLiviConversation = null;
        await toggleLiveLiviCall();
      }
    });
  }
  const btn = document.getElementById('voice-btn');
  if (!btn) return;
  btn.addEventListener('click', () => {
    if (isRecording) stopRecording();
    else startRecording();
  });
}

async function startRecording() {
  const state = document.getElementById('livi-floating-state');
  const setState = text => { if (state) state.textContent = text; };
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Este navegador no permite usar el micrófono.');
    setState('Solicitando micrófono…');
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    audioChunks = [];
    const supportedMime = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'].find(type => MediaRecorder.isTypeSupported?.(type));
    mediaRecorder = supportedMime ? new MediaRecorder(stream, { mimeType: supportedMime }) : new MediaRecorder(stream);
    mediaRecorder.ondataavailable = (e) => { if (e.data.size > 0) audioChunks.push(e.data); };
    mediaRecorder.onstop = () => { stream.getTracks().forEach(t => t.stop()); sendVoiceMessage(); };
    mediaRecorder.start();
    isRecording = true;
    setState('Livi escuchando');
    const btn = document.getElementById('voice-btn');
    const composerBtn = document.getElementById('livi-composer-button');
    if (btn) { btn.textContent = '⏹'; btn.style.color = '#b4ff00'; }
    if (composerBtn) composerBtn.setAttribute('aria-label', 'Detener Livi');
  } catch (error) {
    setState('Micrófono bloqueado');
    setSyncStatus('error', error?.message || 'No se pudo acceder al micrófono.');
    console.error('Livi microphone start failed:', error);
  }
}

function stopRecording() {
  if (mediaRecorder && isRecording) {
    mediaRecorder.stop();
    isRecording = false;
    const btn = document.getElementById('voice-btn');
    const composerBtn = document.getElementById('livi-composer-button');
    if (btn) { btn.textContent = '🎤'; btn.style.color = ''; }
    if (composerBtn) composerBtn.setAttribute('aria-label', 'Hablar con Livi');
  }
}

async function sendVoiceMessage() {
  if (!audioChunks.length) return;
  const mimeType = mediaRecorder?.mimeType || 'audio/webm';
  const extension = mimeType.includes('mp4') ? 'm4a' : 'webm';
  const blob = new Blob(audioChunks, { type: mimeType });
  const formData = new FormData();
  formData.append('audio', blob, `audio.${extension}`);
  if (activeChatId) formData.append('chat_id', activeChatId);

  const tempUser = { id: crypto.randomUUID(), role: 'user', message: '🎤 Procesando...', created_at: new Date().toISOString() };
  const tempHash = { id: crypto.randomUUID(), role: 'hash', message: '', created_at: new Date().toISOString(), loading: true };
  messages = [...messages, tempUser, tempHash];
  renderMessages();
  setSyncStatus('loading', 'Hash está escuchando...');

  try {
    const token = getToken();
    const res = await fetch(HASH_CLOUD_URL + '/chat/voice', {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + token },
      body: formData,
    });
    if (res.status === 401) { setSyncStatus('error', 'Sesión vencida: iniciá sesión nuevamente para usar Livi.'); setState('Livi requiere sesión'); return; }
    if (res.status === 403) { showUpgradeModal(); return; }
    if (!res.ok) throw new Error('Error ' + res.status);

    const data = await res.json();
    const transcript = data.transcript || '🎤 Mensaje de voz';
    const reply = data.reply || '';
    const chatId = data.chat_id;

    if (chatId && !activeChatId) {
      activeChatId = chatId;
      activeFrontId = chatId;
      localStorage.setItem('hash_active_chat', chatId);
    }

    tempUser.message = transcript;
    tempHash.message = reply;
    tempHash.loading = false;
    if (activeChatId) chatCache[activeChatId] = messages;
    renderMessages();

    if (chatId && !FRONTS.find(f => f.chat_id === chatId)) {
      FRONTS = [{ id: chatId, chat_id: chatId, name: transcript.slice(0, 50) }, ...FRONTS];
      activeFrontId = chatId;
      renderFrontList();
      renderHeader();
    }

    // Respuesta por voz con el mismo proveedor configurado para Livi
    try {
      const voiceResponse = await fetch(HASH_CLOUD_URL + '/chat/synthesize', {
        method: 'POST',
        headers: { 'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: reply, voice_id: activeVoiceId }),
      });
      if (voiceResponse.ok) {
        const audio = new Audio(URL.createObjectURL(await voiceResponse.blob()));
        audio.onended = () => URL.revokeObjectURL(audio.src);
        await audio.play();
      } else {
        const utterance = new SpeechSynthesisUtterance(reply);
        utterance.lang = 'es-AR';
        speechSynthesis.speak(utterance);
      }
    } catch {
      const utterance = new SpeechSynthesisUtterance(reply);
      utterance.lang = 'es-AR';
      speechSynthesis.speak(utterance);
    }
    setSyncStatus('success', '');
  } catch (err) {
    messages = messages.filter(m => !m.loading);
    renderMessages();
    setSyncStatus('error', err?.message || 'No se pudo enviar el audio.');
  }
}


// ── Sonido al tocar los botones (js/livre-sound.js). Viene prendido; se apaga desde Ajustes. ──
(function initTapSoundSetting() {
  const KEY = 'livre.dashboard.tapSound';
  window.LivreSound?.configure({ tapEnabled: () => localStorage.getItem(KEY) !== 'off' });
  const bind = () => {
    const box = document.getElementById('settings-tap-sound');
    if (!box) return;
    box.checked = localStorage.getItem(KEY) !== 'off';
    box.addEventListener('change', () => {
      localStorage.setItem(KEY, box.checked ? 'on' : 'off');
      if (box.checked) window.LivreSound?.play('tap', 0.8);
    });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind); else bind();
})();


// ── Ajustes por secciones (mismo formato que "Mi cuenta" de pasajeros) ──
(function initSectionedSettings() {
  const start = () => {
    const modal = document.getElementById('settings-modal');
    if (!modal || modal.dataset.sectioned) return;
    modal.dataset.sectioned = '1';
    const title = document.getElementById('settings-title');
    const back = document.getElementById('settings-back');
    const sync = () => {
      const theme = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
      modal.querySelectorAll('[data-theme-value]').forEach(b => b.classList.toggle('on', b.dataset.themeValue === theme));
      modal.querySelectorAll('[data-seg-for]').forEach(seg => {
        const select = document.getElementById(seg.dataset.segFor);
        seg.querySelectorAll('button').forEach(b => b.classList.toggle('on', !!select && b.dataset.value === String(select.value)));
      });
    };
    const show = view => {
      let text = 'Ajustes';
      modal.querySelectorAll('[data-set-view]').forEach(section => {
        const on = section.dataset.setView === view;
        section.hidden = !on;
        if (on) text = section.dataset.setTitle || text;
      });
      title.textContent = text;
      back.classList.toggle('hidden', view === 'menu');
      modal.querySelector('.lv-set-body')?.scrollTo(0, 0);
      sync();
    };
    new MutationObserver(() => { if (!modal.hasAttribute('hidden')) show('menu'); }).observe(modal, { attributes: true, attributeFilter: ['hidden'] });
    back.addEventListener('click', () => show('menu'));
    document.getElementById('settings-close')?.addEventListener('click', () => modal.setAttribute('hidden', ''));
    modal.addEventListener('click', event => {
      const go = event.target.closest('[data-set-go]');
      if (go) { show(go.dataset.setGo); return; }
      const themeBtn = event.target.closest('[data-theme-value]');
      if (themeBtn) {
        const current = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
        if (themeBtn.dataset.themeValue !== current) document.getElementById('theme-toggle')?.click();
        sync();
        return;
      }
      const seg = event.target.closest('[data-seg-for] button');
      if (seg) {
        const select = document.getElementById(seg.closest('[data-seg-for]').dataset.segFor);
        if (select) { select.value = seg.dataset.value; select.dispatchEvent(new Event('change', { bubbles: true })); }
        sync();
      }
    });
    show('menu');
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
