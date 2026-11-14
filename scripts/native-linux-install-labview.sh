#!/usr/bin/env bash
#
# native-linux-install-labview.sh  (LOCAL WIP -- NOT yet committed to mprr)
#
# Installs LabVIEW 2026 Community on an Ubuntu 24.04 (noble) guest, mirroring the
# maintainer host's setup: the NI LabVIEW 2026 community apt repo + keyring, then
# `apt-get install` the community metapackage. Intended to run INSIDE the guest as
# root (sudo) after the from-zero Ubuntu VM built by native-linux-ubuntu-vm-bootstrap.sh
# is up.
#
# The NI keyring is a PUBLIC PGP key (not a secret). Provide it via $NI_KEYRING
# (default: ni-labview-2026-noble-community.asc next to this script), copied from
# the host at /usr/share/keyrings/ni-labview-2026-noble-community.asc.
#
# LICENSING NOTE: LabVIEW Community Edition is free for non-commercial use; the
# operator handles any account/activation. This script only installs the packages.
#
set -euo pipefail

NI_KEYRING_SRC="${NI_KEYRING:-$(dirname "$(readlink -f "$0")")/ni-labview-2026-noble-community.asc}"
NI_KEYRING_DST="/usr/share/keyrings/ni-labview-2026-noble-community.asc"
NI_LIST="/etc/apt/sources.list.d/ni-labview-2026-noble-community.list"
NI_REPO="${NI_REPO:-https://download.ni.com/ni-linux-desktop/LabVIEW/2026/Q1/f1/community/deb/ni-labview-2026/noble}"
NI_SUITE="ni-labview-2026"
LV_METAPACKAGE="${LV_METAPACKAGE:-ni-labview-2026-community}"

log() { printf '[install-labview] %s\n' "$*"; }
fail() { printf '[install-labview][ERROR] %s\n' "$*" >&2; exit 1; }

[[ $EUID -eq 0 ]] || fail "run as root (sudo)."
[[ -f "$NI_KEYRING_SRC" ]] || fail "NI keyring not found at: $NI_KEYRING_SRC (copy it from the host /usr/share/keyrings/)."

. /etc/os-release 2>/dev/null || true
[[ "${VERSION_CODENAME:-}" == "noble" ]] || log "WARNING: guest codename is '${VERSION_CODENAME:-unknown}', repo pins 'noble' (Ubuntu 24.04)."

log "Installing NI keyring -> $NI_KEYRING_DST"
install -m 0644 "$NI_KEYRING_SRC" "$NI_KEYRING_DST"

log "Writing NI apt source -> $NI_LIST"
printf 'deb [signed-by=%s] %s noble %s\n' "$NI_KEYRING_DST" "$NI_REPO" "$NI_SUITE" > "$NI_LIST"

export DEBIAN_FRONTEND=noninteractive
log "apt-get update (NI repo)"
apt-get update

log "apt-get install $LV_METAPACKAGE (pulls the LabVIEW 2026 community stack)"
apt-get install -y "$LV_METAPACKAGE"

log "Verifying install..."
for p in /usr/local/natinst/LabVIEW-2026-64 /usr/local/bin/labview64 /usr/local/bin/LabVIEWCLI; do
  [[ -e "$p" ]] && log "  present: $p" || log "  MISSING: $p"
done
dpkg -l | awk '/labview-2026/{print "  " $2, $3}'

log "DONE. LabVIEW 2026 Community installed (matches the maintainer host)."
