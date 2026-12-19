(() => {
  try {
    // Rediseño: el tema oscuro pasa a ser el predeterminado una sola vez; después se respeta la elección.
    if (!window.localStorage.getItem('livre_theme_dark_default')) {
      window.localStorage.setItem('livre_theme', 'dark');
      window.localStorage.setItem('livre_theme_dark_default', '1');
    }
    const saved = window.localStorage.getItem('livre_theme');
    const theme = saved === 'dark' ? 'dark' : 'light';
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
  } catch {
    document.documentElement.dataset.theme = 'light';
    document.documentElement.style.colorScheme = 'light';
  }
})();
