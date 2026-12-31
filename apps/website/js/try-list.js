/* Homepage "try before sign-up": a visitor adds up to five titles here, and
   makes an account only to keep them.

   On for everyone since 2026-12-13 (it shipped behind a flag earlier that
   day and was never A/B tested). The page still ships both heroes and
   body.try-enabled shows this one, so if this file fails to load the old
   "Start tracking" form is what is left, and it still works.

   Off switch: a PostHog flag homepage_try_before_signup that answers "off"
   puts the old hero back, for everyone PostHog reaches, without a deploy. No
   such flag exists today. ?try=0 turns it off for one tab and ?try=1 clears
   that, which is how to compare the two.

   Picks live in this browser only (localStorage, 24 hours from the last
   change). Nothing is sent to Plot until "Save my list", which links to
   app.theplot.tv/save?picks=movie-<id>,tv-<id>. Only the kind and the TMDB id
   travel; the app looks each title up itself. Every id here came from a TMDB
   response (the search results or this week's shelf), never typed in.

   Event names mirror packages/core/analyticsEvents.js (TRY_LIST_TITLE_ADDED,
   TRY_LIST_TITLE_REMOVED); this file cannot import it. The Save link is an
   ordinary app link, so config.js already counts it as save_cta_clicked and
   forwards the visit's attribution onto it. */
(function () {
  var FLAG = 'homepage_try_before_signup';
  var KEY = 'plot_try_list';
  var VARIANT_KEY = 'plot_try_variant';
  var PREVIEW_KEY = 'plot_try_preview';
  var SAVED_COOKIE = 'plot_try_saved';
  var MAX = 5;
  var TTL_MS = 24 * 60 * 60 * 1000;
  var APP_SAVE = 'https://app.theplot.tv/save';
  var IMG = 'https://image.tmdb.org/t/p/w92';
  var POSTER_PATH = /^\/[\w.-]+$/;

  var body = document.body;
  var wrap = document.querySelector('.hero-search-wrap');
  var shelf = document.getElementById('heroShelf');
  if (!body || !wrap) return;

  var listeners = [];
  var items = [];
  var enabled = false;

  function store(kind) {
    try { return window[kind]; } catch { return null; }
  }
  function read(kind, key) {
    try { var s = store(kind); return s ? s.getItem(key) : null; } catch { return null; }
  }
  function write(kind, key, value) {
    try {
      var s = store(kind);
      if (!s) return;
      if (value === null) s.removeItem(key); else s.setItem(key, value);
    } catch { /* storage blocked: the list lasts for this page view only */ }
  }

  function esc(t) {
    return String(t).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  /* One stored pick, or null. Read back from storage, so nothing is trusted:
     the id must be a positive integer and the poster path TMDB's shape. */
  function normalize(raw) {
    if (!raw) return null;
    var id = Number(raw.id);
    if (!Number.isInteger(id) || id <= 0) return null;
    var type = raw.media_type === 'tv' ? 'tv' : raw.media_type === 'movie' ? 'movie' : null;
    if (!type) return null;
    var poster = typeof raw.poster_path === 'string' && POSTER_PATH.test(raw.poster_path) ? raw.poster_path : null;
    return {
      id: id,
      media_type: type,
      title: String(raw.title || '').slice(0, 200),
      poster_path: poster,
      year: /^\d{4}$/.test(String(raw.year || '')) ? String(raw.year) : '',
    };
  }

  function load() {
    var raw = read('localStorage', KEY);
    if (!raw) return [];
    try {
      var parsed = JSON.parse(raw);
      if (!parsed || !parsed.ts || Date.now() - parsed.ts > TTL_MS || !Array.isArray(parsed.items)) {
        write('localStorage', KEY, null);
        return [];
      }
      var seen = {};
      return parsed.items.map(normalize).filter(function (p) {
        if (!p || seen[p.id]) return false;
        seen[p.id] = 1;
        return true;
      }).slice(0, MAX);
    } catch {
      write('localStorage', KEY, null);
      return [];
    }
  }

  function persist() {
    if (!items.length) { write('localStorage', KEY, null); return; }
    write('localStorage', KEY, JSON.stringify({ ts: Date.now(), items: items }));
  }

  /* The app sets this cookie on .theplot.tv once the picks are on an account,
     so a new member coming back here does not find the same list waiting. */
  function clearIfSaved() {
    if (!new RegExp('(?:^|; )' + SAVED_COOKIE + '=1').test(document.cookie || '')) return;
    write('localStorage', KEY, null);
    document.cookie = SAVED_COOKIE + '=; path=/; domain=.theplot.tv; max-age=0; SameSite=Lax';
  }

  function capture(event, props) {
    if (!window.posthog || typeof window.posthog.capture !== 'function') return;
    props.source = 'marketing';
    window.posthog.capture(event, props);
  }

  function has(id) {
    return items.some(function (p) { return p.id === Number(id); });
  }

  /* The watchlist holds one row per TMDB id whatever the kind, so the list is
     keyed the same way: the count shown here is the count that will save. */
  function add(raw, placement) {
    var pick = normalize(raw);
    if (!pick || has(pick.id) || items.length >= MAX) return false;
    items.push(pick);
    persist();
    capture('try_list_title_added', { placement: placement, list_count: items.length, media_type: pick.media_type });
    changed();
    return true;
  }

  function remove(id, placement) {
    var before = items.length;
    items = items.filter(function (p) { return p.id !== Number(id); });
    if (items.length === before) return false;
    persist();
    capture('try_list_title_removed', { placement: placement, list_count: items.length });
    changed();
    return true;
  }

  function toggle(raw, placement) {
    return raw && has(raw.id) ? remove(raw.id, placement) : add(raw, placement);
  }

  function saveHref() {
    var picks = items.map(function (p) { return p.media_type + '-' + p.id; }).join(',');
    return APP_SAVE + '?picks=' + encodeURIComponent(picks) + '&src=homepage_try';
  }

  // ── Tray ────────────────────────────────────────────────────
  var tray = document.createElement('div');
  tray.className = 'try-tray';
  tray.id = 'tryTray';
  tray.hidden = true;
  tray.innerHTML =
    '<ul class="try-covers" aria-label="Your list"></ul>' +
    '<p class="try-tray-text" aria-live="polite"><strong class="try-tray-title"></strong>' +
    '<span class="try-tray-sub" hidden>Save your list to add more.</span></p>' +
    '<a class="btn btn-primary try-save" data-cta="try_list" href="' + APP_SAVE + '"></a>';
  var covers = tray.querySelector('.try-covers');
  var trayTitle = tray.querySelector('.try-tray-title');
  var traySub = tray.querySelector('.try-tray-sub');
  var saveLink = tray.querySelector('.try-save');

  /* Under the search on desktop; pinned to the bottom of the screen on phones.
     A fixed tray left inside the hero would sit under the later sections (the
     hero is its own stacking layer), so on phones it moves to the body. */
  var phone = window.matchMedia ? window.matchMedia('(max-width: 600px)') : null;
  function placeTray() {
    var home = phone && phone.matches ? body : wrap;
    if (tray.parentNode !== home) home.appendChild(tray);
  }
  placeTray();
  if (phone) {
    if (phone.addEventListener) phone.addEventListener('change', placeTray);
    else if (phone.addListener) phone.addListener(placeTray);
  }

  covers.addEventListener('click', function (e) {
    var btn = e.target && e.target.closest && e.target.closest('.try-cover');
    if (btn) remove(btn.getAttribute('data-id'), 'tray');
  });

  function renderTray() {
    var n = items.length;
    var show = enabled && n > 0;
    tray.hidden = !show;
    body.classList.toggle('try-has-picks', show);
    body.classList.toggle('try-full', enabled && n >= MAX);
    if (!show) return;
    covers.innerHTML = items.map(function (p) {
      var label = 'Remove ' + (p.title || 'this title') + ' from your list';
      return '<li><button type="button" class="try-cover" data-id="' + p.id + '" aria-label="' + esc(label) + '" title="' + esc(label) + '">' +
        (p.poster_path ? '<img src="' + esc(IMG + p.poster_path) + '" alt="" width="44" height="66" decoding="async">' : '<span class="try-cover-blank"></span>') +
        '<span class="try-cover-x" aria-hidden="true">×</span></button></li>';
    }).join('');
    var full = n >= MAX;
    // At five the button keeps its name: the visitor's goal is keeping the
    // list, and saving it is also what lets them add more (Savannah, 31 Dec 2026).
    trayTitle.textContent = full ? 'That’s five.' : 'Your list · ' + n + (n === 1 ? ' title' : ' titles');
    traySub.hidden = !full;
    saveLink.textContent = 'Save my list';
    saveLink.href = saveHref();
  }

  // ── Shelf: "+ Add" on this week's posters ───────────────────
  /* The inline shelf script stamps each live poster's <li> with the TMDB id,
     kind, title and poster path from its response. The committed fallback
     posters carry no id, so they never get a button. */
  function shelfPick(li) {
    return normalize({
      id: li.getAttribute('data-tmdb-id'),
      media_type: li.getAttribute('data-media-type'),
      title: li.getAttribute('data-title'),
      poster_path: li.getAttribute('data-poster-path'),
      year: li.getAttribute('data-year'),
    });
  }
  function renderShelf() {
    if (!shelf) return;
    Array.prototype.forEach.call(shelf.children, function (li) {
      var btn = li.querySelector('.shelf-add');
      var pick = shelfPick(li);
      if (!pick) { if (btn) btn.hidden = true; return; }
      if (!btn) {
        btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'shelf-add';
        li.appendChild(btn);
      }
      var added = has(pick.id);
      btn.hidden = false;
      btn.classList.toggle('is-added', added);
      btn.textContent = added ? '✓ Added' : '+ Add';
      btn.setAttribute('aria-label', (added ? 'Remove ' : 'Add ') + (pick.title || 'this title') + (added ? ' from your list' : ' to your list'));
    });
  }
  if (shelf) {
    shelf.addEventListener('click', function (e) {
      var btn = e.target && e.target.closest && e.target.closest('.shelf-add');
      if (!btn || !enabled) return;
      e.preventDefault();
      var pick = shelfPick(btn.parentNode);
      if (pick) toggle(pick, 'hero_shelf');
    });
    if (window.MutationObserver) {
      new MutationObserver(renderShelf).observe(shelf, { attributes: true, subtree: true, attributeFilter: ['data-tmdb-id'] });
    }
  }

  function changed() {
    renderTray();
    renderShelf();
    listeners.forEach(function (fn) { fn(); });
  }

  // ── On or off ───────────────────────────────────────────────
  function setEnabled(on) {
    on = !!on;
    if (on === enabled) return;
    enabled = on;
    body.classList.toggle('try-enabled', enabled);
    changed();
  }

  var param = null;
  try { param = new URLSearchParams(window.location.search).get('try'); } catch { /* no URL API */ }
  if (param === '0') write('sessionStorage', PREVIEW_KEY, '0');
  if (param === '1') write('sessionStorage', PREVIEW_KEY, null);
  var tabOff = read('sessionStorage', PREVIEW_KEY) === '0';

  clearIfSaved();
  items = load();

  /* On, unless this tab asked for the old hero or the off switch was thrown.
     Last visit's answer is used until the flags arrive, so the button does
     not change its label under someone while the switch is thrown. */
  enabled = !tabOff && read('localStorage', VARIANT_KEY) !== 'off';
  // The page arrives with the class already on <body> (so nobody watches the
  // button change), which is why this draws once here whatever the answer.
  body.classList.toggle('try-enabled', enabled);
  changed();

  /* Coming back with the browser's Back button can restore this page from
     memory without running the lines above, so the list that was just saved
     to an account would still be showing. Check again each time it is shown. */
  window.addEventListener('pageshow', function (event) {
    if (!event.persisted) return;
    clearIfSaved();
    items = load();
    changed();
  });

  if (window.posthog && typeof window.posthog.onFeatureFlags === 'function') {
    window.posthog.onFeatureFlags(function () {
      var variant = window.posthog.getFeatureFlag(FLAG);
      write('localStorage', VARIANT_KEY, variant === 'off' ? 'off' : null);
      setEnabled(!tabOff && variant !== 'off');
    });
  }

  window.PlotTryList = {
    max: MAX,
    enabled: function () { return enabled; },
    has: has,
    full: function () { return items.length >= MAX; },
    toggle: toggle,
    onChange: function (fn) { listeners.push(fn); },
  };
})();
