/* Movimiento del panel: escenas 3D del ingreso y de Operaciones, tarjetas que se inclinan y números que cuentan. */
(function () {
  const $ = id => document.getElementById(id);
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  /* Sólo toca la pantalla si algo cambió: el panel se actualiza cada pocos segundos. */
  function kpis(node, html) {
    if (node._html === html) return;
    const before = [...node.querySelectorAll('strong, .kpi-pair b')].map(el => Number(el.textContent));
    node._html = html;
    node.innerHTML = html;
    if (calm.matches) return;
    [...node.querySelectorAll('strong, .kpi-pair b')].forEach((el, i) => {
      if (el.querySelector('b')) return;
      const to = Number(el.textContent), from = Number.isFinite(before[i]) ? before[i] : 0;
      if (!Number.isFinite(to) || to === from) return;
      const start = performance.now(), ms = 900;
      const step = now => {
        const k = Math.min(1, Math.max(0, (now - start) / ms));
        el.textContent = Math.round(from + (to - from) * (1 - (1 - k) ** 3));
        if (k < 1 && el.isConnected) requestAnimationFrame(step);
      };
      // Con la pestaña de fondo no hay animación: el número correcto ya está puesto.
      if (!document.hidden) requestAnimationFrame(step);
    });
  }

  function hero(available, active) {
    const hour = Number(new Date().toLocaleString('en-US', { timeZone: 'America/Argentina/Buenos_Aires', hour: 'numeric', hourCycle: 'h23' }));
    $('ops-hero-title').textContent = hour < 6 || hour >= 20 ? 'Buenas noches' : hour < 13 ? 'Buen día' : 'Buenas tardes';
    $('ops-hero-line').textContent = `${available} ${available === 1 ? 'chofer disponible' : 'choferes disponibles'} · ${active} ${active === 1 ? 'viaje' : 'viajes'} en curso`;
  }

  /* Las tarjetas siguen al mouse con una leve inclinación. */
  if (matchMedia('(hover: hover)').matches && !calm.matches) {
    document.addEventListener('pointermove', event => {
      const card = event.target.closest?.('.operational-kpi');
      if (!card) return;
      const box = card.getBoundingClientRect();
      card.style.setProperty('--ry', `${((event.clientX - box.left) / box.width - .5) * 14}deg`);
      card.style.setProperty('--rx', `${(.5 - (event.clientY - box.top) / box.height) * 12}deg`);
    }, { passive: true });
  }

  window.LivreMotion = { kpis, hero };
  window.LivreScene?.follow($('lock3d'), $('lock-screen'), 'portada', { dark: true, fps: 30, leave: 900 });
  window.LivreScene?.follow($('ops3d'), $('operational-view'), 'paseo', { dark: true, fps: 30 });
})();
