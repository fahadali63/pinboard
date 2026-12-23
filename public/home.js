// People who already use Pinboard go straight to their board. /?site shows the website.
(function () {
  if (/[?&]site\b/.test(location.search)) return;
  var installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  var here = false;
  try { here = !!localStorage.getItem('pinboard.session'); } catch (e) { /* storage blocked */ }
  if (installed || here) location.replace('/app/' + location.hash);
})();
