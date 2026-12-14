/*
 * Pause and play for the homepage live ticker.
 *
 * The ticker already stops on hover and when it scrolls out of view, but that
 * leaves keyboard and touch visitors with no way to stop it. This drives the
 * button beside the Live badge. The button ships hidden and is revealed here,
 * so it never appears without the script that makes it work.
 *
 * With reduced motion on, the row does not move at all and CSS keeps the
 * button hidden (see the .ticker-* rules in index.html).
 */
(function () {
  var bar = document.querySelector('.ticker-section');
  var button = document.getElementById('tickerPause');
  if (!bar || !button) return;

  function setPaused(paused) {
    bar.classList.toggle('is-paused', paused);
    // The name says what pressing it does next, so no aria-pressed as well.
    button.setAttribute('aria-label', paused ? 'Play the live ticker' : 'Pause the live ticker');
  }

  button.addEventListener('click', function () {
    setPaused(!bar.classList.contains('is-paused'));
  });
  button.hidden = false;
})();
