/* analytics-standard r2.3: the one analytics entry point.
 * It decides before any analytics code runs: with Global Privacy Control, Do Not Track or the opt-out set,
 * nothing is read or sent. A file of its own on purpose: the CSP allows no inline script.
 * Config: data-website-id, data-host, data-domains, data-measurement ("legitimate-interest" | "consent"),
 * data-integrity (the Subresource Integrity value of the reviewed tracker file; update it with each Umami upgrade).
 *
 * Two differences from the standard's § 4.1 (README.md § Analytics):
 * - the tracker loads from data-host, our Umami server, not from /stats.js: this site has no route to proxy it;
 * - with crossorigin="anonymous", so that host can set no cookie. No recorder: this site records no sessions. */
(function () {
  var me = document.currentScript;
  if (!me) return;
  var c = me.dataset;
  if (!c.websiteId || !c.host || !c.domains) return;

  // Neither signal is in TypeScript's DOM types.
  var nav = /** @type {Navigator & { globalPrivacyControl?: boolean }} */ (navigator);
  var win = /** @type {Window & { doNotTrack?: string }} */ (window);
  if (nav.globalPrivacyControl === true) return;
  if (nav.doNotTrack === '1' || win.doNotTrack === '1') return;

  /** @param {string} k */
  function get(k) {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  }
  if (get('umami.disabled')) return;
  if (c.measurement === 'consent' && get('analytics.measure') !== '1') return;

  var s = document.createElement('script');
  s.src = c.host + '/script.js';
  s.crossOrigin = 'anonymous';
  // The browser then runs the tracker only when it is the reviewed file.
  if (c.integrity) s.integrity = c.integrity;
  s.setAttribute('data-website-id', c.websiteId);
  s.setAttribute('data-domains', c.domains);
  s.setAttribute('data-performance', 'true');
  s.setAttribute('data-do-not-track', 'true');
  document.head.appendChild(s);
})();
