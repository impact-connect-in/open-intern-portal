/* Open Intern Portal: embed script.
   <div id="pt" class="pt"></div>
   <script src="https://YOUR-PORTAL-HOST/embed.js" async></script>
   Optional: data-theme="light|dark", data-target="#some-element" on the script tag. */
(function () {
  var s = document.currentScript || document.querySelector('script[src*="embed.js"]');
  var base = new URL(s.src, location.href).origin;
  var target = s.getAttribute('data-target');
  var el = (target && document.querySelector(target)) || document.getElementById('pt');
  if (!el) { el = document.createElement('div'); s.parentNode.insertBefore(el, s); }
  el.id = 'pt'; el.className = 'pt'; el.setAttribute('aria-live', 'polite');
  var css = document.createElement('link'); css.rel = 'stylesheet'; css.href = base + '/portal.css'; document.head.appendChild(css);
  fetch(base + '/api/config').then(function (r) { return r.json(); }).then(function (c) {
    c.api = base + '/api';
    var th = s.getAttribute('data-theme'); if (th) c.theme = th;
    window.INTERN_PORTAL_CONFIG = c;
    var j = document.createElement('script'); j.src = base + '/portal.js'; document.body.appendChild(j);
  }).catch(function () { el.textContent = 'The internship portal could not load. Please try again later.'; });
})();
