#!/usr/bin/env bash
# Failure alert for scheduled workflows — emails the admin via Resend.
# Inputs (env): ADMIN_EMAIL, RUN_URL, WORKFLOW_NAME, RESEND_API_KEY,
#               FAILURE_NOTE (optional), ALERT_SUBJECT (optional)
#
# This used to send through the marketing-notify function with the database
# service-role key, because GitHub's RESEND_API_KEY went stale on 2026-10-16.
# That key was replaced on 2026-11-11 and proven to send, so an alert no longer
# needs the service-role key. Do not pass it to an alert step again.
#
# ALERT_SUBJECT exists because this is no longer marketing-only — db-backup uses
# it too, and "Plot marketing: ... FAILED" would be actively misleading for a
# failed database backup. Omitting it keeps the original subject verbatim, so
# every existing caller is unaffected.
#
# ALERT_BODY follows the same precedent, for the same reason one step further:
# not every alert is a failed run. The queue watchdog fires on a healthy run
# that found nothing scheduled, where "The publish run failed." is simply false.
# Omitting it keeps the original sentence verbatim.
set -euo pipefail

payload=$(jq -n \
  --arg from "Plot <hello@theplot.tv>" \
  --arg to "$ADMIN_EMAIL" \
  --arg subject "${ALERT_SUBJECT:-Plot marketing: ${WORKFLOW_NAME} workflow FAILED}" \
  --arg html "<p>${ALERT_BODY:-The ${WORKFLOW_NAME} run failed. ${FAILURE_NOTE:-}}</p><p><a href=\"${RUN_URL}\">Open the workflow run</a></p>" \
  '{from: $from, to: [$to], subject: $subject, html: $html}')

post_email() {
  local url="$1"
  local auth="$2"
  local body="$3"
  local code
  code=$(curl -sS -o /tmp/plot-email-body -w '%{http_code}' -X POST "$url" \
    -H "Authorization: Bearer ${auth}" \
    -H "Content-Type: application/json" \
    -d "$body")
  if [[ "$code" == "200" || "$code" == "201" ]]; then
    return 0
  fi
  echo "Email post failed (${code}): $(head -c 300 /tmp/plot-email-body)" >&2
  return 1
}

if [[ -z "${RESEND_API_KEY:-}" ]] || ! post_email "https://api.resend.com/emails" "$RESEND_API_KEY" "$payload"; then
  exit 1
fi
