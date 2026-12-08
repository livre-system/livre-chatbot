// Moved from inline <script> tags so the strict CSP (no unsafe-inline) lets them run.
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', async () => {
        try {
          const registration = await navigator.serviceWorker.register('sw.js?v=livre-shell-v150', { updateViaCache: 'none' });
          await registration.update();
        } catch (_) {}
      });
    }
  

    document.addEventListener('DOMContentLoaded', () => {
      const mapButton = document.querySelector('#main-navigation [data-view="map-view"]');
      if (!mapButton) return;
      mapButton.onclick = event => {
        event.preventDefault();
        event.stopPropagation();
        window.showLivreMapViewer?.();
        document.getElementById('sidebar')?.classList.remove('sidebar--open');
        document.getElementById('sidebar-overlay')?.classList.remove('sidebar-overlay--visible');
      };
    });
  
