// Appearance only: never read or mutate document / canvas / undo state.
(() => {
  const themes = ['titanium', 'paper', 'ocean', 'forest', 'plum', 'mist', 'winter'];
  const storageKey = 'pdf-manager.theme';
  function applyTheme(value, persist = false) {
    const theme = themes.includes(value) ? value : 'titanium';
    document.documentElement.dataset.theme = theme;
    if (persist) {
      try { localStorage.setItem(storageKey, theme); } catch (_) { /* Storage is optional. */ }
    }
    return theme;
  }
  let saved;
  try { saved = localStorage.getItem(storageKey); } catch (_) { /* file:// or private mode */ }
  applyTheme(saved);
  document.addEventListener('DOMContentLoaded', () => {
    const picker = document.getElementById('theme-select');
    picker.value = document.documentElement.dataset.theme;
    picker.addEventListener('change', () => applyTheme(picker.value, true));
  });
})();
