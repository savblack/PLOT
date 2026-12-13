/* The analytics question for visitors in the EU, the EEA, the UK and
   Switzerland: "OK if Plot counts your visit?".

   js/analytics-gate.js loads this file only when the question has to be asked
   (or ?consent=card / ?consent=bar asks to see it), so everyone else downloads
   nothing. The gate owns the decision and the cookie; this file is only the
   card. It brings its own stylesheet (analytics-consent.css, next to it)
   because it runs on pages with four different sets of CSS.

   The wording matches ANALYTICS_CONSENT in packages/core/copy/analyticsConsent.js,
   which the web app and the iPhone app read. This file cannot import it;
   apps/web/tests/unit/analyticsGateParity.test.js fails if the two differ.

   The layout is one attribute. data-layout="card" is the corner card;
   data-layout="bar" is the slim full-width bar. Nothing else changes between
   them, so switching is a one-word edit to `layout` in the gate.

   A byte-identical copy lives at apps/web/public/boot/analytics-consent.js
   for the public list page on app.theplot.tv. */
(function () {
  var choice = window.plotAnalyticsChoice;
  if (!choice || document.querySelector('.analytics-consent')) return;

  var COPY = {
    title: 'OK if Plot counts your visit?',
    bodyWhy: 'Analytics shows us which pages work and what breaks.',
    bodyOff: 'It stays off unless you say yes.',
    allow: 'Allow',
    decline: 'No thanks',
    whatWeCollect: 'What we collect',
    allowed: 'Thanks. Analytics is on.',
    declined: 'No problem. Analytics stays off.',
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
    card.setAttribute('data-layout', choice.layout === 'bar' ? 'bar' : 'card');
    card.setAttribute('aria-labelledby', 'analytics-consent-title');

    var title = el('h2', 'analytics-consent-title', COPY.title);
    title.id = 'analytics-consent-title';

    var body = el('p', 'analytics-consent-body');
    body.appendChild(el('span', 'analytics-consent-why', COPY.bodyWhy + ' '));
    body.appendChild(el('span', '', COPY.bodyOff));

    // Two buttons of the same size and weight, so neither answer is the
    // easier one to give.
    var actions = el('div', 'analytics-consent-actions');
    var allow = el('button', 'analytics-consent-button', COPY.allow);
    allow.type = 'button';
    var decline = el('button', 'analytics-consent-button', COPY.decline);
    decline.type = 'button';
    var link = el('a', 'analytics-consent-link', COPY.whatWeCollect);
    link.href = 'https://theplot.tv/privacy#analytics';
    actions.appendChild(allow);
    actions.appendChild(decline);
    actions.appendChild(link);

    var text = el('div', 'analytics-consent-text');
    text.appendChild(title);
    text.appendChild(body);
    card.appendChild(text);
    card.appendChild(actions);

    function answer(allowed) {
      if (allowed) choice.allow(); else choice.deny();
      card.remove();
      var toast = el('p', 'analytics-consent-toast', allowed ? COPY.allowed : COPY.declined);
      toast.setAttribute('role', 'status');
      document.body.appendChild(toast);
      setTimeout(function () { toast.remove(); }, 4000);
    }
    allow.addEventListener('click', function () { answer(true); });
    decline.addEventListener('click', function () { answer(false); });
    // Answered somewhere else on the page (the privacy page's own switch).
    document.addEventListener('plot:analytics-choice', function () { card.remove(); });

    // First in the body, so a keyboard or screen reader reaches the question
    // before the page. It is fixed to the bottom, so nothing moves.
    styles.addEventListener('load', function () { document.body.insertBefore(card, document.body.firstChild); });
    document.head.appendChild(styles);
  }

  if (document.body) build();
  else document.addEventListener('DOMContentLoaded', build);
})();
