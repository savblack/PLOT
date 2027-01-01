import LegalBackLink from '../components/LegalBackLink.jsx';
import './LegalPage.css';

export default function PrivacyPage() {
  return (
    <div className="legal-page">
      <div className="legal-panel">
        <LegalBackLink />

        <p className="legal-label">Legal</p>
        <h1>Privacy Policy</h1>
        <p className="legal-meta">Last updated: January 2027</p>

        <h2>1. Agreement to This Policy</h2>
        <p><strong>By creating an account or using Plot in any way, you acknowledge that you have read, understood, and agree to this Privacy Policy in full. If you do not agree, you must not use the Service.</strong></p>
        <p>You use the Service at your own risk. While we take reasonable steps to protect your data, no method of transmission over the internet or electronic storage is completely secure. We cannot guarantee the absolute security of your information, and by using the Service you accept this inherent risk.</p>

        <h2>2. What We Collect</h2>
        <p>When you use Plot, we may collect:</p>
        <ul>
          <li><strong>Account information</strong>: your email address and hashed password (managed via Supabase Auth). If you sign in with Google or Apple, we receive your email address and basic profile details, such as your name, from that provider instead of a password</li>
          <li><strong>Profile and preference data</strong>: your username, display name, first name, optional bio, profile picture and links, your region and time zone, the genres you like, and the streaming services and channels you choose</li>
          <li><strong>Activity data</strong>: the movies, TV shows, anime and manga, books, audiobooks and games you log, rate, save or add to lists, and your progress through them</li>
          <li><strong>Notes and reviews</strong>: what you write about content you've watched</li>
          <li><strong>Imports and connections</strong>: the files you upload to bring your history in from another service and, if you connect Trakt, Simkl or Plex, the access token for that connection, which we store encrypted</li>
          <li><strong>Support data</strong>: feedback messages and optional screenshot attachments you submit through the app. Feedback and reports include basic device information: whether you used the website or the iPhone app, the type of device, your browser and operating system, the app version, and the page you were on</li>
          <li><strong>Email preferences</strong>: whether you want tips and updates by email, whether you have asked for the newsletter, and the email address you give if you sign up for the newsletter on the website</li>
          <li><strong>Notifications</strong>: if you allow notifications in the iPhone app, a device token so they can be delivered</li>
          <li><strong>Subscription</strong>: if you subscribe to Premium, a Stripe customer reference and your subscription status</li>
          <li><strong>Usage data</strong>: analytics about pages visited and features used. Before you sign in, this is tied to an anonymous identifier stored in your browser. Once you have an account, it is linked to that account</li>
          <li><strong>Described searches</strong>: when you describe what you want to watch in the search box and send it, we keep what you typed with your account for 90 days and then delete it; it is included in your data export and is deleted if you delete your account</li>
          <li><strong>Session recordings</strong>: in the web app at app.theplot.tv, recordings of how pages are used, such as clicks, scrolling and what is shown on screen. Anything you type is hidden from these recordings</li>
          <li><strong>Technical data</strong>: IP address, browser type, and device information collected automatically when you access the Service. Newsletter sign-up attempts are logged with an IP address to limit abuse</li>
        </ul>

        <h2>3. How We Use Your Data</h2>
        <p>We use your data to operate, maintain, and improve the Service. This includes:</p>
        <ul>
          <li>Providing and personalising your Plot experience</li>
          <li>Displaying your watch history, lists, notes and reviews (publicly or privately, per your settings)</li>
          <li>Sending account emails, such as account confirmation, password resets and receipts</li>
          <li>Sending tips and updates by email when you create an account: a welcome, then a few tips over your first month. You can say no when you sign up, turn them off in Settings, or use the unsubscribe link in any of them. Turning them off does not stop account emails</li>
          <li>Sending the newsletter, only if you ask for it. Each one has an unsubscribe link</li>
          <li>Sending the notifications you have turned on</li>
          <li>Analysing how the Service is used, and reviewing session recordings, to find problems and improve the product</li>
        </ul>
        <p>We do not sell your personal data to third parties. We are not responsible for how you choose to use or expose your own data within the Service.</p>

        <h2>4. Third-Party Services &amp; Disclaimer</h2>
        <p>The Service relies on third-party infrastructure and data providers. By using Plot, you acknowledge and accept that your data will be processed by these third parties under their own terms and privacy policies, over which we have no control:</p>
        <ul>
          <li><strong>Supabase</strong>: authentication and database. See <a href="https://supabase.com/privacy" target="_blank" rel="noopener">Supabase's Privacy Policy</a>.</li>
          <li><strong>Stripe</strong>: checkout, billing and tax for Plot Premium. Premium is sold through Link, Stripe's checkout service, which acts as the seller of record for the payment. When you subscribe, Stripe receives your email address, billing country and payment details, takes the payment and sends your receipts. Plot stores a Stripe customer reference and your subscription status, never your full card number. See <a href="https://stripe.com/privacy" target="_blank" rel="noopener">Stripe's Privacy Policy</a>.</li>
          <li><strong>The Movie Database (TMDB)</strong>: movie and TV metadata. This product uses the TMDB API but is not endorsed or certified by TMDB. See <a href="https://www.themoviedb.org/privacy-policy" target="_blank" rel="noopener">TMDB's Privacy Policy</a>.</li>
          <li><strong>JustWatch</strong>: streaming availability ("where to watch") data, delivered via the TMDB API.</li>
          <li><strong>Open Library and the Internet Archive, Hardcover, AniList, IGDB (part of Twitch), TVmaze and OMDb</strong>: book, audiobook, anime and manga, game, episode and critic-score data and artwork.</li>
          <li><strong>YouTube</strong>: trailers. On the website they play in YouTube's privacy-enhanced player (youtube-nocookie.com).</li>
          <li><strong>Cloudflare</strong>: website and application hosting and content delivery, and the check on sign-up that you are a person and not a bot (Turnstile). Your requests are routed through Cloudflare's infrastructure.</li>
          <li><strong>Google and Apple</strong>: sign-in, if you choose to sign in with your Google or Apple account.</li>
          <li><strong>Brevo</strong>: sends Plot's emails and the newsletter. When you create an account, Brevo receives your email address, sign-up date, whether you have Premium and your email preference, and later your username and first name. Your contact is removed from Brevo if you delete your account.</li>
          <li><strong>Expo and Apple</strong>: delivery of notifications to the iPhone app, if you allow them.</li>
          <li><strong>Trakt, Simkl and Plex</strong>: only if you connect one of them, to read your history from that service.</li>
          <li><strong>PostHog</strong>: product analytics and error reports used to understand how the Service is used, hosted in the United States. See <a href="https://posthog.com/privacy" target="_blank" rel="noopener">PostHog's Privacy Policy</a>.</li>
          <li><strong>Linear</strong>: in-app feedback and reports are filed in a private workspace for support and moderation, without your email address or username.</li>
          <li><strong>Notion</strong>: feedback and reports sent in December 2026 or earlier were filed in private databases, where they remain until deleted.</li>
          <li><strong>OpenAI</strong>: when you upload a profile photo, the image is sent to OpenAI’s moderation service to check it for sexual content, graphic violence and self-harm. Only the image is sent, with nothing that says whose it is. See <a href="https://openai.com/policies/privacy-policy" target="_blank" rel="noopener">OpenAI’s Privacy Policy</a>.</li>
          <li><strong>Resend</strong>: feedback email delivery and transactional notification support where applicable.</li>
          <li><strong>Google Analytics</strong>: analytics used to measure how visitors use the marketing site. See <a href="https://policies.google.com/privacy" target="_blank" rel="noopener">Google's Privacy Policy</a>.</li>
        </ul>
        <p><strong>Affiliate links.</strong> Some links from Plot to streaming services and retailers include an affiliate identifier that tells the destination the visit came from Plot. This identifier contains no personal information about you, and we do not share any of your account data with these third parties. Plot may earn a commission on qualifying purchases made through these links, at no additional cost to you. Once you leave Plot, the destination's own privacy policy applies.</p>
        <p><strong>Artwork and trailers load directly.</strong> Posters, covers and trailers are loaded by your browser or app straight from TMDB and the other catalog sources above, so those services receive your IP address, as any website you visit does. We send them no account information.</p>
        <p><strong>Where your data is processed.</strong> Plot is run from Australia. The providers above store and process data in the United States and in other countries where they operate, so your data is transferred outside the country you live in.</p>
        <p>We are not liable for the acts or omissions of these third-party providers, including any data breaches, service outages, or loss of data that occurs on their infrastructure. Your use of the Service constitutes your acceptance of their respective policies.</p>

        <h2>5. Data Security &amp; Limitation of Liability</h2>
        <p>We implement commercially reasonable technical and organisational measures to protect your data. However, <strong>we cannot guarantee that your data will be completely secure at all times.</strong> You acknowledge and agree that:</p>
        <ul>
          <li>No internet transmission or electronic storage method is 100% secure</li>
          <li>You provide your data at your own risk</li>
          <li>We shall not be liable for any unauthorised access, data breach, loss, theft, or disclosure of your information that is beyond our reasonable control</li>
          <li>In the event of a data breach, we will notify affected users as required by applicable law, but shall not be liable for any resulting damages</li>
        </ul>

        <h2>6. Data Retention &amp; Deletion</h2>
        <p>Your data is retained for as long as your account remains active. You may request deletion of your account and associated data at any time through the account settings screen. We will make reasonable efforts to remove your personal data in a timely manner, subject to any legal obligations to retain it. We are not liable for residual copies of data that may persist temporarily in backup systems during normal operations.</p>
        <p>Some things are kept for a shorter or longer time. Described searches are deleted after 90 days. A newsletter sign-up is kept until you unsubscribe. Deleting your account removes your profile, lists, history, notes, described searches and connections, and your contact at our email provider. It does not automatically remove feedback you sent us, reports you filed, payment records held by Stripe, or analytics events already collected. Email contact@theplot.tv if you want those removed as well.</p>

        <h2>7. Cookies &amp; Local Storage</h2>
        <p>Plot uses cookies and local storage for session management and authentication, and for analytics. PostHog sets a first-party cookie and uses local storage to measure how the marketing site and Service are used, and records sessions in the web app as described in section 2. Google Analytics also collects information about visits to the marketing site, such as pages viewed and how visitors reach signup, so we can improve it. We do not use third-party advertising cookies and we do not sell your data.</p>
        <p>These are the cookies set on theplot.tv and app.theplot.tv:</p>
        <ul>
          <li><strong>plot_dnt</strong> (Plot, one year): remembers your analytics choice. Necessary.</li>
          <li><strong>plot_try_saved</strong> (Plot, 24 hours): set after you sign up, so the homepage knows the titles you picked there were saved to your account. Necessary.</li>
          <li><strong>ph_&hellip;_posthog</strong> (PostHog, one year): the analytics identifier, shared between the website and the app. Analytics.</li>
          <li><strong>_ga</strong> and <strong>_ga_&hellip;</strong> (Google Analytics, two years, website only): tell one visitor from another. Analytics.</li>
          <li><strong>__cf_bm</strong> and <strong>cf_clearance</strong> (Cloudflare): Cloudflare may set these to tell people from bots. __cf_bm lasts 30 minutes. Necessary.</li>
        </ul>
        <p>Local storage in your browser holds, until you sign out or clear it: your sign-in session (Supabase), your theme, your recent searches on this device, titles you picked before signing up, a copy of your library (your lists, watch history, favorites and reminders) so it shows right away when you come back, how you first reached Plot (the referring site and campaign tags in the link), small settings the app remembers, and PostHog's analytics identifier. Checkout happens on Stripe's own pages, which set Stripe's cookies there. Plot's pages load no Stripe scripts. The iPhone app keeps the same copy of your library on the phone, and removes it when you sign out.</p>
        <p><strong>Turning analytics on or off.</strong> You can turn PostHog and Google Analytics, including session recordings, on or off in this browser from the <a href="https://theplot.tv/privacy#analytics">privacy page on theplot.tv</a>. Where the law requires your consent, such as in the European Union and the United Kingdom, analytics stays off until you accept. Outside those regions, analytics is on by default and you can turn it off at any time. If your browser sends a Global Privacy Control signal, analytics stays off unless you turn it on there. Your choice is saved in a cookie for one year and covers theplot.tv and app.theplot.tv. It applies to this browser only, so it does not cover other browsers, other devices or the iPhone app.</p>

        <h2>8. Your Rights</h2>
        <p>Depending on your jurisdiction, you may have rights regarding your personal data (such as access, correction, deletion, or portability). You can see and correct most of your data in the app, download a copy from Settings, and delete your account from Settings. To exercise any other right, email contact@theplot.tv. We will respond to reasonable requests in accordance with applicable law but are not liable for any inability to fully comply where doing so conflicts with our legal obligations or technical constraints.</p>
        <ul>
          <li><strong>European Union, European Economic Area, United Kingdom and Switzerland</strong>: you can ask for access to your data, for it to be corrected, deleted or sent to you in a portable form, and for its use to be restricted, and you can object to its use. You can withdraw your consent to analytics at any time from Analytics preferences on that page. You can also complain to your local data protection authority.</li>
          <li><strong>California and other US states</strong>: we do not sell your personal data and we do not share it for cross-context behavioural advertising.</li>
          <li><strong>Australia</strong>: you can ask for access to, and correction of, the personal information we hold about you, and you can complain to the Office of the Australian Information Commissioner.</li>
        </ul>

        <h2>9. Children's Privacy</h2>
        <p>The Service is not directed at children under the age of 13. We do not knowingly collect personal data from children under 13. If we become aware that we have collected such data, we will delete it immediately. Parents or guardians who believe their child has provided personal data to us should email contact@theplot.tv.</p>

        <h2>10. Changes to This Policy</h2>
        <p>We reserve the right to update this Privacy Policy at any time. Changes will be posted to this page with an updated "last updated" date. Your continued use of the Service after any changes constitutes your acceptance of the revised policy. We are not obligated to provide individual notice of changes beyond updating this page.</p>

        <h2>11. Contact</h2>
        <p>This Privacy Policy is governed by the laws of New South Wales, Australia. Any disputes arising in connection with this policy are subject to the exclusive jurisdiction of the courts of New South Wales, Australia. Plot is operated by Susumu House (ABN 72 692 380 092), Level 1, 63-73 Ann Street, Surry Hills, NSW 2010, Australia. For privacy-related enquiries, email contact@theplot.tv.</p>
      </div>
    </div>
  );
}
