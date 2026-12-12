/* Recorrido guiado de primer ingreso (dashboard Operaciones). Archivo externo por CSP. */
(function () {
  const STEPS = [
    { target: '#main-navigation [data-view="control"]', text: 'Operaciones: el panel del día, con viajes, choferes y alertas en vivo.' },
    { target: '#main-navigation [data-view="map-view"]', text: 'Visor de mapa: ves en el mapa dónde están los choferes.' },
    { target: '#main-navigation [data-view="livi"]', text: 'LIVI IA: hablale o escribile para consultar o cambiar cosas (choferes, viajes, cotizaciones).' },
    { target: '#header-livi-call', text: 'Livi también está arriba a la derecha: tocá el micrófono para hablarle desde cualquier pantalla.' },
    { target: '#main-navigation [data-view="crear-viaje"]', text: 'Crear un viaje: cargá origen, destino y pasajero para crear uno nuevo.' },
    { target: '#main-navigation [data-view="travels"]', text: 'Gestión de viajes: buscá, revisá y cancelá viajes.' },
    { target: '#main-navigation [data-view="drivers"]', text: 'Choferes: altas, datos y estado de cada chofer.' },
    { target: '#main-navigation [data-view="vehicles"]', text: 'Vehículos: patentes, marcas y a quién pertenecen.' },
    { target: '#main-navigation [data-view="vehicle-owners"]', text: 'Propietarios: los dueños de los vehículos y sus datos.' },
    { target: '#main-navigation [data-view="passengers"]', text: 'Clientes: los pasajeros registrados y sus viajes.' },
    { target: '#main-navigation [data-view="handie"]', text: 'Base / Handie: hablale a los choferes por radio desde la base.' },
    { target: '#main-navigation [data-view="tariff"]', text: 'Tarifa: los precios por kilómetro y los servicios.' },
    { target: '#sidebar-settings', text: 'Ajustes: tema, tamaño de letra y cerrar sesión. Desde acá podés volver a ver este recorrido.' },
  ];
  let idx = 0, persist = false, active = false, pollTimer = null;
  const $t = (id) => document.getElementById(id);
  const visible = () => STEPS.filter((st) => {
    const el = document.querySelector(st.target);
    if (!el) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  });

  function position() {
    if (!active) return;
    const steps = visible();
    if (!steps.length) { close(); return; }
    if (idx >= steps.length) idx = steps.length - 1;
    const st = steps[idx];
    const r = document.querySelector(st.target).getBoundingClientRect();
    const pad = 6, hl = $t('tourHighlight');
    Object.assign(hl.style, { left: (r.left - pad) + 'px', top: (r.top - pad) + 'px', width: (r.width + pad * 2) + 'px', height: (r.height + pad * 2) + 'px' });
    const card = $t('tourCard'), arrow = $t('tourArrow'), vw = innerWidth, vh = innerHeight;
    const cardW = Math.min(300, vw - 24);
    card.style.width = cardW + 'px';
    $t('tourText').textContent = st.text;
    $t('tourCount').textContent = (idx + 1) + ' de ' + steps.length;
    $t('tourNext').textContent = idx === steps.length - 1 ? 'Terminar' : 'Siguiente';
    $t('tourPrev').disabled = idx === 0;
    if (r.height > 200 || (r.left < 300 && r.width < 320)) {
      // Elemento alto (ej. menú lateral): la tarjeta va a la derecha y la flecha apunta hacia la izquierda.
      arrow.className = 'tour-arrow left';
      arrow.style.transform = 'translateY(-50%)';
      arrow.style.left = (r.right + pad + 4) + 'px';
      arrow.style.top = Math.min(Math.max(r.top + 60, 40), vh - 40) + 'px';
      card.style.left = Math.min(r.right + pad + 26, vw - cardW - 12) + 'px';
      card.style.top = Math.max(12, Math.min(r.top + 40, vh - card.offsetHeight - 12)) + 'px';
      return;
    }
    const above = r.top > 190;
    const cx = Math.min(Math.max(r.left + r.width / 2, 24), vw - 24);
    arrow.className = 'tour-arrow ' + (above ? 'down' : 'up');
    arrow.style.transform = '';
    arrow.style.left = cx + 'px';
    arrow.style.top = above ? (r.top - pad - 34) + 'px' : (r.bottom + pad + 4) + 'px';
    card.style.left = Math.min(Math.max(cx - cardW / 2, 12), vw - cardW - 12) + 'px';
    card.style.top = above ? Math.max(12, r.top - pad - 34 - card.offsetHeight - 14) + 'px' : Math.min(vh - card.offsetHeight - 12, r.bottom + pad + 44) + 'px';
  }

  function start(persistNow) {
    idx = 0; persist = persistNow; active = true;
    $t('tourOverlay').classList.remove('hidden');
    position();
  }

  function close() {
    active = false;
    $t('tourOverlay').classList.add('hidden');
    if (persist) {
      persist = false;
      const token = typeof getToken === 'function' ? getToken() : '';
      fetch(HASH_CLOUD_URL + '/auth/tutorial/seen', { method: 'POST', headers: { Authorization: 'Bearer ' + token } }).catch(() => {});
    }
  }

  async function maybeShow() {
    const token = typeof getToken === 'function' ? getToken() : '';
    if (!token) return false;
    try {
      const r = await fetch(HASH_CLOUD_URL + '/auth/tutorial', { headers: { Authorization: 'Bearer ' + token } });
      if (!r.ok) return true; // sin acceso al estado: no reintentar
      const data = await r.json();
      if (!data.seen) start(true);
      return true;
    } catch (e) { return true; }
  }

  // Espera a que se desbloquee la pantalla de ingreso y muestra el recorrido una sola vez.
  function waitAndShow() {
    let tries = 0;
    pollTimer = setInterval(async () => {
      tries += 1;
      const lock = $t('lock-screen');
      const locked = lock && !lock.hidden;
      if (locked || active) return;
      if (tries > 900) { clearInterval(pollTimer); return; }
      clearInterval(pollTimer);
      await maybeShow();
    }, 2000);
  }

  $t('tourNext').addEventListener('click', () => {
    if (idx >= visible().length - 1) { close(); return; }
    idx += 1; position();
  });
  $t('tourPrev').addEventListener('click', () => { if (idx === 0) return; idx -= 1; position(); });
  $t('tourSkip').addEventListener('click', close);
  $t('tour-replay').addEventListener('click', () => {
    $t('settings-modal')?.setAttribute('hidden', '');
    start(false);
  });
  addEventListener('resize', position);
  document.addEventListener('DOMContentLoaded', waitAndShow);
  if (document.readyState !== 'loading') waitAndShow();
})();
