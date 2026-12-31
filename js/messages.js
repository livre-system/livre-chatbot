/* Mensajes con los choferes: aviso en cualquier pantalla (ventana, sonido y voz) y chat con cada uno.
   Se carga después de app.js. */
const driverMessages = (() => {
  const POLL_MS = 4000;
  const ANNOUNCED_KEY = 'livre_central_announced';
  const VOICE_KEY = 'livre.dashboard.messageVoice';
  const STATUS = { available: 'Disponible', unavailable: 'No disponible', out_of_service: 'Fuera de servicio' };
  const $ = id => document.getElementById(id);
  let threads = [], current = null, lastSeen = '', busy = false, sending = false, loadId = 0, drafts = {};
  const api = async (path, options = {}) => {
    const response = await fetch(`${HASH_CLOUD_URL}/mobility/central${path}`, { cache: 'no-store', ...options, headers: { Authorization: 'Bearer ' + getToken(), 'Content-Type': 'application/json' } });
    if (!response.ok) throw Error(response.status === 401 ? 'La sesión venció. Volvé a ingresar.' : 'No se pudo completar. Probá de nuevo.');
    return response.json();
  };
  const viewOpen = () => Boolean($('driver-chat-view')?.offsetParent);
  const reading = id => viewOpen() && current === id && document.visibilityState === 'visible' && Boolean($('driver-chat-messages')?.offsetParent);
  const voiceEnabled = () => { try { return localStorage.getItem(VOICE_KEY) !== 'off'; } catch (_) { return true; } };
  const announced = () => { try { return Number(localStorage.getItem(ANNOUNCED_KEY)) || 0; } catch (_) { return 0; } };

  function paintBadge(unread) {
    const badge = $('messages-nav-badge');
    badge.hidden = !unread;
    badge.textContent = unread > 99 ? '99+' : String(unread || '');
  }

  async function poll() {
    if (busy || !getToken() || $('app')?.hidden) return;
    busy = true;
    try {
      const after = announced();
      const inbox = await api(`/inbox?after=${after}`);
      paintBadge(inbox.unread);
      // Si la base se reinició (demo), los números vuelven a empezar.
      if (inbox.last_id < after) localStorage.setItem(ANNOUNCED_KEY, String(inbox.last_id));
      if (inbox.messages.length) {
        localStorage.setItem(ANNOUNCED_KEY, String(inbox.messages[inbox.messages.length - 1].id));
        announce(inbox.messages);
      }
      const mark = `${inbox.last_id}:${inbox.unread}`;
      if (mark !== lastSeen) {
        lastSeen = mark;
        if (viewOpen()) { await loadThreads(); if (current) await loadMessages(); }
      }
    } catch (_) { /* sin conexión: vuelve a intentar solo */ } finally { busy = false; }
  }

  function announce(messages) {
    window.LivreSound?.play('message');
    const byDriver = new Map();
    messages.forEach(item => byDriver.set(item.driver_user_id, [...(byDriver.get(item.driver_user_id) || []), item]));
    byDriver.forEach((items, id) => {
      const name = items[0].driver_name, text = items.map(item => item.body).join(' / ');
      if (!reading(id)) popup(id, name, text, items.some(item => item.urgent));
      if (document.visibilityState !== 'visible' && 'Notification' in window && Notification.permission === 'granted') {
        try { const note = new Notification(`Mensaje de ${name}`, { body: text, tag: `chofer-${id}`, icon: 'images/icon-192.png' }); note.onclick = () => { window.focus(); show(id); note.close(); }; } catch (_) { /* Android no lo permite desde la página */ }
      }
    });
    const spoken = [...byDriver.values()].map(items => `${items[0].driver_name} le escribe a la central: ${items.map(item => item.body).join('. ')}`).join('. ');
    if (liveLiviConversation) {
      try { liveLiviConversation.sendContextualUpdate(`Aviso nuevo de un chofer. ${spoken}. Contáselo al operador con el nombre y preguntale si quiere contestar.`, { speak: true }); return; } catch (_) { /* se cortó: lo dice el navegador */ }
    }
    if (!voiceEnabled() || !window.speechSynthesis) return;
    const utterance = new SpeechSynthesisUtterance(spoken.slice(0, 400));
    utterance.lang = 'es-AR';
    speechSynthesis.speak(utterance);
  }

  function popup(id, name, text, urgent) {
    let stack = $('driver-popups');
    if (!stack) { stack = document.createElement('div'); stack.id = 'driver-popups'; stack.setAttribute('aria-live', 'assertive'); document.body.appendChild(stack); }
    [...stack.children].find(node => node.dataset.driver === id)?.remove();
    const card = document.createElement('section');
    card.className = `driver-popup${urgent ? ' is-urgent' : ''}`;
    card.dataset.driver = id;
    card.innerHTML = `<header><span class="driver-avatar">${crmEscape(name.slice(0, 1))}</span><div><strong>${crmEscape(name)}</strong><small>${urgent ? 'Aviso urgente' : 'Le escribe a la central'}</small></div><button type="button" data-close aria-label="Cerrar aviso">×</button></header><p>${crmEscape(text)}</p><button type="button" data-reply>Responder</button>`;
    card.querySelector('[data-close]').onclick = () => card.remove();
    card.querySelector('[data-reply]').onclick = () => show(id);
    stack.appendChild(card);
    while (stack.children.length > 3) stack.firstElementChild.remove();
  }
  const closePopup = id => [...($('driver-popups')?.children || [])].filter(node => !id || node.dataset.driver === id).forEach(node => node.remove());

  async function loadThreads() {
    try {
      threads = await api('/threads');
      $('driver-chat-status').textContent = '';
      renderThreads();
    } catch (error) { $('driver-chat-status').textContent = error.message; }
  }
  function renderThreads() {
    const query = $('driver-chat-search').value.trim().toLowerCase();
    const list = threads.filter(item => `${item.driver_name} ${item.plate || ''}`.toLowerCase().includes(query));
    $('driver-chat-list').innerHTML = list.map(item => `<button type="button" data-driver="${crmEscape(item.driver_user_id)}" class="driver-thread${item.driver_user_id === current ? ' is-current' : ''}${item.unread ? ' has-unread' : ''}">
      <span class="driver-avatar" data-status="${crmEscape(item.operational_status || '')}">${crmEscape(item.driver_name.slice(0, 1))}</span>
      <span class="driver-thread-text"><strong>${crmEscape(item.driver_name)}<em>${crmEscape(item.plate || '')}</em></strong><small>${item.last_body ? crmEscape((item.last_sender === 'central' ? 'Central: ' : '') + item.last_body) : 'Sin mensajes'}</small></span>
      <span class="driver-thread-meta"><small>${item.last_at ? crmEscape(chatTimeLabel(item.last_at)) : ''}</small>${item.unread ? `<b>${Number(item.unread)}</b>` : ''}</span></button>`).join('') || '<p class="empty-state">No hay choferes que coincidan.</p>';
    paintHeader();
  }
  function paintHeader() {
    const driver = threads.find(item => item.driver_user_id === current);
    $('driver-chat-view').dataset.open = current ? 'chat' : 'list';
    $('driver-chat-form').hidden = !current;
    $('driver-chat-name').textContent = driver ? driver.driver_name : 'Elegí un chofer';
    $('driver-chat-detail').textContent = driver ? [driver.plate, STATUS[driver.operational_status]].filter(Boolean).join(' · ') : 'Escribile a cualquiera: le llega a la app con sonido.';
    const call = $('driver-chat-call');
    call.hidden = !driver?.phone;
    if (driver?.phone) call.href = 'tel:' + String(driver.phone).replace(/[^\d+]/g, '');
  }

  async function loadMessages() {
    const id = current, request = ++loadId, target = $('driver-chat-messages');
    try {
      const items = await api(`/threads/${encodeURIComponent(id)}/messages`);
      if (id !== current || request !== loadId) return;
      target.innerHTML = items.map(item => {
        const mine = item.sender_role === 'central';
        const author = mine ? `Central${item.via_livi ? ', por Livi' : ''}${item.read_at ? ' · Leído' : ''}` : item.via_livi ? 'Por Livi' : '';
        return `<article class="driver-message${mine ? ' is-mine' : ''}${item.urgent ? ' is-urgent' : ''}"><p>${crmEscape(item.body)}</p><small>${crmEscape([author, chatTimeLabel(item.created_at)].filter(Boolean).join(' · '))}</small></article>`;
      }).join('') || '<p class="empty-state">Todavía no hay mensajes con este chofer.</p>';
      target.scrollTop = target.scrollHeight;
      if (reading(id) && items.some(item => item.sender_role === 'driver' && !item.read_at)) {
        await api(`/threads/${encodeURIComponent(id)}/read`, { method: 'POST', body: JSON.stringify({ up_to: items[items.length - 1].id }) });
        const thread = threads.find(item => item.driver_user_id === id);
        if (thread) thread.unread = 0;
        paintBadge(threads.reduce((total, item) => total + Number(item.unread || 0), 0));
        renderThreads();
      }
    } catch (error) { if (id === current) $('driver-chat-status').textContent = error.message; }
  }

  function select(id) {
    const input = $('driver-chat-input');
    if (current) drafts[current] = input.value;
    current = id;
    input.value = (id && drafts[id]) || '';
    $('driver-chat-messages').innerHTML = '';
    $('driver-chat-status').textContent = '';
    renderThreads();
    if (!id) return;
    closePopup(id);
    void loadMessages();
    if (window.matchMedia('(min-width: 901px)').matches) input.focus();
  }

  async function send(event) {
    event.preventDefault();
    const input = $('driver-chat-input'), body = input.value.trim(), id = current;
    if (!body || !id || sending) return;
    sending = true;
    try {
      const payload = JSON.stringify({ body, client_message_id: crypto.randomUUID?.() || `${Date.now()}-${Math.random()}` });
      const path = `/threads/${encodeURIComponent(id)}/messages`;
      // Mismo identificador en el reintento: nunca queda duplicado.
      try { await api(path, { method: 'POST', body: payload }); } catch (_) { await api(path, { method: 'POST', body: payload }); }
      if (current === id) { if (input.value.trim() === body) input.value = ''; } else drafts[id] = '';
      $('driver-chat-status').textContent = '';
      await loadThreads();
      if (current) await loadMessages();
    } catch (error) { $('driver-chat-status').textContent = error.message; } finally { sending = false; }
  }

  function show(id = null) {
    hideTravelHistory();
    setChatWorkspaceVisible(false);
    resetDashboardViews();
    crmVisible = true;
    crmMode = 'messages';
    $('driver-chat-view').hidden = false;
    $('active-front-name').textContent = 'Mensajes';
    $('active-front-description').textContent = 'Avisos y chat con los choferes.';
    $('active-front-name').hidden = false;
    $('active-front-description').hidden = false;
    document.querySelectorAll('#main-navigation .main-nav-item').forEach(item => item.classList.toggle('main-nav-item--active', item.dataset.view === 'messages'));
    if ('Notification' in window && Notification.permission === 'default') { try { void Notification.requestPermission(); } catch (_) {} }
    select(id || (window.matchMedia('(min-width: 901px)').matches ? current : null));
    void loadThreads();
  }

  document.addEventListener('DOMContentLoaded', () => {
    $('driver-chat-list').addEventListener('click', event => { const row = event.target.closest('[data-driver]'); if (row) select(row.dataset.driver); });
    $('driver-chat-search').addEventListener('input', renderThreads);
    $('driver-chat-form').addEventListener('submit', send);
    $('driver-chat-back').addEventListener('click', () => select(null));
    const voice = $('settings-message-voice');
    voice.checked = voiceEnabled();
    voice.addEventListener('change', () => localStorage.setItem(VOICE_KEY, voice.checked ? 'on' : 'off'));
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { lastSeen = ''; void poll(); } });
    setInterval(poll, POLL_MS);
  });
  return { show, reset() { threads = []; current = null; lastSeen = ''; drafts = {}; closePopup(); paintBadge(0); } };
})();
