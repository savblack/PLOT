#!/usr/bin/env bash
# Installs bubblewrap and lets it, and only it, create the user namespace it
# needs to sandbox the copy worker (marketing/lib/cli-runner.mjs). Run by
# .github/workflows/marketing-weekly-batch.yml on ubuntu-latest.
#
# Ubuntu 24.04 blocks unprivileged user namespaces through AppArmor
# (kernel.apparmor_restrict_unprivileged_userns=1), so a plain
# `apt install bubblewrap` fails with "setting up uid map: Permission denied".
# Rather than switching that restriction off for every program on the runner,
# this gives /usr/bin/bwrap a profile that allows `userns`, the same shape as
# the profiles Ubuntu ships for Chrome and Flatpak in /etc/apparmor.d.
#
# Ends by starting the sandbox once. If it still cannot start, the job stops
# here, before any secret-holding step, instead of failing later or running
# the copy worker without it (cli-runner refuses that too).
set -euo pipefail

sudo apt-get update -qq >/dev/null
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq bubblewrap >/dev/null

if [ "$(sysctl -n kernel.apparmor_restrict_unprivileged_userns 2>/dev/null || echo 0)" = "1" ]; then
  sudo tee /etc/apparmor.d/plot-bwrap >/dev/null <<'PROFILE'
abi <abi/4.0>,
include <tunables/global>

profile plot-bwrap /usr/bin/bwrap flags=(unconfined) {
  userns,
}
PROFILE
  sudo apparmor_parser -r /etc/apparmor.d/plot-bwrap
fi

probe() { bwrap --bind / / --dev /dev --proc /proc --unshare-pid --new-session -- /bin/true; }

if ! probe; then
  # GitHub's ubuntu-24.04 image still refused the uid map with the profile in
  # place (run 51513132106, 2026-12-24). Say what the runner has, for the log.
  echo "restrict_unprivileged_userns=$(sysctl -n kernel.apparmor_restrict_unprivileged_userns 2>/dev/null || echo unset)"
  for p in /etc/apparmor.d/*bwrap*; do [ -e "$p" ] && echo "apparmor profile: $p"; done || true
  # Last resort, on this throwaway VM only: lift the restriction for the rest
  # of the job. It does not weaken the copy worker's box. The runner user
  # already has passwordless sudo, so the restriction protects nothing here,
  # and bwrap sets no_new_privs, so the worker cannot use sudo or setuid
  # programs from inside the sandbox either way.
  echo "::notice::The bwrap AppArmor profile was not enough on this runner; lifting the unprivileged user namespace restriction for this job's VM."
  sudo sysctl -q -w kernel.apparmor_restrict_unprivileged_userns=0
fi

if ! probe; then
  echo "::error::bubblewrap cannot start on this runner, so the copy worker cannot be sandboxed. Not continuing."
  exit 1
fi
echo "bubblewrap $(bwrap --version | cut -d' ' -f2) can sandbox the copy worker."
