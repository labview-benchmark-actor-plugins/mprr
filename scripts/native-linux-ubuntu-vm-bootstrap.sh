#!/usr/bin/env bash
#
# native-linux-ubuntu-vm-bootstrap.sh  (LOCAL WIP -- NOT yet committed to mprr)
#
# Native-Linux port of the mprr WSL/Windows-VirtualBox automation
# (scripts/runInstalledRuntimeVirtualBoxVmBootstrap.js). Builds a from-zero
# Ubuntu 24.04.4 desktop VM on NATIVE Linux VirtualBox using the SAME underlying
# mechanism the mprr bootstrap uses -- `VBoxManage unattended install` -- but with
# native VBoxManage + POSIX paths instead of VBoxManage.exe + path.win32 + wslpath.
#
# It reuses the mprr GovernedProfile "ubuntu-24.04-lts-desktop-amd64" values
# (memory/cpus/disk/user/locale/timezone) so the guest matches the governed shape.
# LabVIEW 2026 Community (matching this host) is installed post-boot by a separate
# step (native-linux-install-labview.sh), keeping the VM build LabVIEW-agnostic.
#
# Secrets: the guest password is generated locally and written to a 0600 receipt
# file; it is NEVER printed to stdout or embedded in this script.
#
set -euo pipefail

# --- governed profile (mirror of mprr GovernedProfiles ubuntu-24.04-lts-desktop-amd64) ---
VM_NAME="${LBA_VM_NAME:-actor-ubuntu-24.04.4}"
BASEFOLDER="${LBA_VM_BASEFOLDER:-/run/media/sergio/VIHS-STORE/lba-vagrant/VirtualBox VMs}"
ISO="${LBA_UBUNTU_ISO:-/run/media/sergio/VIHS-STORE/lba-vagrant/isos/ubuntu-24.04.4-desktop-amd64.iso}"
ISO_SHA256_EXPECTED="3a4c9877b483ab46d7c3fbe165a0db275e1ae3cfe56a5657e5a47c2f99a99d1e"
DISK_MB="${LBA_VM_DISK_MB:-81920}"
MEM_MB="${LBA_VM_MEM_MB:-12288}"
CPUS="${LBA_VM_CPUS:-6}"
OSTYPE_ID="${LBA_VM_OSTYPE:-Ubuntu24_LTS_64}"
# Default guest identity is "actor"; rename any of these on bootstrap via the LBA_VM_* env vars.
GUEST_USER="${LBA_VM_USER:-actor}"
GUEST_FULLNAME="${LBA_VM_FULLNAME:-$GUEST_USER}"   # login-screen display name (GECOS); follows the username
GUEST_HOSTNAME="${LBA_VM_HOSTNAME:-actor}"
GUEST_LOCALE="${LBA_VM_LOCALE:-en_US.UTF-8}"
GUEST_TZ="${LBA_VM_TZ:-America/Los_Angeles}"
START_MODE="${LBA_VM_START:-headless}"   # headless | gui

VBOXMANAGE="${VIHS_VBOXMANAGE_COMMAND:-VBoxManage}"
VM_DIR="${BASEFOLDER}/${VM_NAME}"
DISK_PATH="${VM_DIR}/disk.vdi"
CRED_FILE="${VM_DIR}/.vm-credentials"        # 0600 receipt (password lives here only)
RECEIPT_FILE="${VM_DIR}/bootstrap-receipt.json"

log() { printf '[bootstrap] %s\n' "$*"; }
fail() { printf '[bootstrap][ERROR] %s\n' "$*" >&2; exit 1; }

# --- preflight ---
command -v "$VBOXMANAGE" >/dev/null 2>&1 || fail "VBoxManage not found (set VIHS_VBOXMANAGE_COMMAND)."
log "VirtualBox: $("$VBOXMANAGE" --version)"

[[ -f "$ISO" ]] || fail "Ubuntu ISO not found at: $ISO"
log "Verifying ISO SHA256..."
ISO_SHA256_ACTUAL="$(sha256sum "$ISO" | awk '{print $1}')"
[[ "$ISO_SHA256_ACTUAL" == "$ISO_SHA256_EXPECTED" ]] \
  || fail "ISO SHA256 mismatch: expected $ISO_SHA256_EXPECTED got $ISO_SHA256_ACTUAL"
log "ISO SHA256 OK ($ISO_SHA256_ACTUAL)."

"$VBOXMANAGE" list ostypes | grep -qw "${OSTYPE_ID}" \
  || fail "OS type '$OSTYPE_ID' unknown to this VirtualBox."

if "$VBOXMANAGE" showvminfo "$VM_NAME" >/dev/null 2>&1; then
  fail "VM '$VM_NAME' already exists. Delete it first: $VBOXMANAGE unattended install is not idempotent. (VBoxManage unregistervm \"$VM_NAME\" --delete)"
fi

mkdir -p "$BASEFOLDER"

# --- credentials: the FIRST-LOGIN password lives in the 0600 CRED_FILE, read at bootstrap ---
# PRE-CREATE $CRED_FILE with a known first-login password to have it read as-is (never overwritten);
# otherwise a random one is generated + stored there. Either way the owner can read it to log in the
# first time, and the guest user can change it with `passwd` afterwards. The value is never echoed.
mkdir -p "$VM_DIR"
if [[ ! -f "$CRED_FILE" ]]; then
  umask 077
  GEN_PW="$(openssl rand -base64 18 2>/dev/null || head -c 18 /dev/urandom | base64)"
  printf '%s' "$GEN_PW" > "$CRED_FILE"
  unset GEN_PW
  chmod 600 "$CRED_FILE"
  log "Generated guest password -> $CRED_FILE (0600). Read it there to log in; it is not printed."
else
  chmod 600 "$CRED_FILE"
  log "Using the pre-supplied first-login password from $CRED_FILE (0600). It is not printed."
fi

# --- VM lifecycle (native VBoxManage, POSIX paths) ---
log "createvm $VM_NAME (ostype $OSTYPE_ID) basefolder $BASEFOLDER"
"$VBOXMANAGE" createvm --name "$VM_NAME" --ostype "$OSTYPE_ID" --basefolder "$BASEFOLDER" --register

log "modifyvm: mem ${MEM_MB} cpus ${CPUS}, nat nic, vmsvga, bios"
"$VBOXMANAGE" modifyvm "$VM_NAME" \
  --memory "$MEM_MB" --cpus "$CPUS" --vram 128 \
  --graphicscontroller vmsvga --firmware bios \
  --boot1 disk --boot2 dvd --boot3 none --boot4 none \
  --nic1 nat --nictype1 82540EM \
  --natpf1 "ssh,tcp,127.0.0.1,${LBA_SSH_PORT:-2222},,22" \
  --audio-driver none --clipboard-mode disabled --draganddrop disabled \
  --mouse ps2 --keyboard ps2 --rtcuseutc on

log "createmedium disk ${DISK_MB}MB -> $DISK_PATH"
"$VBOXMANAGE" createmedium disk --filename "$DISK_PATH" --size "$DISK_MB" --format VDI

log "storagectl SATA + attach system disk"
"$VBOXMANAGE" storagectl "$VM_NAME" --name "SATA" --add sata --controller IntelAhci --portcount 2 --bootable on
"$VBOXMANAGE" storageattach "$VM_NAME" --storagectl "SATA" --port 0 --device 0 --type hdd --medium "$DISK_PATH"

# --- Guest Additions: install ONLY if the host has the GA ISO (not required for LabVIEW) ---
GA_ISO="${LBA_GA_ISO:-}"
if [[ -z "$GA_ISO" ]]; then
  for c in /usr/share/virtualbox/VBoxGuestAdditions.iso /usr/lib/virtualbox/additions/VBoxGuestAdditions.iso /opt/VirtualBox/VBoxGuestAdditions.iso; do
    [[ -f "$c" ]] && GA_ISO="$c" && break
  done
fi
ADDITIONS_ARGS=()
if [[ -n "$GA_ISO" && -f "$GA_ISO" ]]; then
  ADDITIONS_ARGS=(--install-additions "--additions-iso=$GA_ISO")
  log "Guest Additions ISO: $GA_ISO"
else
  log "WARNING: no Guest Additions ISO on host -- skipping it (not required for LabVIEW; guest can apt-install virtualbox-guest-x11 later)."
fi

# Make the headless, GA-less guest SSH-reachable by installing openssh-server post-install.
# (VBox --script-template chokes on its own @@VBOX_COND_*@@ markers, so use --post-install-command
# against the stock template instead.) Runs in-target after the base install.
SSH_POST_INSTALL="${LBA_SSH_POST_INSTALL:-apt-get update && apt-get install -y openssh-server}"
POST_INSTALL_ARGS=()
if [[ -n "$SSH_POST_INSTALL" ]]; then
  POST_INSTALL_ARGS=("--post-install-command=$SSH_POST_INSTALL")
  log "Post-install command (SSH reachability): $SSH_POST_INSTALL"
fi

# --- unattended install (native VBox subiquity autoinstall) ---
log "unattended install (Ubuntu subiquity autoinstall), start=$START_MODE"
"$VBOXMANAGE" unattended install "$VM_NAME" \
  --iso="$ISO" \
  --user="$GUEST_USER" \
  --full-user-name="$GUEST_FULLNAME" \
  --user-password-file="$CRED_FILE" \
  "${ADDITIONS_ARGS[@]}" \
  "${POST_INSTALL_ARGS[@]}" \
  --locale="${GUEST_LOCALE%.*}" \
  --time-zone="$GUEST_TZ" \
  --hostname="${GUEST_HOSTNAME}.local" \
  --start-vm="$START_MODE"

# --- receipt ---
cat > "$RECEIPT_FILE" <<JSON
{
  "schema": "lba/native-linux-ubuntu-vm-bootstrap@v1",
  "vmName": "${VM_NAME}",
  "provider": "virtualbox",
  "host": "native-linux",
  "ostype": "${OSTYPE_ID}",
  "vmDir": "${VM_DIR}",
  "diskPath": "${DISK_PATH}",
  "iso": "${ISO}",
  "isoSha256": "${ISO_SHA256_EXPECTED}",
  "memMB": ${MEM_MB},
  "cpus": ${CPUS},
  "diskMB": ${DISK_MB},
  "guestUser": "${GUEST_USER}",
  "guestHostname": "${GUEST_HOSTNAME}.local",
  "credentialsFile": "${CRED_FILE}",
  "startMode": "${START_MODE}",
  "recordedAt": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
  "note": "From-zero Ubuntu 24.04.4 desktop VM (native-Linux port of mprr runInstalledRuntimeVirtualBoxVmBootstrap.js via VBoxManage unattended install). LabVIEW installed post-boot."
}
JSON

log "DONE. Unattended install started ($START_MODE). Receipt: $RECEIPT_FILE"
log "Watch progress: $VBOXMANAGE showvminfo \"$VM_NAME\" --machinereadable | grep -E 'VMState='"
