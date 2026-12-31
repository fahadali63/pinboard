// Sets the theme before the first paint, so dark mode never flashes white.
(function () {
  var t = {};
  try { t = JSON.parse(localStorage.getItem('pinboard.theme') || '{}'); } catch (e) { /* first visit */ }
  var dark = t.theme === 'dark' || (t.theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  if (t.calm) document.documentElement.dataset.calm = 'on';
  if (t.amoled) document.documentElement.dataset.amoled = 'on';
})();
