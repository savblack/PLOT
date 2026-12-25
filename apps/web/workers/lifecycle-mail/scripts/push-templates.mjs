// Keep the seven lifecycle templates in Brevo in step with emails/copy.mjs.
//
//   node scripts/push-templates.mjs                 # compare with Brevo, change nothing
//   node scripts/push-templates.mjs --apply         # create the missing ones (inactive), update the changed ones
//   node scripts/push-templates.mjs --attributes    # create the LIFECYCLE_SENT, PREMIUM_WELCOME_SENT and LIFECYCLE_EMAILS contact attributes
//   node scripts/push-templates.mjs --activate      # go-live step: switch the seven templates on
//   node scripts/push-templates.mjs --render <dir>  # write each email as an HTML file to look at (no network)
//
// Run from this folder with the key in the environment, for example:
//   node --env-file=../../../../.env scripts/push-templates.mjs
//
// It never sends an email, and it only ever touches templates whose name
// starts with NAME_PREFIX. The older lifecycle templates (ids 1 to 14) belong
// to the automation built in Brevo's editor and are left alone.
//
// A new template is created INACTIVE. Brevo refuses to send an inactive
// template, which is one more reason merging this sends nothing.

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { EMAILS, renderEmail } from '../emails/copy.mjs';
import { PREMIUM_WELCOME_TEMPLATE_ID, STEPS } from '../src/steps.js';

const API = 'https://api.brevo.com/v3';
const NAME_PREFIX = 'Plot lifecycle 2026-12 - ';
const SENDER = { name: 'Plot', email: 'news@theplot.tv' };
const REPLY_TO = 'news@theplot.tv';
const EXPECTED_ACCOUNT = 'sav.black@outlook.com';
const ATTRIBUTES = [
  { name: 'LIFECYCLE_SENT', type: 'text' },
  { name: 'PREMIUM_WELCOME_SENT', type: 'boolean' },
  // Tips and updates on or off (profiles.lifecycle_emails). The Worker sends
  // nothing while it is missing, because an opt-out could not be kept.
  { name: 'LIFECYCLE_EMAILS', type: 'boolean' },
];

const args = process.argv.slice(2);
const has = (flag) => args.includes(flag);

/** The id the code expects for an email, from src/steps.js. 0 means "not created yet". */
function expectedId(key) {
  if (key === 'premium') return PREMIUM_WELCOME_TEMPLATE_ID;
  return STEPS.find((step) => step.key === key)?.templateId ?? 0;
}

function render(dir) {
  mkdirSync(dir, { recursive: true });
  for (const email of EMAILS) {
    // Stand-ins for the Brevo tags, so the file reads like a real email.
    const html = renderEmail(email)
      .replaceAll("{{ contact.FIRSTNAME | default : 'there' }}", 'there')
      .replaceAll('{{ params.UNSUBSCRIBE_URL }}', '#unsubscribe')
      .replaceAll('{{ unsubscribe }}', '#unsubscribe');
    const file = join(dir, `${email.key}.html`);
    writeFileSync(file, html);
    console.log(`wrote ${file}`);
  }
}

async function brevo(method, path, body) {
  const key = process.env.BREVO_API_KEY;
  if (!key) throw new Error('BREVO_API_KEY is not set. Run with --env-file pointing at the main checkout\'s .env.');
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { 'api-key': key.trim(), 'Content-Type': 'application/json', Accept: 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Brevo ${method} ${path} answered ${res.status}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}

async function checkAccount() {
  const account = await brevo('GET', '/account');
  if (account?.email !== EXPECTED_ACCOUNT) {
    throw new Error(`This key belongs to a different Brevo account (${account?.email ?? 'unknown'}). Stopped.`);
  }
}

async function existingTemplates() {
  const found = new Map();
  for (let offset = 0; ; offset += 50) {
    const page = await brevo('GET', `/smtp/templates?limit=50&offset=${offset}`);
    const templates = page?.templates ?? [];
    for (const template of templates) {
      if (template.name.startsWith(NAME_PREFIX)) found.set(template.name, template);
    }
    if (templates.length < 50) break;
  }
  return found;
}

async function createAttributes() {
  const { attributes } = await brevo('GET', '/contacts/attributes');
  for (const { name, type } of ATTRIBUTES) {
    if (attributes.some((attribute) => attribute.name === name)) {
      console.log(`attribute ${name}: already there`);
      continue;
    }
    await brevo('POST', `/contacts/attributes/normal/${name}`, { type });
    console.log(`attribute ${name}: created (${type})`);
  }
}

async function sync({ apply, activate }) {
  const existing = await existingTemplates();
  let mismatched = false;
  for (const email of EMAILS) {
    if (!email.name.startsWith(NAME_PREFIX)) throw new Error(`"${email.name}" does not start with "${NAME_PREFIX}".`);
    const htmlContent = renderEmail(email);
    const current = existing.get(email.name);
    let id = current?.id ?? 0;
    let status;
    if (!current) {
      status = 'missing in Brevo';
      if (apply) {
        const created = await brevo('POST', '/smtp/templates', {
          templateName: email.name,
          subject: email.subject,
          htmlContent,
          sender: SENDER,
          replyTo: REPLY_TO,
          tag: email.tag,
          isActive: false,
        });
        id = created.id;
        status = 'created, inactive';
      }
    } else {
      const same = current.htmlContent === htmlContent && current.subject === email.subject && current.tag === email.tag;
      status = same ? 'up to date' : 'differs from the repo';
      if (apply && !same) {
        await brevo('PUT', `/smtp/templates/${id}`, { subject: email.subject, htmlContent, tag: email.tag, sender: SENDER, replyTo: REPLY_TO });
        status = 'updated';
      }
      if (activate && !current.isActive) {
        await brevo('PUT', `/smtp/templates/${id}`, { isActive: true });
        status += ', switched on';
      } else {
        status += current.isActive ? ', active' : ', inactive';
      }
    }
    const expected = expectedId(email.key);
    const idNote = id && id !== expected ? `  <-- the code expects ${expected}: put ${id} in src/steps.js` : '';
    if (idNote) mismatched = true;
    console.log(`${String(id || '-').padStart(3)}  ${email.key.padEnd(8)} ${status}${idNote}`);
  }
  if (mismatched) process.exitCode = 1;
}

const renderAt = args.indexOf('--render');
if (renderAt !== -1) {
  render(args[renderAt + 1] ?? 'preview');
} else {
  await checkAccount();
  if (has('--attributes')) await createAttributes();
  else await sync({ apply: has('--apply'), activate: has('--activate') });
}
