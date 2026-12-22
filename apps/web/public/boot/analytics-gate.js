/* The analytics gate: decides whether this page may run analytics at all.

   Loaded first, as a plain blocking script, by every page that has analytics:
   the static pages here, What's On and the title pages (their head scripts
   load it themselves), and the public list page on app.theplot.tv through a
   byte-identical copy at apps/web/public/boot/analytics-gate.js.
   apps/web/tests/unit/analyticsGateParity.test.js fails when the two differ.

   Four reasons analytics stays off, kept apart on purpose:

   - The visitor said no. Cookie plot_dnt=1, set by "Decline", by the
     privacy page, or by visiting once with ?dnt=1.
   - The visitor has not been asked yet and their device looks like it is in
     the EU, the EEA, the UK or Switzerland. Nothing loads until they press
     Accept (cookie plot_dnt=0). Everyone else is on unless they say no.
   - The browser sends the Global Privacy Control signal and the visitor has
     given no answer of their own. That counts as a no, everywhere, with no
     question asked. An explicit yes on the privacy page still wins.
   - This is not a production host. One PostHog project and one GA property
     serve every environment, so localhost and *.pages.dev previews never
     report.

   The region is read from the device's time zone, not its IP address: these
   pages run no server code, and a time zone needs no lookup. The rules mirror
   packages/core/analyticsConsent.js, which the web app and the iPhone app use.
   This file cannot import it, so the same parity test runs both over every
   time zone the runtime knows.

   Analytics code does not test the flags itself. It hands its start-up to
   plotAnalytics(fn): fn runs now if analytics is allowed, the moment the
   visitor allows it if they are being asked, and never otherwise.

     if (window.plotAnalytics) window.plotAnalytics(function () { ...load it... });

   When adding a vendor, inject its <script> from JavaScript inside that
   function. A bare <script src> loads no matter what surrounds it. */
(function () {
  if (window.plotAnalytics) return; // already loaded on this page

  var here = document.currentScript && document.currentScript.src;
  var base = here ? here.replace(/[^/]*$/, '') : 'https://theplot.tv/js/';

  var host = location.hostname;
  // Mirrors apps/web/src/utils/analyticsHost.js. Keep the lists in agreement.
  var production = ['theplot.tv', 'www.theplot.tv', 'app.theplot.tv'].indexOf(host) > -1;
  // The cookie is shared across theplot.tv and app.theplot.tv. A browser
  // refuses that domain on localhost and on previews, so there it stays on
  // the host, which is enough to try the prompt out.
  var shared = host === 'theplot.tv' || /\.theplot\.tv$/.test(host);

  // Zones outside Europe/ where EU, EEA or UK data law still applies, older
  // names for European zones, and names that say nothing about a place.
  var ZONES = ' africa/ceuta america/cayenne america/guadeloupe america/marigot america/martinique' +
    ' arctic/longyearbyen asia/famagusta asia/nicosia atlantic/azores atlantic/canary' +
    ' atlantic/jan_mayen atlantic/madeira atlantic/reykjavik indian/mayotte indian/reunion' +
    ' cet eet met wet eire gb gb-eire iceland poland portugal' +
    ' utc gmt uct universal zulu greenwich ';

  function consentZone(zone) {
    if (typeof zone !== 'string' || !zone) return true; // cannot tell, so ask
    zone = zone.toLowerCase();
    if (zone.indexOf('europe/') === 0 || zone.indexOf('etc/') === 0) return true;
    return ZONES.indexOf(' ' + zone + ' ') > -1;
  }
  function timeZone() {
    try { return Intl.DateTimeFormat().resolvedOptions().timeZone || null; } catch { return null; }
  }
  function saved() {
    var m = /(?:^|; )plot_dnt=([01])(?:;|$)/.exec(document.cookie);
    return m ? m[1] : null;
  }
  function save(value) {
    document.cookie = 'plot_dnt=' + value + '; ' + (shared ? 'domain=.theplot.tv; ' : '') + 'path=/; max-age=31536000';
  }
  /* Saying no also removes what analytics left in this browser earlier: the
     PostHog and Google Analytics identifiers. The choice cookie stays. */
  function forget() {
    try {
      document.cookie.split('; ').forEach(function (pair) {
        var name = pair.split('=')[0];
        if (!/^(_ga|_gid|_gat|_gcl|ph_|__ph_)/.test(name)) return;
        document.cookie = name + '=; path=/; max-age=0';
        if (shared) document.cookie = name + '=; domain=.theplot.tv; path=/; max-age=0';
      });
      for (var i = localStorage.length - 1; i >= 0; i--) {
        var key = localStorage.key(i);
        if (/^(ph_|__ph_)/.test(key)) localStorage.removeItem(key);
      }
    } catch { /* storage blocked: nothing was kept there either */ }
  }

  var params = new URLSearchParams(location.search);
  if (params.get('dnt') === '1') save('1');
  // ?consent=card shows the card wherever you are, so it can be looked at from
  // outside Europe. It changes nothing about whether analytics runs.
  var preview = params.get('consent') === 'card';

  var choice = saved();
  // Global Privacy Control: a browser-wide "do not sell or share". Read once.
  var gpc = false;
  try { gpc = navigator.globalPrivacyControl === true; } catch { /* no navigator */ }
  function signalled() { return gpc && choice === null; }
  var pending = choice === null && !gpc && consentZone(timeZone());
  var queue = [];

  function publish() {
    // PLOT_DNT is the visitor's own no. PLOT_ANALYTICS_OFF is every reason.
    window.PLOT_DNT = choice === '1';
    window.PLOT_CONSENT_PENDING = pending;
    window.PLOT_ANALYTICS_OFF = choice === '1' || pending || signalled() || !production;
  }
  function run(start) {
    try { start(); } catch { /* analytics must never break the page */ }
  }
  publish();
  if (choice === '1' || signalled()) forget();

  window.plotAnalytics = function (start) {
    if (typeof start !== 'function') return;
    if (!window.PLOT_ANALYTICS_OFF) run(start);
    else if (production) queue.push(start); // kept in case they say yes
  };

  window.plotAnalyticsChoice = {
    /* 'on' or 'off': what this browser has settled on, whatever the host. */
    state: function () { return choice === '1' || pending || signalled() ? 'off' : 'on'; },
    pending: function () { return pending; },
    allow: function () {
      save('0');
      choice = '0';
      pending = false;
      publish();
      if (!window.PLOT_ANALYTICS_OFF) queue.splice(0, queue.length).forEach(run);
      announce();
    },
    deny: function () {
      save('1');
      choice = '1';
      pending = false;
      queue.length = 0;
      publish();
      // Already running on this page (turned off from the privacy page):
      // stop it writing its identifier back before the reload.
      try {
        if (window.posthog && window.posthog.__loaded) {
          window.posthog.opt_out_capturing();
          window.posthog.set_config({ disable_persistence: true });
        }
      } catch { /* not loaded */ }
      forget();
      announce();
    },
  };

  /* No analytics event is sent for either answer: someone who has just said
     no is not counted for saying so, and a yes is counted by the pageview
     that follows it. This only tells the page's own UI to redraw. */
  function announce() {
    try { document.dispatchEvent(new CustomEvent('plot:analytics-choice')); } catch { /* old browser */ }
  }

  if (pending || preview) {
    var prompt = document.createElement('script');
    prompt.async = true;
    prompt.src = base + 'analytics-consent.js';
    document.head.appendChild(prompt);
  }
})();
