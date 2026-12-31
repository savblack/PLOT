/* The "Analytics preferences" box on the privacy page (section 7, #analytics).

   It says whether analytics is on or off in this browser and offers the other
   answer. js/analytics-gate.js owns the decision and the plot_dnt cookie (1 =
   off, 0 = an explicit yes); this file only draws the box and passes the click
   on. A visitor in the EU, the EEA, the UK or Switzerland who has not answered
   yet sees "off", because for them it is.

   Turning analytics off reloads the page, so anything already running on it
   stops. Turning it on starts it in place. Neither answer sends an event.

   The cookie is scoped to .theplot.tv. On localhost and *.pages.dev previews
   the gate keeps it on that host instead, so the box can be tried there even
   though analytics never runs on those hosts.

   The wording matches ANALYTICS_CONSENT in packages/core/copy/analyticsConsent.js;
   apps/web/tests/unit/analyticsGateParity.test.js fails if the two differ. */
(function () {
  var slot = document.querySelector('[data-analytics-choice]');
  var choice = window.plotAnalyticsChoice;
  if (!slot || !choice) return;

  var COPY = {
    offStatus: 'Analytics cookies are off in this browser. Plot is not counting your visits or recording sessions.',
    turnOn: 'Turn analytics on',
    onStatus: 'Analytics cookies are on in this browser. You can turn them off at any time.',
    turnOff: 'Turn analytics off',
  };

  var status = document.createElement('p');
  status.className = 'analytics-choice-status';
  // Read out after the button is pressed, so the change is not silent.
  status.setAttribute('role', 'status');
  var button = document.createElement('button');
  button.type = 'button';

  function draw() {
    var on = choice.state() === 'on';
    status.textContent = on ? COPY.onStatus : COPY.offStatus;
    button.textContent = on ? COPY.turnOff : COPY.turnOn;
  }

  button.addEventListener('click', function () {
    if (choice.state() !== 'on') {
      // The gate starts analytics on this page straight away; the box redraws
      // from the event below. Drop ?dnt=1 so a later reload does not undo it.
      choice.allow();
      window.history.replaceState(null, '', '/privacy#analytics');
      return;
    }
    choice.deny();
    // Reload, so analytics already running on this page stops. Drop ?dnt=1
    // from the address along the way.
    window.location.replace('/privacy#analytics');
    // Same path with only the hash changed is not a navigation, so force it.
    if (!window.location.search) window.location.reload();
  });
  // Answered on the card instead.
  document.addEventListener('plot:analytics-choice', draw);

  draw();
  var fallback = slot.querySelector('[data-analytics-choice-fallback]');
  if (fallback) fallback.remove();
  slot.appendChild(status);
  slot.appendChild(button);
})();
