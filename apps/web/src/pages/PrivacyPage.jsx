import LegalBackLink from '../components/LegalBackLink.jsx';
import './LegalPage.css';

export default function PrivacyPage() {
  return (
    <div className="legal-page">
      <div className="legal-panel">
        <LegalBackLink />

        <p className="legal-label">Legal</p>
        <h1>Privacy Policy</h1>
        <p className="legal-meta">Last updated: December 2026</p>

        <h2>1. Agreement to This Policy</h2>
        <p><strong>By creating an account or using Plot in any way, you acknowledge that you have read, understood, and agree to this Privacy Policy in full. If you do not agree, you must not use the Service.</strong></p>
        <p>You use the Service at your own risk. While we take reasonable steps to protect your data, no method of transmission over the internet or electronic storage is completely secure. We cannot guarantee the absolute security of your information, and by using the Service you accept this inherent risk.</p>

        <h2>2. What We Collect</h2>
        <p>When you use Plot, we may collect:</p>
        <ul>
          <li><strong>Account information</strong>: your email address and hashed password (managed via Supabase Auth)</li>
          <li><strong>Profile and preference data</strong>: your username, display name, optional bio, region, timezone, and channel/provider preferences</li>
          <li><strong>Activity data</strong>: movies and TV shows you log, rate, save, add to lists, or track in progress</li>
          <li><strong>History entries</strong>: notes and reviews you write about content you've watched</li>
          <li><strong>Integration and utility data</strong>: calendar feed tokens, reminder settings, and optional Plex/Trakt integration records where enabled</li>
          <li><strong>Support data</strong>: feedback messages and optional screenshot attachments you submit through the app. Feedback and reports include basic device information: whether you used the website or the iPhone app, the type of device, your browser and operating system, the app version, and the page you were on</li>
          <li><strong>Usage data</strong>: product analytics about pages viewed and features used. Before you sign in, this is tied to an anonymous identifier stored in your browser. Once you have an account, it is linked to that account</li>
          <li><strong>Session recordings</strong>: in the web app, recordings of how pages are used, such as clicks, scrolling and what is shown on screen. Anything you type is hidden from these recordings</li>
          <li><strong>Technical data</strong>: IP address, browser type, and device information collected automatically when you access the Service</li>
        </ul>

        <h2>3. How We Use Your Data</h2>
        <p>We use your data to operate, maintain, and improve the Service, including:</p>
        <ul>
          <li>Providing and personalizing your Plot experience</li>
          <li>Displaying your watch history, lists, reminders, and watch progress inside your account</li>
          <li>Sending transactional emails (account confirmation, password reset)</li>
          <li>Operating calendar links, support workflows, and optional media integrations</li>
          <li>Analyzing usage patterns to improve the product and monitor launch health</li>
        </ul>
        <p>We do not sell your personal data to third parties.</p>

        <h2>4. Third-Party Services &amp; Disclaimer</h2>
        <p>The Service relies on third-party infrastructure and data providers. By using Plot, you acknowledge and accept that your data may be processed by these third parties under their own policies, over which we have no control:</p>
        <ul>
          <li><strong>Supabase</strong>: authentication, database, storage, and edge functions</li>
          <li><strong>Stripe</strong>: payment processing for Plot Premium. When you subscribe, Stripe receives your email address, billing country and payment details and processes the payment on Plot's behalf under its own privacy policy. Plot stores a Stripe customer reference and your subscription status, never your full card number.</li>
          <li><strong>The Movie Database (TMDB)</strong>: movie and TV metadata. This product uses the TMDB API but is not endorsed or certified by TMDB.</li>
          <li><strong>JustWatch</strong>: streaming availability ("where to watch") data, delivered via the TMDB API.</li>
          <li><strong>Cloudflare</strong>: website and application hosting and content delivery. Your requests are routed through Cloudflare's infrastructure.</li>
          <li><strong>PostHog</strong>: product analytics used to understand how the Service is used.</li>
          <li><strong>Linear</strong>: in-app feedback and reports are filed in a private workspace for support and moderation, without your email address or username.</li>
          <li><strong>Notion</strong>: feedback and reports sent in December 2026 or earlier were filed in private databases, where they remain until deleted.</li>
          <li><strong>Resend</strong>: feedback email delivery and transactional notification support where applicable.</li>
        </ul>
        <p><strong>Affiliate links.</strong> Some links to streaming services and retailers include an affiliate identifier that tells the destination the visit came from Plot. It contains no personal information about you, and we do not share your account data with these third parties. Plot may earn a commission on qualifying purchases made through these links, at no additional cost to you.</p>
        <p>We are not liable for the acts or omissions of these third-party providers, including any data breaches, service outages, or loss of data that occurs on their infrastructure. Your use of the Service constitutes your acceptance of their respective policies.</p>

        <h2>5. Data Security &amp; Limitation of Liability</h2>
        <p>We implement commercially reasonable measures to protect your data. However, <strong>we cannot guarantee that your data will be completely secure at all times.</strong> You acknowledge and agree that:</p>
        <ul>
          <li>No internet transmission or electronic storage method is 100% secure</li>
          <li>You provide your data at your own risk</li>
          <li>We shall not be liable for any unauthorised access, data breach, loss, theft, or disclosure of your information that is beyond our reasonable control</li>
          <li>In the event of a data breach, we will notify affected users as required by applicable law, but shall not be liable for any resulting damages</li>
        </ul>

        <h2>6. Data Retention &amp; Deletion</h2>
        <p>Your data is retained for as long as your account remains active. You may request deletion of your account and associated app data at any time through account settings. Account deletion removes the current app records tied to your user account, including lists, favourites, reminders, history, integration records, feedback rows, and the original feedback attachment objects associated with your account. We may retain operational logs, anonymised analytics, and temporary backup copies for a limited period where required for security, debugging, or normal infrastructure recovery.</p>

        <h2>7. Cookies &amp; Local Storage</h2>
        <p>Plot uses cookies and local storage for session management, authentication, and product analytics, including the session recordings described in section 2. We do not use advertising cookies.</p>
        <p><strong>Turning analytics on or off.</strong> You can turn analytics, including session recordings, on or off in this browser from the <a href="https://theplot.tv/privacy#analytics">privacy page on theplot.tv</a>. Where the law requires your consent, such as in the European Union and the United Kingdom, analytics stays off until you accept. Outside those regions, analytics is on by default and you can turn it off at any time. Your choice is saved in a cookie for one year and covers theplot.tv and app.theplot.tv. It applies to this browser only, so it does not cover other browsers, other devices or the iPhone app.</p>

        <h2>8. Your Rights</h2>
        <p>Depending on your jurisdiction, you may have rights regarding your personal data. To exercise any such rights, email contact@theplot.tv. We will respond to reasonable requests in accordance with applicable law but are not liable for any inability to fully comply where doing so conflicts with our legal obligations or technical constraints. You can download a copy of your data at any time from Settings.</p>

        <h2>9. Children's Privacy</h2>
        <p>The Service is not directed at children under the age of 13. We do not knowingly collect personal data from children under 13. If we become aware that we have collected such data, we will delete it immediately.</p>

        <h2>10. Changes to This Policy</h2>
        <p>We reserve the right to update this Privacy Policy at any time. Changes will be posted to this page with an updated "last updated" date. Your continued use of the Service after any changes constitutes your acceptance of the revised policy.</p>

        <h2>11. Contact</h2>
        <p>Plot is operated by Susumu House, Level 1, 63-73 Ann Street, Surry Hills, NSW 2010. This Privacy Policy is governed by the laws of New South Wales, Australia. Any disputes arising in connection with this policy are subject to the exclusive jurisdiction of the courts of New South Wales, Australia. For privacy-related inquiries, contact us at contact@theplot.tv or via the app.</p>
      </div>
    </div>
  );
}
