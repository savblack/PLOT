/* The analytics question for visitors in the EU, the EEA, the UK and
   Switzerland: "We use cookies".

   js/analytics-gate.js loads this file only when the question has to be asked
   (or ?consent=card asks to see it), so everyone else downloads
   nothing. The gate owns the decision and the cookie; this file is only the
   card. It brings its own stylesheet (analytics-consent.css, next to it)
   because it runs on pages with four different sets of CSS.

   The wording matches ANALYTICS_CONSENT in packages/core/copy/analyticsConsent.js,
   which the web app and the iPhone app read. This file cannot import it;
   apps/web/tests/unit/analyticsGateParity.test.js fails if the two differ.

   On a phone the card would sit on whatever is at the foot of the page. While
   it is open, a spacer of the card's height is added after the page's last
   element, so everything can be scrolled clear of it.

   A byte-identical copy lives at apps/web/public/boot/analytics-consent.js
   for the public list page on app.theplot.tv. */
(function () {
  var choice = window.plotAnalyticsChoice;
  if (!choice || document.querySelector('.analytics-consent')) return;

  var COPY = {
    title: 'We use cookies',
    body: 'We use cookies to understand how Plot is used and to improve it. You can accept or decline analytics cookies.',
    accept: 'Accept',
    decline: 'Decline',
    privacyLink: 'Privacy Policy',
    accepted: 'Analytics cookies are on.',
    declined: 'Analytics cookies are off.',
    label: 'Analytics',
  };

  var here = document.currentScript && document.currentScript.src;
  var styles = document.createElement('link');
  styles.rel = 'stylesheet';
  styles.href = here ? here.replace(/\.js(\?.*)?$/, '.css') : 'https://theplot.tv/js/analytics-consent.css';

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function build() {
    var card = el('section', 'analytics-consent');
    card.setAttribute('aria-labelledby', 'analytics-consent-title');

    var title = el('h2', 'analytics-consent-title', COPY.title);
    title.id = 'analytics-consent-title';

    var body = el('p', 'analytics-consent-body', COPY.body);

    // Two buttons of the same size and weight, so neither answer is the
    // easier one to give.
    var actions = el('div', 'analytics-consent-actions');
    var allow = el('button', 'analytics-consent-button', COPY.accept);
    allow.type = 'button';
    var decline = el('button', 'analytics-consent-button', COPY.decline);
    decline.type = 'button';
    var link = el('a', 'analytics-consent-link', COPY.privacyLink);
    link.href = 'https://theplot.tv/privacy#analytics';
    actions.appendChild(allow);
    actions.appendChild(decline);
    actions.appendChild(link);

    var text = el('div', 'analytics-consent-text');
    text.appendChild(title);
    text.appendChild(body);
    card.appendChild(text);
    card.appendChild(actions);

    // Phones only (the CSS hides it elsewhere): as tall as the strip the card
    // takes from the bottom of the screen.
    var spacer = el('div', 'analytics-consent-spacer');
    spacer.setAttribute('aria-hidden', 'true');
    function makeRoom() {
      if (!card.isConnected) return;
      var room = Math.max(0, Math.ceil(window.innerHeight - card.getBoundingClientRect().top)) + 'px';
      spacer.style.height = room;
      // The same height for anything else pinned to the bottom of a phone
      // screen (the homepage's try-before-sign-up tray): it sits above the
      // card instead of under it, so its Save button can still be pressed.
      document.documentElement.style.setProperty('--analytics-consent-space', room);
    }
    function close() {
      card.remove();
      spacer.remove();
      document.documentElement.style.removeProperty('--analytics-consent-space');
      window.removeEventListener('resize', makeRoom);
    }

    function answer(allowed) {
      if (allowed) choice.allow(); else choice.deny();
      close();
      var toast = el('p', 'analytics-consent-toast', allowed ? COPY.accepted : COPY.declined);
      toast.setAttribute('role', 'status');
      document.body.appendChild(toast);
      setTimeout(function () { toast.remove(); }, 4000);
    }
    allow.addEventListener('click', function () { answer(true); });
    decline.addEventListener('click', function () { answer(false); });
    // Answered somewhere else on the page (the privacy page's own switch).
    document.addEventListener('plot:analytics-choice', close);

    // First in the body, so a keyboard or screen reader reaches the question
    // before the page. It is fixed to the bottom, so nothing moves.
    styles.addEventListener('load', function () {
      document.body.insertBefore(card, document.body.firstChild);
      document.body.appendChild(spacer);
      makeRoom();
      window.addEventListener('resize', makeRoom);
    });
    document.head.appendChild(styles);
  }

  if (document.body) build();
  else document.addEventListener('DOMContentLoaded', build);
})();
