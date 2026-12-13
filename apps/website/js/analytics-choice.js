/* The analytics choice on the privacy page (section 7, #analytics).

   Turning analytics off needs no script: the link in the page goes to
   /privacy?dnt=1, and the bootstrap at the top of every page sets the
   plot_dnt cookie from that. This file only does what a link cannot: once the
   cookie is set it says so, and offers the way back.

   The cookie is the one the bootstrap and apps/web/src/main.jsx read. It is
   scoped to .theplot.tv, so the browser refuses it on localhost and on
   *.pages.dev previews: there the link reloads the page and nothing changes,
   which is correct, because analytics never runs on those hosts anyway. */
(function () {
  var slot = document.querySelector('[data-analytics-choice]');
  if (!slot || !window.PLOT_DNT) return;

  var status = document.createElement('span');
  status.textContent = 'Analytics is off in this browser. ';

  var button = document.createElement('button');
  button.type = 'button';
  button.textContent = 'Turn analytics back on';
  button.addEventListener('click', function () {
    document.cookie = 'plot_dnt=; domain=.theplot.tv; path=/; max-age=0';
    // Drop ?dnt=1 from the address, or the bootstrap would set the cookie
    // again on the reload.
    window.location.replace('/privacy#analytics');
    // Same path with only the hash changed is not a navigation, so force it.
    if (!window.location.search) window.location.reload();
  });

  slot.textContent = '';
  slot.appendChild(status);
  slot.appendChild(button);
})();
