/* ===== Bienvenida con Livi: aparece al entrar y cada 5 minutos ===== */
(function () {
  const INTERVAL_MS = 5 * 60 * 1000;
  const intro = document.getElementById('liviIntro');
  const text = document.getElementById('liviIntroText');
  const goButton = document.getElementById('liviIntroGo');
  const talkButton = document.getElementById('liviIntroTalk');
  if (!intro || !text || !goButton || !talkButton) return;
  const msg = 'Hola, soy Livi. Desde acá podés ver las operaciones, los conductores y los viajes en vivo.';
  let typing = null;

  function typeMessage() {
    clearTimeout(typing);
    let i = 0;
    text.textContent = '';
    (function tick() {
      text.textContent = msg.slice(0, i++);
      if (i <= msg.length) typing = setTimeout(tick, 28);
    })();
  }
  function show() {
    if (!intro.classList.contains('hidden')) return;
    intro.classList.remove('hidden');
    typeMessage();
  }
  function hide() {
    intro.classList.add('hidden');
    clearTimeout(typing);
  }

  goButton.addEventListener('click', hide);
  talkButton.addEventListener('click', () => {
    hide();
    if (typeof toggleLiveLiviCall === 'function') toggleLiveLiviCall();
  });

  // No aparece al cargar: recargar la página reinicia el conteo de 5 minutos.
  setInterval(show, INTERVAL_MS);
})();
