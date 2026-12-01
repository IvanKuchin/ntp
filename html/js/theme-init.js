// Set theme before first paint to avoid a light/dark flash.
(function () {
  var t = null;
  try { t = JSON.parse(localStorage.getItem('ntp-theme')); } catch (e) {}
  if (t !== 'dark' && t !== 'light') t = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  document.documentElement.dataset.theme = t;
})();
