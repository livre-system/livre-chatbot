/* ===== Bienvenida (primera visita) ===== */
    (function(){
      const KEY='livre.dashboard.introSeen';
      if(localStorage.getItem(KEY))return;
      const intro=document.getElementById('liviIntro'),text=document.getElementById('liviIntroText');
      intro.classList.remove('hidden');
      const msg='Hola, soy Livi. Desde acá podés ver las operaciones, los conductores y los viajes en vivo.';
      let i=0;(function tick(){text.textContent=msg.slice(0,i++);if(i<=msg.length)setTimeout(tick,28)})();
      document.getElementById('liviIntroGo').addEventListener('click',()=>{localStorage.setItem(KEY,'1');intro.classList.add('hidden')});
    })();
