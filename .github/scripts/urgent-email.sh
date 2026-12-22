#!/usr/bin/env bash
# The one urgent email, for workflows.
#
# Plot's owner gets two kinds of automated message: this email, straight away,
# for the short list in docs/ops/monitoring.md ("What is urgent"), and one
# weekly report for everything else. A workflow that is not on that list sends
# nothing when it fails. Its red run is the record, and the weekly report reads
# failed runs from the Actions API. Do not add a caller without adding the
# reason to that list.
#
# The wording comes from supabase/functions/_shared/urgentEmail.js, the same
# module the Cloudflare Workers and the edge functions use, so every urgent
# email has the same four lines. The reader has no development background:
# write each input as a plain sentence, and put names of files, tables and
# commands in URGENT_DETAIL.
#
# Usage:  urgent-email.sh
#
# This replaces marketing-alert.sh and job-incident.sh. The second one kept
# "she has already been told" in a GitHub issue. GitHub Issues is retired, and
# a workflow run has no other memory, so this sends every time it is called:
# call it only from a step that runs when the urgent thing itself was found,
# never from a bare `if: failure()` on a job that can fail for other reasons.
# The three callers run at most daily. The Workers, which check every few
# minutes, keep their own state and send once when a problem starts and once
# when it clears.
#
# Inputs (env):
#   RESEND_API_KEY, ADMIN_EMAIL   required (the existing repo secrets)
#   URGENT_HEADLINE               ends the subject, after "Plot Update: "
#   URGENT_HAPPENED               what happened
#   URGENT_USERS                  whether people using Plot are affected
#   URGENT_AUTOMATIC              optional: what automation already did
#   URGENT_TODO                   optional: what she needs to do
#   URGENT_DETAIL                 optional: technical detail for whoever fixes it
#   RUN_URL                       optional: link to this run
#   URGENT_DRY_RUN=1              print the email instead of sending it
#
# The repository is public and so are its logs. Never put log output, a
# hostname or anything a person typed into these inputs.
set -euo pipefail

: "${URGENT_HEADLINE:?URGENT_HEADLINE is required}"
: "${URGENT_HAPPENED:?URGENT_HAPPENED is required}"
: "${URGENT_USERS:?URGENT_USERS is required}"

module="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)/supabase/functions/_shared/urgentEmail.js"
export URGENT_MODULE="$module"

# shellcheck disable=SC2016 # JavaScript, not shell: nothing here should expand.
payload="$(node --input-type=module -e '
  import { pathToFileURL } from "node:url";
  const { urgentEmail } = await import(pathToFileURL(process.env.URGENT_MODULE).href);
  const e = process.env;
  const email = urgentEmail({
    headline: e.URGENT_HEADLINE,
    happened: e.URGENT_HAPPENED,
    users: e.URGENT_USERS,
    automatic: e.URGENT_AUTOMATIC,
    todo: e.URGENT_TODO,
    detail: e.URGENT_DETAIL,
    link: e.RUN_URL,
    linkLabel: "Open the run on GitHub",
  });
  if (e.URGENT_DRY_RUN === "1") {
    process.stdout.write(`Subject: ${email.subject}\n\n${email.text}\n`);
  } else {
    process.stdout.write(JSON.stringify({ from: "Plot <hello@theplot.tv>", to: [e.ADMIN_EMAIL], ...email }));
  }
')"

if [ "${URGENT_DRY_RUN:-}" = 1 ]; then
  printf '%s\n' "$payload"
  exit 0
fi

: "${RESEND_API_KEY:?RESEND_API_KEY is required}"
: "${ADMIN_EMAIL:?ADMIN_EMAIL is required}"

response="$(mktemp)"
trap 'rm -f "$response"' EXIT
code=$(curl -sS -o "$response" -w '%{http_code}' -X POST 'https://api.resend.com/emails' \
  -H "Authorization: Bearer ${RESEND_API_KEY}" \
  -H 'Content-Type: application/json' \
  --data-binary "$payload")
if [ "$code" != 200 ] && [ "$code" != 201 ]; then
  echo "The urgent email was not sent (Resend answered ${code}): $(head -c 300 "$response")" >&2
  exit 1
fi
echo "Urgent email sent."
