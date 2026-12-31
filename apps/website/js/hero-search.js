/* Homepage search bar: live results under the field.
   Typing two or more characters searches TMDB through the public Worker (which
   admits theplot.tv and rate limits per IP, so this opens nothing new) and
   lists up to six movies and shows. Picking one opens that title's public
   page (theplot.tv/movie|tv/<slug>-<id>): where to watch first, with its own
   Save to Plot button. Pressing Enter without picking still submits
   the form to /signup?q=, where the app opens the title if it is the only
   exact match, or search with the title typed.

   If the Worker refuses (a preview host it does not admit) or fails, the list
   simply stays shut: the form works the same without it.

   Try before sign-up (js/try-list.js, on for everyone unless switched off):
   each result is then a row that adds the title to the visitor's list, or
   takes it back off, and the list stays open so several can be picked. The
   button searches instead of leaving for signup. */
(function () {
  var form = document.querySelector('.hero-search');
  var input = document.getElementById('heroSearch');
  var list = document.getElementById('heroResults');
  if (!form || !input || !list || !window.fetch) return;

  var WORKER = 'https://tmdb-proxy.sav-black.workers.dev';
  var IMG = 'https://image.tmdb.org/t/p/w92';
  var MIN_CHARS = 2;
  var MAX_RESULTS = 6;
  var DEBOUNCE_MS = 250;

  var cache = {};
  var seq = 0;
  var timer = null;
  var items = [];
  var active = -1;

  function picking() {
    return !!(window.PlotTryList && window.PlotTryList.enabled());
  }

  function esc(t) {
    return String(t).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  function search(q) {
    var key = q.toLowerCase();
    if (!cache[key]) {
      var url = WORKER + '?path=' + encodeURIComponent('search/multi') +
        '&query=' + encodeURIComponent(q) + '&include_adult=false';
      cache[key] = fetch(url).then(function (r) {
        if (!r.ok) throw new Error('search ' + r.status);
        return r.json();
      }).then(function (body) {
        return (body.results || []).filter(function (r) {
          return (r.media_type === 'movie' || r.media_type === 'tv') && Number.isInteger(r.id) && r.id > 0 &&
            typeof r.poster_path === 'string' && /^\/[\w.-]+$/.test(r.poster_path);
        }).slice(0, MAX_RESULTS);
      });
      cache[key].catch(function () { delete cache[key]; });
    }
    return cache[key];
  }

  function close() {
    list.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    active = -1;
  }

  function setActive(i) {
    var rows = list.querySelectorAll('.hero-result');
    rows.forEach(function (row, n) { row.setAttribute('aria-selected', String(n === i)); });
    active = i;
    if (i >= 0 && rows[i]) {
      input.setAttribute('aria-activedescendant', rows[i].id);
      rows[i].scrollIntoView({ block: 'nearest' });
    } else {
      input.removeAttribute('aria-activedescendant');
    }
  }

  function render(results) {
    items = results;
    var pick = picking();
    if (!results.length && !pick) { close(); return; }
    if (!results.length) {
      list.innerHTML = '<li class="hero-result-empty" role="presentation">No matches. Try another title.</li>';
      list.hidden = false;
      input.setAttribute('aria-expanded', 'true');
      active = -1;
      return;
    }
    list.innerHTML = results.map(function (r, i) {
      var title = r.media_type === 'movie' ? r.title : r.name;
      var year = String(r.media_type === 'movie' ? r.release_date || '' : r.first_air_date || '').slice(0, 4);
      var kind = r.media_type === 'movie' ? 'Movie' : 'TV show';
      var inner = '<img src="' + esc(IMG + r.poster_path) + '" alt="" width="40" height="60" loading="lazy" decoding="async">' +
        '<span class="hero-result-text"><span class="hero-result-title">' + esc(title) + '</span>' +
        '<span class="hero-result-meta">' + esc(year ? year + ' · ' + kind : kind) + '</span></span>';
      if (pick) {
        var added = window.PlotTryList.has(r.id);
        var blocked = !added && window.PlotTryList.full();
        return '<li role="presentation"><button type="button" class="hero-result hero-result--pick' + (added ? ' is-added' : '') + '" role="option" ' +
          'id="heroResult' + i + '" aria-selected="false"' + (blocked ? ' aria-disabled="true"' : '') + ' data-i="' + i + '">' + inner +
          '<span class="hero-result-pill">' + (added ? '✓ Added' : '+ Add') + '</span></button></li>';
      }
      // Same slug rule as the title-page edge function's canonical URL.
      var slug = String(title || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'title';
      var href = '/' + r.media_type + '/' + slug + '-' + r.id;
      return '<li role="presentation"><a class="hero-result" role="option" id="heroResult' + i + '" aria-selected="false" ' +
        'href="' + esc(href) + '" data-cta="hero_search_result">' + inner + '</a></li>';
    }).join('');
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    active = -1;
  }

  function run(q) {
    var mine = ++seq;
    search(q).then(function (results) {
      if (mine === seq) render(results);
    }).catch(function () {
      if (mine !== seq) return;
      // The search itself failed (offline, or the proxy is down). Say so,
      // so an empty box is not mistaken for "no such title".
      items = [];
      list.innerHTML = '<li class="hero-result-empty" role="presentation">Search isn’t working right now. Try again in a moment.</li>';
      list.hidden = false;
      input.setAttribute('aria-expanded', 'true');
      active = -1;
    });
  }

  input.addEventListener('input', function () {
    clearTimeout(timer);
    var q = input.value.trim();
    if (q.length < MIN_CHARS) { seq++; close(); return; }
    timer = setTimeout(function () { run(q); }, DEBOUNCE_MS);
  });

  // Picking: the button searches. With it switched off the form submits to signup
  // as it always has.
  form.addEventListener('submit', function (e) {
    if (!picking()) return;
    e.preventDefault();
    clearTimeout(timer);
    var q = input.value.trim();
    input.focus();
    if (q.length >= MIN_CHARS) run(q);
  });

  // Picking: a row adds or removes its title and the list stays open. The
  // press must not take focus from the field, or the arrow keys stop working.
  list.addEventListener('mousedown', function (e) {
    if (picking()) e.preventDefault();
  });
  list.addEventListener('click', function (e) {
    var row = e.target && e.target.closest && e.target.closest('.hero-result--pick');
    if (!row) return;
    var r = items[Number(row.getAttribute('data-i'))];
    if (!r || row.getAttribute('aria-disabled') === 'true') return;
    window.PlotTryList.toggle({
      id: r.id,
      media_type: r.media_type,
      title: r.media_type === 'movie' ? r.title : r.name,
      poster_path: r.poster_path,
      year: String(r.media_type === 'movie' ? r.release_date || '' : r.first_air_date || '').slice(0, 4),
    }, 'hero_search');
  });
  // The list changed (here, on the shelf, or in the tray), or the flag
  // arrived: redraw the open rows so each says Add or Added, keeping the
  // highlighted row.
  if (window.PlotTryList) {
    window.PlotTryList.onChange(function () {
      if (list.hidden) return;
      var keep = active;
      render(items);
      if (keep >= 0) setActive(keep);
    });
  }

  input.addEventListener('keydown', function (e) {
    if (list.hidden) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive(active + 1 >= items.length ? 0 : active + 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive(active <= 0 ? items.length - 1 : active - 1);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'Enter' && active >= 0) {
      e.preventDefault();
      var row = document.getElementById('heroResult' + active);
      if (row) row.click();
    }
  });

  // Close on a press anywhere outside the search bar and its list, or when
  // keyboard focus moves to something else on the page. A focusout with no
  // relatedTarget is left alone: iOS Safari sends one when a result is
  // tapped, and closing then would hide the row before its click lands.
  document.addEventListener('pointerdown', function (e) {
    if (!form.parentNode.contains(e.target)) close();
  });
  form.parentNode.addEventListener('focusout', function (e) {
    if (e.relatedTarget && !form.parentNode.contains(e.relatedTarget)) close();
  });
  input.addEventListener('focus', function () {
    if (items.length && input.value.trim().length >= MIN_CHARS) {
      list.hidden = false;
      input.setAttribute('aria-expanded', 'true');
    }
  });
})();
