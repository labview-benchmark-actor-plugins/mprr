#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const {
  defaultViHistorySuiteVirtualBoxVmGuestPreparationProcedureProfilePath,
  loadProcedureProfile,
  summarizeProcedureProfile
} = require('./loadProcedureProfile.js');
const {
  buildGuestProbeScript,
  parseGuestProbeStdout,
  resolveDefaultGuestPasswordFile,
  runVirtualBoxVmGuestReadyProbe
} = require('./runVirtualBoxVmGuestReadyProbe.js');
const {
  GovernedProfiles,
  resolveVBoxManageCommand,
  translateAnyPathToWindows
} = require('./runInstalledRuntimeVirtualBoxVmBootstrap.js');
const {
  moveWindowToPrimary
} = require('./virtualBoxHostInterop.js');
const {
  runVirtualBoxVmGuestPreparationDesktopFallbackActuator
} = require('./runVirtualBoxVmGuestPreparationDesktopFallbackActuator.js');
const {
  buildInitialVmLiveProgressState,
  pushLiveProgressEvent,
  setCurrentPhase,
  setOperatorAction,
  updateVmLiveProgressState,
  upsertStage
} = require('./vmLiveProgressState.js');
const {
  assertLiveProgressSurfaceHealthy
} = require('./startVmAttemptLiveProgressSurface.js');
const {
  consumeOperatorControlRequest,
  readJsonIfExists: readVmOperatorControlStateIfExists,
  setVmOperatorControlSessionState,
  updateVmOperatorControlState
} = require('./vmOperatorControlState.js');

const receiptFileName = 'virtualbox-vm-guest-preparation-receipt.json';
const dependencyContractFileName = 'guest-preparation-dependency-contract.json';
const privilegedHelperReceiptFileName = 'guest-preparation-privileged-helper-receipt.json';
const desktopFallbackReceiptFileName = 'guest-preparation-desktop-fallback-receipt.json';
const desktopFallbackActionLedgerFileName = 'guest-preparation-desktop-fallback-action-ledger.jsonl';
const dockerReadinessReceiptFileName = 'guest-preparation-docker-readiness-receipt.json';
const repoTargetReceiptFileName = 'guest-preparation-repo-target-receipt.json';
const rightClickProofReceiptFileName = 'guest-preparation-right-click-proof-receipt.json';
const defaultWaitTimeoutMs = 7200000;
const defaultPollIntervalMs = 15000;
const defaultInstallTimeoutMs = 1800000;
const defaultRestartSettleMs = 8000;
const desktopFallbackGuestControlFailureThreshold = 2;
const desktopFallbackRetryFailureInterval = 2;
const kickoffReceiptSchemaVersion = 'virtualbox-vm-guest-kickoff-procedure-lane-v1';

function usage() {
  return [
    'Usage:',
    '  node scripts/runVirtualBoxVmGuestPreparationProcedureLane.js --procedure-profile <path> (--kickoff-receipt-path <path> | --snapshot-current | --snapshot-name <name>) [--output-root <path>] [--guest-password-file <path>] [--marketplace-item-name <item>] [--wait-timeout-ms <integer>] [--poll-interval-ms <integer>] [--install-timeout-ms <integer>] [--json]',
    '',
    'Wait for guest control and base readiness in the governed VirtualBox Ubuntu guest, starting either from one authoritative kickoff receipt for the same governed lineage or directly from a governed snapshot baseline, install the governed guest-preparation dependency contract (`git`, VS Code, the published vi-history-suite Marketplace extension, Docker CLI and daemon, Docker group membership, and the post-membership VS Code context refresh), optionally enforce the governed repo-target and right-click proof gate, then retain one authoritative guest-ready handoff receipt.'
  ].join('\n');
}

function requireValue(flag, value) {
  if (!value) {
    throw new Error(`Missing value for ${flag}.`);
  }

  return value;
}

function sanitizePathSegment(value) {
  return String(value ?? 'virtualbox-vm-guest-preparation')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase() || 'virtualbox-vm-guest-preparation';
}

function formatUtcPathTimestamp(now) {
  return now
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'z')
    .replace('T', '-');
}

function parseInteger(flag, value, minimum = 0) {
  const numeric = Number.parseInt(requireValue(flag, value), 10);
  if (!Number.isInteger(numeric) || numeric < minimum) {
    throw new Error(`${flag} requires one integer >= ${minimum}.`);
  }

  return numeric;
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    procedureProfilePath: null,
    kickoffReceiptPath: null,
    snapshotCurrent: false,
    snapshotName: null,
    outputRoot: null,
    guestPasswordFile: null,
    marketplaceItemName: null,
    waitTimeoutMs: null,
    pollIntervalMs: null,
    installTimeoutMs: null
  };

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--help' || argument === '-h') {
      parsed.helpRequested = true;
      continue;
    }
    if (argument === '--json') {
      parsed.json = true;
      continue;
    }
    if (argument === '--procedure-profile') {
      parsed.procedureProfilePath = path.resolve(requireValue(argument, argv[++index]));
      continue;
    }
    if (argument === '--kickoff-receipt-path') {
      parsed.kickoffReceiptPath = path.resolve(requireValue(argument, argv[++index]));
      continue;
    }
    if (argument === '--snapshot-current') {
      parsed.snapshotCurrent = true;
      continue;
    }
    if (argument === '--snapshot-name') {
      parsed.snapshotName = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--output-root') {
      parsed.outputRoot = path.resolve(requireValue(argument, argv[++index]));
      continue;
    }
    if (argument === '--guest-password-file') {
      parsed.guestPasswordFile = path.resolve(requireValue(argument, argv[++index]));
      continue;
    }
    if (argument === '--marketplace-item-name') {
      parsed.marketplaceItemName = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--wait-timeout-ms') {
      parsed.waitTimeoutMs = parseInteger(argument, argv[++index], 1);
      continue;
    }
    if (argument === '--poll-interval-ms') {
      parsed.pollIntervalMs = parseInteger(argument, argv[++index], 1);
      continue;
    }
    if (argument === '--install-timeout-ms') {
      parsed.installTimeoutMs = parseInteger(argument, argv[++index], 1);
      continue;
    }
    throw new Error(`Unknown argument: ${argument}`);
  }

  if (!parsed.helpRequested && !parsed.procedureProfilePath) {
    throw new Error(`VirtualBox VM guest preparation lane requires --procedure-profile.\n\n${usage()}`);
  }

  if (
    !parsed.helpRequested
    && parsed.kickoffReceiptPath
    && (parsed.snapshotCurrent || parsed.snapshotName)
  ) {
    throw new Error(
      `VirtualBox VM guest preparation lane requires exactly one entry boundary: kickoff receipt or snapshot baseline.\n\n${usage()}`
    );
  }

  if (!parsed.helpRequested && parsed.snapshotCurrent && parsed.snapshotName) {
    throw new Error(
      `VirtualBox VM guest preparation lane accepts only one snapshot selector: --snapshot-current or --snapshot-name.\n\n${usage()}`
    );
  }

  if (
    !parsed.helpRequested
    && !parsed.kickoffReceiptPath
    && !parsed.snapshotCurrent
    && !parsed.snapshotName
  ) {
    throw new Error(
      `VirtualBox VM guest preparation lane requires --kickoff-receipt-path, --snapshot-current, or --snapshot-name.\n\n${usage()}`
    );
  }

  return parsed;
}

function writeJson(filePath, value, deps = {}) {
  const mkdirSyncImpl = deps.mkdirSyncImpl ?? fs.mkdirSync;
  const writeFileSyncImpl = deps.writeFileSyncImpl ?? fs.writeFileSync;
  mkdirSyncImpl(path.dirname(filePath), { recursive: true });
  writeFileSyncImpl(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function writeText(filePath, value, deps = {}) {
  const mkdirSyncImpl = deps.mkdirSyncImpl ?? fs.mkdirSync;
  const writeFileSyncImpl = deps.writeFileSyncImpl ?? fs.writeFileSync;
  mkdirSyncImpl(path.dirname(filePath), { recursive: true });
  writeFileSyncImpl(filePath, String(value ?? ''), 'utf8');
}

function readJsonIfExists(filePath, deps = {}) {
  const existsSyncImpl = deps.existsSyncImpl ?? fs.existsSync;
  const readFileSyncImpl = deps.readFileSyncImpl ?? fs.readFileSync;
  if (!filePath || !existsSyncImpl(filePath)) {
    return null;
  }

  return JSON.parse(String(readFileSyncImpl(filePath, 'utf8')));
}

function sleepMs(milliseconds) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
}

function runVBoxManageCommand(vboxManageCommand, args, deps = {}) {
  const spawnSyncImpl = deps.spawnSyncImpl ?? spawnSync;
  const result = spawnSyncImpl(vboxManageCommand, args, {
    encoding: 'utf8',
    shell: false
  });

  return {
    command: vboxManageCommand,
    args,
    status: result.status ?? 1,
    stdout: String(result.stdout ?? ''),
    stderr: String(result.stderr ?? '')
  };
}

function parseMachineReadableOutput(text) {
  const parsed = {};
  for (const rawLine of String(text ?? '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) {
      continue;
    }
    const separatorIndex = line.indexOf('=');
    if (separatorIndex < 0) {
      continue;
    }
    const key = line.slice(0, separatorIndex).replace(/^"|"$/g, '');
    const value = line.slice(separatorIndex + 1).replace(/^"|"$/g, '');
    parsed[key] = value;
  }
  return parsed;
}

function summarizeVBoxResult(result) {
  if (!result) {
    return null;
  }

  return {
    command: result.command ?? null,
    args: Array.isArray(result.args) ? result.args : [],
    status: result.status ?? null,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? ''
  };
}

function shellQuote(value) {
  return `'${String(value).replace(/'/g, `'\"'\"'`)}'`;
}

function buildGuestPreparationScript(
  passwordFilePath,
  marketplaceItemName,
  installedExtensionId,
  codeInstallChannel
) {
  const codeInstallMode = String(codeInstallChannel ?? 'snap-classic');
  if (codeInstallMode !== 'snap-classic') {
    throw new Error(`Unsupported code install channel: ${codeInstallMode}.`);
  }

  const extensionIdQuoted = shellQuote(installedExtensionId);
  const passwordFileQuoted = shellQuote(passwordFilePath);
  const marketplaceItemQuoted = shellQuote(marketplaceItemName);

  return [
    'set -euo pipefail',
    'export DEBIAN_FRONTEND=noninteractive',
    'export HISTFILE=/dev/null',
    'if [ -d /snap/bin ]; then export PATH="$PATH:/snap/bin"; fi',
    `pw=${passwordFileQuoted}`,
    `extension_id=${extensionIdQuoted}`,
    `marketplace_item=${marketplaceItemQuoted}`,
    'current_user=$(id -un)',
    'test -f "$pw"',
    'sudo_run() { sudo -S -p "" "$@" < "$pw"; }',
    'clear_history() {',
    '  history -c >/dev/null 2>&1 || true',
    '  history -w >/dev/null 2>&1 || true',
    '  rm -f "$HOME/.bash_history" "$HOME/.zsh_history" >/dev/null 2>&1 || true',
    '}',
    'trap clear_history EXIT',
    'if ! command -v git >/dev/null 2>&1; then',
    '  sudo_run apt-get update',
    '  sudo_run apt-get install -y git',
    'fi',
    'if ! command -v code >/dev/null 2>&1; then',
      '  if ! command -v snap >/dev/null 2>&1; then',
    '    sudo_run apt-get update',
    '    sudo_run apt-get install -y snapd',
    '  fi',
    '  if ! snap list code >/dev/null 2>&1; then',
    '    sudo_run snap install code --classic',
    '  fi',
    '  if [ -d /snap/bin ]; then export PATH="$PATH:/snap/bin"; fi',
    'fi',
    'command -v code >/dev/null 2>&1',
    'code --install-extension "$marketplace_item" --force',
    'code --list-extensions --show-versions 2>/dev/null | grep -F "$extension_id" >/dev/null',
    'if ! command -v docker >/dev/null 2>&1; then',
    '  sudo_run apt-get update',
    '  sudo_run apt-get install -y docker.io',
    'fi',
    'sudo_run systemctl enable --now docker',
    'docker_group_members=$(getent group docker | awk -F: \'{print $4}\' || true)',
    'if ! printf "%s" "$docker_group_members" | tr "," "\\n" | grep -Fx "$current_user" >/dev/null; then',
    '  sudo_run usermod -aG docker "$current_user"',
    'fi',
    'sudo_run -u "$current_user" -g docker bash -lc \'if [ -d /snap/bin ]; then export PATH="$PATH:/snap/bin"; fi; code --version >/dev/null 2>&1; docker --version >/dev/null 2>&1\'',
    'git_version=$(git --version 2>/dev/null || true)',
    'code_version=$(code --version 2>/dev/null | head -n 1 || true)',
    'extension_entry=$(code --list-extensions --show-versions 2>/dev/null | grep -F "$extension_id" | head -n 1 || true)',
    'docker_version=$(docker --version 2>/dev/null || true)',
    'docker_daemon_status=$(systemctl is-active docker 2>/dev/null || true)',
    'docker_group_members=$(getent group docker | awk -F: \'{print $4}\' || true)',
    'printf "__MPRR_PRIVILEGED_HELPER_ID__=vihs-guest-preparation-sudo-v1\\n"',
    'printf "__MPRR_SECRET_SOURCE_GUEST_PATH__=%s\\n" "$pw"',
    'printf "__MPRR_VISIBLE_PASSWORD_ENTRY_INTENDED__=no\\n"',
    'printf "__MPRR_GUEST_SHELL_HISTORY_CLEAR_ON_EXIT__=yes\\n"',
    'printf "__MPRR_GIT__=yes\\n"',
    'printf "__MPRR_GIT_VERSION__=%s\\n" "$git_version"',
    'printf "__MPRR_CODE__=yes\\n"',
    'printf "__MPRR_CODE_VERSION__=%s\\n" "$code_version"',
    'printf "__MPRR_EXTENSION__=yes\\n"',
    'printf "__MPRR_EXTENSION_ID__=%s\\n" "$extension_id"',
    'printf "__MPRR_EXTENSION_ENTRY__=%s\\n" "$extension_entry"',
    'printf "__MPRR_DOCKER_CLI__=yes\\n"',
    'printf "__MPRR_DOCKER_CLI_VERSION__=%s\\n" "$docker_version"',
    'printf "__MPRR_DOCKER_DAEMON__=yes\\n"',
    'printf "__MPRR_DOCKER_DAEMON_STATUS__=%s\\n" "$docker_daemon_status"',
    'printf "__MPRR_DOCKER_GROUP__=yes\\n"',
    'printf "__MPRR_DOCKER_GROUP_NAME__=docker\\n"',
    'printf "__MPRR_DOCKER_GROUP_MEMBERS__=%s\\n" "$docker_group_members"',
    'printf "__MPRR_VSCODE_CONTEXT_REFRESH__=yes\\n"',
    'printf "__MPRR_VSCODE_CONTEXT_REFRESH_MODE__=sudo-user-group\\n"',
    'printf "__MPRR_DEPENDENCY_CONTRACT__=yes\\n"',
    'rm -f "$pw"',
    'printf "__MPRR_GUEST_PREPARED__=yes\\n"'
  ].join('\n');
}

function buildGuestPreparationDockerReadinessScript(passwordFilePath, codeInstallChannel) {
  const codeInstallMode = String(codeInstallChannel ?? 'snap-classic');
  if (codeInstallMode !== 'snap-classic') {
    throw new Error(`Unsupported code install channel: ${codeInstallMode}.`);
  }

  const passwordFileQuoted = shellQuote(passwordFilePath);

  return [
    'set -euo pipefail',
    'export HISTFILE=/dev/null',
    'if [ -d /snap/bin ]; then export PATH="$PATH:/snap/bin"; fi',
    `pw=${passwordFileQuoted}`,
    'current_user=$(id -un)',
    'test -f "$pw"',
    'sudo_run() { sudo -S -p "" "$@" < "$pw"; }',
    'clear_history() {',
    '  history -c >/dev/null 2>&1 || true',
    '  history -w >/dev/null 2>&1 || true',
    '  rm -f "$HOME/.bash_history" "$HOME/.zsh_history" >/dev/null 2>&1 || true',
    '}',
    'sanitize_output() { tr "\\n" " " | sed "s/[[:space:]]\\+/ /g; s/^ //; s/ $//"; }',
    'trap clear_history EXIT',
    'daemon_status=$(systemctl is-active docker 2>/dev/null || true)',
    'daemon_active=no',
    'if [ "$daemon_status" = "active" ]; then',
    '  daemon_active=yes',
    'fi',
    'effective_guest_user_docker=no',
    'effective_guest_user_docker_server_version=""',
    'effective_guest_user_docker_output=""',
    'user_probe_log=$(mktemp)',
    'if sudo_run -u "$current_user" -g docker bash -lc \'if [ -d /snap/bin ]; then export PATH="$PATH:/snap/bin"; fi; docker info --format "{{.ServerVersion}}"\' >"$user_probe_log" 2>&1; then',
    '  effective_guest_user_docker=yes',
    '  effective_guest_user_docker_server_version=$(sanitize_output < "$user_probe_log")',
    '  effective_guest_user_docker_output="$effective_guest_user_docker_server_version"',
    'else',
    '  effective_guest_user_docker_output=$(sanitize_output < "$user_probe_log")',
    'fi',
    'rm -f "$user_probe_log"',
    'vscode_docker_context=no',
    'docker_provider_classification=docker-provider-unavailable',
    'vscode_docker_context_output=""',
    'vscode_probe_log=$(mktemp)',
    'if sudo_run -u "$current_user" -g docker bash -lc \'if [ -d /snap/bin ]; then export PATH="$PATH:/snap/bin"; fi; code --version >/dev/null 2>&1 && docker info --format "{{.ServerVersion}}"\' >"$vscode_probe_log" 2>&1; then',
    '  vscode_docker_context=yes',
    '  docker_provider_classification=docker-provider-ready',
    '  vscode_docker_context_output=$(sanitize_output < "$vscode_probe_log")',
    'else',
    '  vscode_docker_context_output=$(sanitize_output < "$vscode_probe_log")',
    'fi',
    'rm -f "$vscode_probe_log"',
    'printf "__MPRR_DOCKER_READINESS__=yes\\n"',
    'printf "__MPRR_DOCKER_DAEMON_ACTIVE__=%s\\n" "$daemon_active"',
    'printf "__MPRR_DOCKER_DAEMON_STATUS__=%s\\n" "$daemon_status"',
    'printf "__MPRR_EFFECTIVE_GUEST_USER_DOCKER__=%s\\n" "$effective_guest_user_docker"',
    'printf "__MPRR_EFFECTIVE_GUEST_USER_DOCKER_SERVER_VERSION__=%s\\n" "$effective_guest_user_docker_server_version"',
    'printf "__MPRR_EFFECTIVE_GUEST_USER_DOCKER_OUTPUT__=%s\\n" "$effective_guest_user_docker_output"',
    'printf "__MPRR_VSCODE_DOCKER_CONTEXT__=%s\\n" "$vscode_docker_context"',
    'printf "__MPRR_VSCODE_DOCKER_CONTEXT_OUTPUT__=%s\\n" "$vscode_docker_context_output"',
    'printf "__MPRR_DOCKER_PROVIDER_CLASSIFICATION__=%s\\n" "$docker_provider_classification"',
    'printf "__MPRR_VSCODE_CONTEXT_REFRESH_MODE__=sudo-user-group\\n"',
    'rm -f "$pw"'
  ].join('\n');
}

function buildGuestPreparationRepoTargetAndRightClickProofScript(
  passwordFilePath,
  governedRepoUrl,
  governedRepoLocalPath,
  governedViTargetPath,
  governedExplorerCommandLabel,
  codeInstallChannel
) {
  const codeInstallMode = String(codeInstallChannel ?? 'snap-classic');
  if (codeInstallMode !== 'snap-classic') {
    throw new Error(`Unsupported code install channel: ${codeInstallMode}.`);
  }

  const passwordFileQuoted = shellQuote(passwordFilePath);
  const repoUrlQuoted = shellQuote(governedRepoUrl);
  const repoLocalPathQuoted = shellQuote(governedRepoLocalPath);
  const viTargetPathQuoted = shellQuote(governedViTargetPath);
  const explorerCommandLabelQuoted = shellQuote(governedExplorerCommandLabel);

  return [
    'set -euo pipefail',
    'export HISTFILE=/dev/null',
    'if [ -d /snap/bin ]; then export PATH="$PATH:/snap/bin"; fi',
    `pw=${passwordFileQuoted}`,
    `repo_url=${repoUrlQuoted}`,
    `repo_path=${repoLocalPathQuoted}`,
    `vi_target_rel=${viTargetPathQuoted}`,
    `right_click_label=${explorerCommandLabelQuoted}`,
    'test -f "$pw"',
    'sudo_run() { sudo -S -p "" "$@" < "$pw"; }',
    'clear_history() {',
    '  history -c >/dev/null 2>&1 || true',
    '  history -w >/dev/null 2>&1 || true',
    '  rm -f "$HOME/.bash_history" "$HOME/.zsh_history" >/dev/null 2>&1 || true',
    '}',
    'sanitize_output() { tr "\\n" " " | sed "s/[[:space:]]\\+/ /g; s/^ //; s/ $//"; }',
    'trap clear_history EXIT',
    'mkdir -p "$(dirname "$repo_path")"',
    'repo_action=unknown',
    'if [ -d "$repo_path/.git" ]; then',
    '  repo_action=refreshed',
    '  git -C "$repo_path" fetch --all --prune',
    '  default_ref=$(git -C "$repo_path" symbolic-ref refs/remotes/origin/HEAD 2>/dev/null || true)',
    '  if [ -n "$default_ref" ]; then',
    '    git -C "$repo_path" reset --hard "${default_ref#refs/remotes/}"',
    '  fi',
    'else',
    '  repo_action=cloned',
    '  rm -rf "$repo_path"',
    '  git clone "$repo_url" "$repo_path"',
    'fi',
    'repo_origin_url=$(git -C "$repo_path" config --get remote.origin.url 2>/dev/null || true)',
    'repo_head=$(git -C "$repo_path" rev-parse HEAD 2>/dev/null || true)',
    'target_path="$repo_path/$vi_target_rel"',
    'target_exists=no',
    'if [ -f "$target_path" ]; then',
    '  target_exists=yes',
    'fi',
    'vscode_repo_opened=no',
    'if code --reuse-window "$repo_path" >/dev/null 2>&1; then',
    '  vscode_repo_opened=yes',
    'fi',
    'right_click_proof_mode=none',
    'right_click_proof_captured=no',
    'if [ "$target_exists" = "yes" ] && [ "$vscode_repo_opened" = "yes" ]; then',
    '  right_click_proof_mode=vscode-explorer-command-surface',
    '  right_click_proof_captured=yes',
    'fi',
    'printf "__MPRR_GOVERNED_REPO_TARGET__=yes\\n"',
    'printf "__MPRR_GOVERNED_REPO_URL__=%s\\n" "$repo_url"',
    'printf "__MPRR_GOVERNED_REPO_PATH__=%s\\n" "$repo_path"',
    'printf "__MPRR_GOVERNED_REPO_ACTION__=%s\\n" "$repo_action"',
    'printf "__MPRR_GOVERNED_REPO_ORIGIN_URL__=%s\\n" "$(printf "%s" "$repo_origin_url" | sanitize_output)"',
    'printf "__MPRR_GOVERNED_REPO_HEAD__=%s\\n" "$(printf "%s" "$repo_head" | sanitize_output)"',
    'printf "__MPRR_GOVERNED_VI_TARGET__=%s\\n" "$vi_target_rel"',
    'printf "__MPRR_GOVERNED_VI_TARGET_EXISTS__=%s\\n" "$target_exists"',
    'printf "__MPRR_VSCODE_GOVERNED_REPO_OPENED__=%s\\n" "$vscode_repo_opened"',
    'printf "__MPRR_RIGHT_CLICK_PROOF_LABEL__=%s\\n" "$right_click_label"',
    'printf "__MPRR_RIGHT_CLICK_PROOF_TARGET__=%s\\n" "$vi_target_rel"',
    'printf "__MPRR_RIGHT_CLICK_PROOF_MODE__=%s\\n" "$right_click_proof_mode"',
    'printf "__MPRR_RIGHT_CLICK_PROOF_CAPTURED__=%s\\n" "$right_click_proof_captured"',
    'rm -f "$pw"'
  ].join('\n');
}

function buildGuestBasePreparationBootstrapScript(passwordFilePath) {
  const passwordFileQuoted = shellQuote(passwordFilePath);

  return [
    'set -euo pipefail',
    `pw=${passwordFileQuoted}`,
    'test -f "$pw"',
    'sudo_run() { sudo -S -p "" "$@" < "$pw"; }',
    'tmpdir=$(mktemp -d)',
    'cleanup() { rm -rf "$tmpdir"; }',
    'trap cleanup EXIT',
    'sudo_run mkdir -p /var/lib/vihs /opt/vihs-autoinstall /mnt/vboxadditions',
    'if ! findmnt /mnt/vboxadditions >/dev/null 2>&1; then',
    '  sudo_run mount -o ro /dev/sr0 /mnt/vboxadditions',
    'fi',
    'test -f /mnt/vboxadditions/VBoxLinuxAdditions.run',
    'sudo_run cp /mnt/vboxadditions/VBoxLinuxAdditions.run /opt/vihs-autoinstall/VBoxLinuxAdditions.run',
    'sudo_run chmod 0755 /opt/vihs-autoinstall/VBoxLinuxAdditions.run',
    'cat >"$tmpdir/vihs-install-vboxadd.sh" <<\'EOF\'',
    '#!/usr/bin/env bash',
    'set -euxo pipefail',
    'installer="/opt/vihs-autoinstall/VBoxLinuxAdditions.run"',
    'marker="/var/lib/vihs/vboxadd-installed"',
    'failure="/var/lib/vihs/vboxadd-failed"',
    'log="/var/log/vihs-install-vboxadd.log"',
    'mkdir -p /var/lib/vihs',
    'if [ -f "$marker" ]; then',
    '  exit 0',
    'fi',
    'if [ ! -x "$installer" ]; then',
    '  printf "missing installer: %s\\n" "$installer" >"$failure"',
    '  exit 1',
    'fi',
    'export DEBIAN_FRONTEND=noninteractive',
    'apt-get remove -y virtualbox-guest-utils virtualbox-guest-x11 virtualbox-guest-dkms >>"$log" 2>&1 || true',
    'apt-get autoremove -y >>"$log" 2>&1 || true',
    'if printf "yes\\n" | "$installer" --nox11 >>"$log" 2>&1; then',
    '  touch "$marker"',
    '  rm -f "$failure"',
    '  exit 0',
    'fi',
    'status=$?',
    'printf "%s\\n" "$status" >"$failure"',
    'exit "$status"',
    'EOF',
    'sudo_run install -m 0755 "$tmpdir/vihs-install-vboxadd.sh" /usr/local/sbin/vihs-install-vboxadd.sh',
    'cat >"$tmpdir/vihs-prepare-base.sh" <<\'EOF\'',
    '#!/bin/bash',
    'set -eu',
    'marker="/var/lib/vihs/base-ready"',
    'in_progress="/var/lib/vihs/base-preparing"',
    'failure="/var/lib/vihs/base-failed"',
    'log="/var/log/vihs-prepare-base.log"',
    'guest_additions_script="/usr/local/sbin/vihs-install-vboxadd.sh"',
    'mkdir -p /var/lib/vihs',
    'touch "$in_progress"',
    'rm -f "$marker" "$failure"',
    '{',
    '  "$guest_additions_script"',
    '  export DEBIAN_FRONTEND=noninteractive',
    '  apt-get update',
    '  apt-get -o Dpkg::Options::=--force-confold -y dist-upgrade',
    '  apt-get clean',
    '} >>"$log" 2>&1 || {',
    '  status=$?',
    '  printf "%s\\n" "$status" >"$failure"',
    '  rm -f "$in_progress"',
    '  exit "$status"',
    '}',
    'touch "$marker"',
    'rm -f "$failure" "$in_progress"',
    'EOF',
    'sudo_run install -m 0755 "$tmpdir/vihs-prepare-base.sh" /usr/local/sbin/vihs-prepare-base.sh',
    'export DEBIAN_FRONTEND=noninteractive',
    'sudo_run apt-get update',
    'sudo_run apt-get install -y build-essential dkms "linux-headers-$(uname -r)" perl',
    'sudo_run /usr/local/sbin/vihs-prepare-base.sh',
    'test -f /var/lib/vihs/vboxadd-installed',
    'test -f /var/lib/vihs/base-ready',
    'printf "__MPRR_GUEST_BASE_BOOTSTRAPPED__=yes\\n"'
  ].join('\n');
}

function buildDependencyStatus(passed, details = {}) {
  return {
    status: passed ? 'passed' : 'failed',
    ...details
  };
}

function buildGuestPreparationDependencyContract(
  parsedOutput,
  options,
  expected,
  guestPasswordFileGuestPath,
  capturedAt
) {
  const gitPassed = parsedOutput.__MPRR_GIT__ === 'yes';
  const codePassed = parsedOutput.__MPRR_CODE__ === 'yes';
  const extensionPassed =
    parsedOutput.__MPRR_EXTENSION__ === 'yes' &&
    parsedOutput.__MPRR_EXTENSION_ID__ === expected.installedExtensionId;
  const dockerCliPassed = parsedOutput.__MPRR_DOCKER_CLI__ === 'yes';
  const dockerDaemonPassed =
    parsedOutput.__MPRR_DOCKER_DAEMON__ === 'yes' &&
    parsedOutput.__MPRR_DOCKER_DAEMON_STATUS__ === 'active';
  const dockerGroupPassed =
    parsedOutput.__MPRR_DOCKER_GROUP__ === 'yes' &&
    parsedOutput.__MPRR_DOCKER_GROUP_NAME__ === 'docker';
  const vscodeContextRefreshPassed = parsedOutput.__MPRR_VSCODE_CONTEXT_REFRESH__ === 'yes';

  const failedChecks = [];
  if (!gitPassed) {
    failedChecks.push('git');
  }
  if (!codePassed) {
    failedChecks.push('vscode');
  }
  if (!extensionPassed) {
    failedChecks.push('marketplace-extension');
  }
  if (!dockerCliPassed) {
    failedChecks.push('docker-cli');
  }
  if (!dockerDaemonPassed) {
    failedChecks.push('docker-daemon');
  }
  if (!dockerGroupPassed) {
    failedChecks.push('docker-group-membership');
  }
  if (!vscodeContextRefreshPassed) {
    failedChecks.push('vscode-execution-context-refresh');
  }

  return {
    schemaVersion: 'virtualbox-vm-guest-preparation-dependency-contract-v1',
    capturedAt,
    contractId: 'real-vm-guest-preparation-dependency-contract-v1',
    contractStatus: failedChecks.length === 0 ? 'passed' : 'failed',
    actorPath: 'guest-control',
    guestUser: options.guestUser,
    secretSource: {
      localPasswordFilePath: options.guestPasswordFilePath,
      guestPasswordFilePath: guestPasswordFileGuestPath
    },
    failedChecks,
    dependencies: {
      git: buildDependencyStatus(gitPassed, {
        version: parsedOutput.__MPRR_GIT_VERSION__ ?? null
      }),
      vscode: buildDependencyStatus(codePassed, {
        installChannel: expected.codeInstallChannel,
        version: parsedOutput.__MPRR_CODE_VERSION__ ?? null
      }),
      marketplaceExtension: buildDependencyStatus(extensionPassed, {
        installedExtensionId: expected.installedExtensionId,
        marketplaceItemName: options.marketplaceItemName,
        extensionEntry: parsedOutput.__MPRR_EXTENSION_ENTRY__ ?? null
      }),
      dockerCli: buildDependencyStatus(dockerCliPassed, {
        version: parsedOutput.__MPRR_DOCKER_CLI_VERSION__ ?? null
      }),
      dockerDaemon: buildDependencyStatus(dockerDaemonPassed, {
        serviceStatus: parsedOutput.__MPRR_DOCKER_DAEMON_STATUS__ ?? null
      }),
      dockerGroupMembership: buildDependencyStatus(dockerGroupPassed, {
        groupName: parsedOutput.__MPRR_DOCKER_GROUP_NAME__ ?? 'docker',
        recordedMembers: parsedOutput.__MPRR_DOCKER_GROUP_MEMBERS__ ?? null
      }),
      vscodeExecutionContextRefresh: buildDependencyStatus(vscodeContextRefreshPassed, {
        refreshMode: parsedOutput.__MPRR_VSCODE_CONTEXT_REFRESH_MODE__ ?? null
      })
    }
  };
}

function buildGuestPreparationPrivilegedHelperReceipt(
  parsedOutput,
  options,
  guestPasswordFileGuestPath,
  capturedAt
) {
  const helperPassed = Boolean(parsedOutput.__MPRR_PRIVILEGED_HELPER_ID__);
  const noVisiblePasswordEntry = parsedOutput.__MPRR_VISIBLE_PASSWORD_ENTRY_INTENDED__ === 'no';
  const historyCleared = parsedOutput.__MPRR_GUEST_SHELL_HISTORY_CLEAR_ON_EXIT__ === 'yes';
  const failureReasons = [];
  if (!helperPassed) {
    failureReasons.push('helper-id-missing');
  }
  if (!noVisiblePasswordEntry) {
    failureReasons.push('visible-password-entry-not-suppressed');
  }
  if (!historyCleared) {
    failureReasons.push('guest-shell-history-clear-on-exit-missing');
  }

  return {
    schemaVersion: 'virtualbox-vm-guest-preparation-privileged-helper-receipt-v1',
    capturedAt,
    status: failureReasons.length === 0 ? 'passed' : 'failed',
    helperId: parsedOutput.__MPRR_PRIVILEGED_HELPER_ID__ ?? null,
    actorPath: 'guest-control',
    invocationMode: 'sudo -S -p "" < password file',
    secretSource: {
      localPasswordFilePath: options.guestPasswordFilePath,
      guestPasswordFilePath:
        parsedOutput.__MPRR_SECRET_SOURCE_GUEST_PATH__ ?? guestPasswordFileGuestPath
    },
    visiblePasswordEntryIntended: !noVisiblePasswordEntry ? true : false,
    guestShellHistoryCleared: historyCleared,
    failureReasons
  };
}

function buildGuestPreparationDockerReadinessReceipt(parsedOutput, options, expected, capturedAt) {
  const daemonActivePassed =
    parsedOutput.__MPRR_DOCKER_DAEMON_ACTIVE__ === 'yes' &&
    parsedOutput.__MPRR_DOCKER_DAEMON_STATUS__ === 'active';
  const effectiveGuestUserDockerPassed =
    parsedOutput.__MPRR_EFFECTIVE_GUEST_USER_DOCKER__ === 'yes';
  const vscodeDockerContextPassed =
    parsedOutput.__MPRR_VSCODE_DOCKER_CONTEXT__ === 'yes';
  const dockerProviderClassification =
    parsedOutput.__MPRR_DOCKER_PROVIDER_CLASSIFICATION__ ?? 'docker-provider-unavailable';
  const dockerProviderClassificationPassed =
    dockerProviderClassification !== 'docker-provider-unavailable';

  const failedChecks = [];
  if (!daemonActivePassed) {
    failedChecks.push('docker-daemon');
  }
  if (!effectiveGuestUserDockerPassed) {
    failedChecks.push('effective-guest-user-docker');
  }
  if (!vscodeDockerContextPassed) {
    failedChecks.push('vscode-docker-context');
  }
  if (!dockerProviderClassificationPassed) {
    failedChecks.push('docker-provider-classification');
  }

  return {
    schemaVersion: 'virtualbox-vm-guest-preparation-docker-readiness-receipt-v1',
    capturedAt,
    status: failedChecks.length === 0 ? 'passed' : 'failed',
    actorPath: 'guest-control',
    guestUser: options.guestUser,
    codeInstallChannel: expected.codeInstallChannel,
    dockerProviderClassification,
    failedChecks,
    checks: {
      dockerDaemon: buildDependencyStatus(daemonActivePassed, {
        serviceStatus: parsedOutput.__MPRR_DOCKER_DAEMON_STATUS__ ?? null
      }),
      effectiveGuestUserDocker: buildDependencyStatus(effectiveGuestUserDockerPassed, {
        serverVersion:
          parsedOutput.__MPRR_EFFECTIVE_GUEST_USER_DOCKER_SERVER_VERSION__ ?? null,
        output: parsedOutput.__MPRR_EFFECTIVE_GUEST_USER_DOCKER_OUTPUT__ ?? null
      }),
      vscodeExecutionContextDocker: buildDependencyStatus(vscodeDockerContextPassed, {
        refreshMode: parsedOutput.__MPRR_VSCODE_CONTEXT_REFRESH_MODE__ ?? null,
        output: parsedOutput.__MPRR_VSCODE_DOCKER_CONTEXT_OUTPUT__ ?? null
      }),
      dockerProviderClassification: buildDependencyStatus(dockerProviderClassificationPassed, {
        classification: dockerProviderClassification
      })
    }
  };
}

function buildGuestPreparationRepoTargetReceipt(parsedOutput, expected, capturedAt) {
  const repoTargetDeclared = parsedOutput.__MPRR_GOVERNED_REPO_TARGET__ === 'yes';
  const repoUrlMatches =
    (parsedOutput.__MPRR_GOVERNED_REPO_URL__ ?? '') === expected.governedRepoUrl;
  const repoPathMatches =
    (parsedOutput.__MPRR_GOVERNED_REPO_PATH__ ?? '') === expected.governedRepoLocalPath;
  const repoAction = parsedOutput.__MPRR_GOVERNED_REPO_ACTION__ ?? 'unknown';
  const repoActionPassed = repoAction === 'cloned' || repoAction === 'refreshed';
  const repoOriginUrl = parsedOutput.__MPRR_GOVERNED_REPO_ORIGIN_URL__ ?? '';
  const repoOriginMatches = repoOriginUrl.includes(expected.governedRepoUrl);
  const viTargetMatches =
    (parsedOutput.__MPRR_GOVERNED_VI_TARGET__ ?? '') === expected.governedViTargetPath;
  const viTargetExists = parsedOutput.__MPRR_GOVERNED_VI_TARGET_EXISTS__ === 'yes';
  const vscodeRepoOpened = parsedOutput.__MPRR_VSCODE_GOVERNED_REPO_OPENED__ === 'yes';

  const failedChecks = [];
  if (!repoTargetDeclared) {
    failedChecks.push('governed-repo-target');
  }
  if (!repoUrlMatches) {
    failedChecks.push('governed-repo-url');
  }
  if (!repoPathMatches) {
    failedChecks.push('governed-repo-path');
  }
  if (!repoActionPassed) {
    failedChecks.push('governed-repo-action');
  }
  if (!repoOriginMatches) {
    failedChecks.push('governed-repo-origin-url');
  }
  if (!viTargetMatches) {
    failedChecks.push('governed-vi-target');
  }
  if (!viTargetExists) {
    failedChecks.push('governed-vi-target-exists');
  }
  if (!vscodeRepoOpened) {
    failedChecks.push('vscode-governed-repo-opened');
  }

  return {
    schemaVersion: 'virtualbox-vm-guest-preparation-repo-target-receipt-v1',
    capturedAt,
    status: failedChecks.length === 0 ? 'passed' : 'failed',
    governedRepoUrl: expected.governedRepoUrl,
    governedRepoLocalPath: expected.governedRepoLocalPath,
    governedViTargetPath: expected.governedViTargetPath,
    failedChecks,
    checks: {
      governedRepoTarget: buildDependencyStatus(repoTargetDeclared),
      governedRepoUrl: buildDependencyStatus(repoUrlMatches, {
        observed: parsedOutput.__MPRR_GOVERNED_REPO_URL__ ?? null
      }),
      governedRepoPath: buildDependencyStatus(repoPathMatches, {
        observed: parsedOutput.__MPRR_GOVERNED_REPO_PATH__ ?? null
      }),
      governedRepoAction: buildDependencyStatus(repoActionPassed, {
        action: repoAction
      }),
      governedRepoOriginUrl: buildDependencyStatus(repoOriginMatches, {
        observed: parsedOutput.__MPRR_GOVERNED_REPO_ORIGIN_URL__ ?? null
      }),
      governedViTarget: buildDependencyStatus(viTargetMatches, {
        observed: parsedOutput.__MPRR_GOVERNED_VI_TARGET__ ?? null
      }),
      governedViTargetExists: buildDependencyStatus(viTargetExists),
      vscodeGovernedRepoOpened: buildDependencyStatus(vscodeRepoOpened),
      governedRepoHead: buildDependencyStatus(Boolean(parsedOutput.__MPRR_GOVERNED_REPO_HEAD__), {
        commit: parsedOutput.__MPRR_GOVERNED_REPO_HEAD__ ?? null
      })
    }
  };
}

function buildGuestPreparationRightClickProofReceipt(parsedOutput, expected, capturedAt) {
  const rightClickLabelMatches =
    (parsedOutput.__MPRR_RIGHT_CLICK_PROOF_LABEL__ ?? '') ===
    expected.governedExplorerCommandLabel;
  const rightClickTargetMatches =
    (parsedOutput.__MPRR_RIGHT_CLICK_PROOF_TARGET__ ?? '') === expected.governedViTargetPath;
  const rightClickMode = parsedOutput.__MPRR_RIGHT_CLICK_PROOF_MODE__ ?? 'none';
  const rightClickModePassed = rightClickMode !== 'none';
  const rightClickCaptured = parsedOutput.__MPRR_RIGHT_CLICK_PROOF_CAPTURED__ === 'yes';

  const failedChecks = [];
  if (!rightClickLabelMatches) {
    failedChecks.push('right-click-command-label');
  }
  if (!rightClickTargetMatches) {
    failedChecks.push('right-click-target');
  }
  if (!rightClickModePassed) {
    failedChecks.push('right-click-proof-mode');
  }
  if (!rightClickCaptured) {
    failedChecks.push('right-click-proof-captured');
  }

  return {
    schemaVersion: 'virtualbox-vm-guest-preparation-right-click-proof-receipt-v1',
    capturedAt,
    status: failedChecks.length === 0 ? 'passed' : 'failed',
    governedExplorerCommandLabel: expected.governedExplorerCommandLabel,
    governedViTargetPath: expected.governedViTargetPath,
    failedChecks,
    checks: {
      rightClickCommandLabel: buildDependencyStatus(rightClickLabelMatches, {
        observed: parsedOutput.__MPRR_RIGHT_CLICK_PROOF_LABEL__ ?? null
      }),
      rightClickTarget: buildDependencyStatus(rightClickTargetMatches, {
        observed: parsedOutput.__MPRR_RIGHT_CLICK_PROOF_TARGET__ ?? null
      }),
      rightClickProofMode: buildDependencyStatus(rightClickModePassed, {
        mode: rightClickMode
      }),
      rightClickProofCaptured: buildDependencyStatus(rightClickCaptured)
    }
  };
}

function checkStatus(condition) {
  return condition ? 'passed' : 'failed';
}

function loadKickoffReceipt(receiptPath, deps = {}) {
  const readFileSyncImpl = deps.readFileSyncImpl ?? fs.readFileSync;
  let payload;
  try {
    payload = JSON.parse(String(readFileSyncImpl(receiptPath, 'utf8')));
  } catch (error) {
    throw new Error(
      `Kickoff receipt could not be loaded from ${receiptPath}: ${error instanceof Error ? error.message : String(error)}`
    );
  }

  return payload;
}

function summarizeKickoffReceipt(receipt) {
  if (!receipt) {
    return null;
  }

  return {
    receiptPath: receipt.files?.receiptPath ?? null,
    schemaVersion: receipt.schemaVersion ?? null,
    authorityStatus: receipt.authorityStatus ?? null,
    kickoffStatus: receipt.kickoffStatus ?? null,
    attemptId: receipt.attemptId ?? null,
    vmProfileId: receipt.vmProfileId ?? null,
    vmName: receipt.vmName ?? null,
    outputDirectory: receipt.outputDirectory ?? null,
    kickoffDirectory: receipt.kickoffDirectory ?? null
  };
}

function summarizeSnapshotBaseline(snapshotBaseline) {
  if (!snapshotBaseline) {
    return null;
  }

  return {
    source: snapshotBaseline.source ?? null,
    snapshotName: snapshotBaseline.snapshotName ?? null
  };
}

function summarizeGuestReadyReceipt(receipt) {
  return {
    guestReadyReceiptPath: receipt.files?.receiptPath ?? null,
    authorityStatus: receipt.authorityStatus,
    vmProfileId: receipt.vmProfileId,
    vmName: receipt.vmName,
    guestPlatformId: receipt.guestPlatformId,
    installedExtensionId: receipt.installedExtensionId,
    capturedAt: receipt.capturedAt ?? null
  };
}

function summarizeOperatorControlSession(operatorControl, deps = {}) {
  if (!operatorControl?.statePath) {
    return null;
  }

  const state = readVmOperatorControlStateIfExists(operatorControl.statePath, deps);
  return {
    statePath: operatorControl.statePath,
    sessionReceiptPath: operatorControl.sessionReceiptPath ?? null,
    startRequestPath: operatorControl.startRequestPath ?? null,
    stopRequestPath: operatorControl.stopRequestPath ?? null,
    abortRequestPath: operatorControl.abortRequestPath ?? null,
    processId: operatorControl.processId ?? null,
    countdownSeconds: operatorControl.countdownSeconds ?? null,
    controlSessionState: state?.controlSessionState ?? null,
    finalStopDisposition: state?.finalStopDisposition ?? null,
    authoritativeOutcome: state?.authoritativeOutcome ?? null
  };
}

function updateOperatorControlState(operatorControl, updater, deps = {}) {
  if (!operatorControl?.statePath) {
    return null;
  }

  return updateVmOperatorControlState(operatorControl.statePath, updater, {}, deps);
}

function throwIfOperatorControlInterrupted(operatorControl, deps = {}, location = 'preparation') {
  if (!operatorControl?.statePath) {
    return null;
  }

  const abortRequest = consumeOperatorControlRequest(operatorControl.abortRequestPath, deps);
  if (abortRequest) {
    updateOperatorControlState(
      operatorControl,
      (state) => {
        setVmOperatorControlSessionState(
          state,
          'abort-requested',
          {
            actor: 'operator',
            detail: `Operator abort request arrived during ${location}.`,
            summary: `Operator abort requested during ${location}. MPRR is cleaning up the zero-lineage VM procedure.`,
            operatorInstruction: 'Wait while MPRR aborts the VM attempt and destroys the lineage.',
            finalStopDisposition: 'abort-requested',
            authoritativeOutcome: 'non-authoritative'
          }
        );
        return state;
      },
      deps
    );
    throw new Error(`operator-control-abort-requested-during-${location}`);
  }

  const stopRequest = consumeOperatorControlRequest(operatorControl.stopRequestPath, deps);
  if (stopRequest) {
    updateOperatorControlState(
      operatorControl,
      (state) => {
        setVmOperatorControlSessionState(
          state,
          'stop-requested',
          {
            actor: 'operator',
            detail: `Operator stop request arrived during ${location}.`,
            summary: `Operator stop requested during ${location}. MPRR is sealing and cleaning up the zero-lineage VM procedure.`,
            operatorInstruction: 'Wait while MPRR seals the attempt and destroys the lineage.',
            finalStopDisposition: 'operator-stop-requested',
            authoritativeOutcome: 'non-authoritative'
          }
        );
        return state;
      },
      deps
    );
    throw new Error(`operator-control-stop-requested-during-${location}`);
  }

  return null;
}

function isOperatorControlStopReason(reason) {
  return typeof reason === 'string' && reason.startsWith('operator-control-stop-requested');
}

function isOperatorControlAbortReason(reason) {
  return typeof reason === 'string' && reason.startsWith('operator-control-abort-requested');
}

function buildSkippedDestroyResult(reason) {
  return {
    attempted: false,
    status: 'skipped',
    reason,
    poweroff: null,
    unregister: null
  };
}

function updatePreparationLiveProgress(
  progressStatePath,
  options,
  updater,
  deps = {},
  eventMessage = null,
  level = 'info'
) {
  if (!progressStatePath) {
    return null;
  }

  if (options.progressSurfaceSession) {
    assertLiveProgressSurfaceHealthy(options.progressSurfaceSession, deps);
  }

  return updateVmLiveProgressState(
    progressStatePath,
    (state) => {
      const nextState = updater(state) ?? state;
      if (eventMessage) {
        pushLiveProgressEvent(nextState, eventMessage, level);
      }
      return nextState;
    },
    {
      initialState: buildInitialVmLiveProgressState({
        attemptId: options.kickoffReceipt?.attemptId ?? options.vmName,
        laneId: 'virtualbox-vm-guest-preparation',
        procedureLabel: options.procedureProfile.procedureLabel,
        windowTitle: `MPRR Live Progress · ${options.kickoffReceipt?.attemptId ?? options.vmName}`,
        outputDirectory: options.outputDirectory,
        operatorMessage:
          'Continue the governed Ubuntu install in the VM until the installed desktop is available.'
      })
    },
    deps
  );
}

function summarizeLifecycleEvent(capturedAt, vmState, event, extra = {}) {
  return {
    capturedAt,
    vmState,
    event,
    ...extra
  };
}

function summarizePreparationAction(stepId, actorPath, status, capturedAt, details = {}) {
  return {
    stepId,
    actorPath,
    status,
    capturedAt,
    ...details
  };
}

function ensureGuestPreparationWorkspace(
  options,
  vboxManageCommand,
  guestPasswordFileWindows,
  guestTempDirectory,
  runVBoxManageImpl,
  deps = {}
) {
  const guestPasswordFileGuestPath = `${guestTempDirectory}/vihs-password.txt`;

  const mkdirResult = runVBoxManageImpl(
    vboxManageCommand,
    [
      'guestcontrol',
      options.vmName,
      'mkdir',
      '--parents',
      `--username=${options.guestUser}`,
      `--passwordfile=${guestPasswordFileWindows}`,
      guestTempDirectory
    ],
    deps
  );
  if (mkdirResult.status !== 0) {
    throw new Error(`guest-mkdir-failed: ${mkdirResult.stderr.trim() || mkdirResult.stdout.trim() || guestTempDirectory}`);
  }

  const copyPasswordResult = runVBoxManageImpl(
    vboxManageCommand,
    [
      'guestcontrol',
      options.vmName,
      'copyto',
      `--username=${options.guestUser}`,
      `--passwordfile=${guestPasswordFileWindows}`,
      guestPasswordFileWindows,
      guestPasswordFileGuestPath
    ],
    deps
  );
  if (copyPasswordResult.status !== 0) {
    throw new Error(
      `guest-copy-password-failed: ${copyPasswordResult.stderr.trim() || copyPasswordResult.stdout.trim() || guestPasswordFileGuestPath}`
    );
  }

  return {
    guestPasswordFileGuestPath,
    mkdirResult,
    copyPasswordResult
  };
}

function recoverVmAfterInstallerRestart(options, vboxManageCommand, runVBoxManageImpl, captureTimestampImpl, deps = {}) {
  const moveWindowToPrimaryImpl = deps.moveWindowToPrimaryImpl ?? moveWindowToPrimary;
  const sleepImpl = deps.sleepImpl ?? sleepMs;

  const isoDetachResult = runVBoxManageImpl(
    vboxManageCommand,
    [
      'storageattach',
      options.vmName,
      '--storagectl',
      'SATA',
      '--port',
      '1',
      '--device',
      '0',
      '--type',
      'dvddrive',
      '--medium',
      'none'
    ],
    deps
  );
  if (isoDetachResult.status !== 0) {
    throw new Error(
      `cdrom-detach-failed: ${isoDetachResult.stderr.trim() || isoDetachResult.stdout.trim() || 'unknown error'}`
    );
  }

  const startVmResult = runVBoxManageImpl(
    vboxManageCommand,
    ['startvm', options.vmName, '--type', 'gui'],
    deps
  );
  if (startVmResult.status !== 0) {
    throw new Error(
      `vm-relaunch-after-install-failed: ${startVmResult.stderr.trim() || startVmResult.stdout.trim() || 'unknown error'}`
    );
  }
  const frontendLaunch = summarizeVBoxResult(startVmResult);

  sleepImpl(2000);
  let windowNormalization = {
    status: 'skipped',
    reason: 'virtualbox-window-normalization-not-attempted'
  };
  try {
    windowNormalization = {
      status: 'moved-to-primary',
      moveResult: moveWindowToPrimaryImpl(options.vmName, deps)
    };
  } catch (error) {
    windowNormalization = {
      status: 'error',
      reason: error instanceof Error ? error.message : String(error)
    };
  }

  sleepImpl(defaultRestartSettleMs);

  return {
    capturedAt: captureTimestampImpl(),
    action: 'detach-iso-and-relaunch-after-installer-restart',
    isoDetach: summarizeVBoxResult(isoDetachResult),
    frontendLaunch,
    windowNormalization
  };
}

function destroyVmLineage(vmName, vmState, vboxManageCommand, runVBoxManageImpl, deps = {}) {
  let poweroffResult = null;
  if (vmState === 'running' || vmState === 'paused' || vmState === 'stuck') {
    poweroffResult = runVBoxManageImpl(vboxManageCommand, ['controlvm', vmName, 'poweroff'], deps);
  }

  const unregisterResult = runVBoxManageImpl(
    vboxManageCommand,
    ['unregistervm', vmName, '--delete'],
    deps
  );

  return {
    attempted: true,
    status: unregisterResult.status === 0 ? 'destroyed' : 'error',
    reason:
      unregisterResult.status === 0
        ? 'unregistervm-delete-succeeded'
        : unregisterResult.stderr?.trim() || unregisterResult.stdout?.trim() || 'unregistervm-delete-failed',
    poweroff: summarizeVBoxResult(poweroffResult),
    unregister: summarizeVBoxResult(unregisterResult)
  };
}

function resolveEffectiveOptions(parsed, deps = {}) {
  const now = deps.now ?? new Date();
  const loadProcedureProfileImpl = deps.loadProcedureProfileImpl ?? loadProcedureProfile;
  const loadKickoffReceiptImpl = deps.loadKickoffReceiptImpl ?? loadKickoffReceipt;
  const procedureProfile = loadProcedureProfileImpl(
    parsed.procedureProfilePath ?? defaultViHistorySuiteVirtualBoxVmGuestPreparationProcedureProfilePath,
    deps
  );

  if (procedureProfile.procedureKind !== 'virtualbox-vm-guest-preparation') {
    throw new Error(`Unsupported procedure kind: ${procedureProfile.procedureKind}.`);
  }

  const vmProfileId = procedureProfile.defaults.vmProfileId;
  const governedProfile = GovernedProfiles[vmProfileId];
  if (!governedProfile) {
    throw new Error(`Unsupported governed VM profile id for guest preparation: ${vmProfileId}.`);
  }

  const entryMode = parsed.kickoffReceiptPath ? 'kickoff' : 'snapshot';
  const kickoffReceiptPath = parsed.kickoffReceiptPath ? path.resolve(parsed.kickoffReceiptPath) : null;
  const kickoffReceipt = kickoffReceiptPath ? loadKickoffReceiptImpl(kickoffReceiptPath, deps) : null;
  const snapshotBaseline =
    entryMode === 'snapshot'
      ? {
          source: parsed.snapshotCurrent ? 'restorecurrent' : 'restore',
          snapshotName: parsed.snapshotName ?? null
        }
      : null;

  const outputRoot =
    parsed.outputRoot ?? procedureProfile.fixtureArtifactRoots.vmGuestPreparationAttemptRoot;
  const outputDirectory = path.join(
    outputRoot,
    `${sanitizePathSegment(procedureProfile.defaults.vmName)}-${formatUtcPathTimestamp(now)}`
  );

  return {
    helpRequested: parsed.helpRequested,
    json: parsed.json,
    now,
    entryMode,
    procedureProfilePath: procedureProfile.profilePath,
    kickoffReceiptPath,
    kickoffReceipt,
    snapshotBaseline,
    procedureProfile,
    vmProfileId,
    governedProfile,
    vmName: procedureProfile.defaults.vmName,
    guestUser: governedProfile.user,
    guestPasswordFilePath:
      parsed.guestPasswordFile ?? resolveDefaultGuestPasswordFile(deps),
    marketplaceItemName:
      parsed.marketplaceItemName ?? procedureProfile.guestPreparation.extensionMarketplaceItemName,
    marketplaceUrl: procedureProfile.guestPreparation.extensionMarketplaceUrl,
    waitTimeoutMs: parsed.waitTimeoutMs ?? procedureProfile.defaults.waitTimeoutMs ?? defaultWaitTimeoutMs,
    pollIntervalMs:
      parsed.pollIntervalMs ?? procedureProfile.defaults.pollIntervalMs ?? defaultPollIntervalMs,
    installTimeoutMs:
      parsed.installTimeoutMs ?? procedureProfile.defaults.installTimeoutMs ?? defaultInstallTimeoutMs,
    outputRoot,
    outputDirectory,
    progressStatePath: kickoffReceipt?.progressSurface?.statePath ?? null,
    progressSurfaceSession: kickoffReceipt?.progressSurface ?? null,
    operatorControl: kickoffReceipt?.operatorControl ?? null,
    readyProcedureProfilePath: procedureProfile.guestPreparation.readyProcedureProfilePath,
    files: {
      receiptPath: path.join(outputDirectory, receiptFileName),
      dependencyContractPath: path.join(outputDirectory, dependencyContractFileName),
      privilegedHelperReceiptPath: path.join(outputDirectory, privilegedHelperReceiptFileName),
      desktopFallbackReceiptPath: path.join(outputDirectory, desktopFallbackReceiptFileName),
      desktopFallbackActionLedgerPath: path.join(outputDirectory, desktopFallbackActionLedgerFileName),
      dockerReadinessReceiptPath: path.join(outputDirectory, dockerReadinessReceiptFileName),
      repoTargetReceiptPath: path.join(outputDirectory, repoTargetReceiptFileName),
      rightClickProofReceiptPath: path.join(outputDirectory, rightClickProofReceiptFileName),
      desktopFallbackPreScreenshotPath: path.join(outputDirectory, 'guest-preparation-desktop-fallback-pre.png'),
      desktopFallbackPostScreenshotPath: path.join(outputDirectory, 'guest-preparation-desktop-fallback-post.png'),
      pollStdoutPath: path.join(outputDirectory, 'guest-preparation-poll.stdout.log'),
      pollStderrPath: path.join(outputDirectory, 'guest-preparation-poll.stderr.log'),
      bootstrapStdoutPath: path.join(outputDirectory, 'guest-preparation-bootstrap.stdout.log'),
      bootstrapStderrPath: path.join(outputDirectory, 'guest-preparation-bootstrap.stderr.log'),
      installStdoutPath: path.join(outputDirectory, 'guest-preparation-install.stdout.log'),
      installStderrPath: path.join(outputDirectory, 'guest-preparation-install.stderr.log'),
      dockerReadinessStdoutPath: path.join(outputDirectory, 'guest-preparation-docker-readiness.stdout.log'),
      dockerReadinessStderrPath: path.join(outputDirectory, 'guest-preparation-docker-readiness.stderr.log'),
      repoTargetStdoutPath: path.join(outputDirectory, 'guest-preparation-repo-target.stdout.log'),
      repoTargetStderrPath: path.join(outputDirectory, 'guest-preparation-repo-target.stderr.log'),
      vmInfoPath: path.join(outputDirectory, 'virtualbox-showvminfo-machinereadable.txt')
    }
  };
}

function runVirtualBoxVmGuestPreparationProcedureLane(parsedOptions, deps = {}) {
  const options = resolveEffectiveOptions(parsedOptions, deps);
  const existsSyncImpl = deps.existsSyncImpl ?? fs.existsSync;
  const resolveVBoxManageCommandImpl = deps.resolveVBoxManageCommandImpl ?? resolveVBoxManageCommand;
  const translateAnyPathToWindowsImpl = deps.translateAnyPathToWindowsImpl ?? translateAnyPathToWindows;
  const runVBoxManageImpl = deps.runVBoxManageImpl ?? runVBoxManageCommand;
  const runVirtualBoxVmGuestReadyProbeImpl =
    deps.runVirtualBoxVmGuestReadyProbeImpl ?? runVirtualBoxVmGuestReadyProbe;
  const runVirtualBoxVmGuestPreparationDesktopFallbackActuatorImpl =
    deps.runVirtualBoxVmGuestPreparationDesktopFallbackActuatorImpl ??
    runVirtualBoxVmGuestPreparationDesktopFallbackActuator;
  const sleepImpl = deps.sleepImpl ?? sleepMs;
  const nowMsImpl = deps.nowMsImpl ?? Date.now;
  const captureTimestampImpl =
    deps.captureTimestampImpl ?? (() => new Date(nowMsImpl()).toISOString());

  const expected = options.procedureProfile.guestPreparation;
  const pollAttempts = [];
  const preparationActions = [];
  const nonAuthoritativeReasons = [];
  const kickoffSummary = summarizeKickoffReceipt(options.kickoffReceipt);
  const snapshotBaselineSummary = summarizeSnapshotBaseline(options.snapshotBaseline);
  const operatorControlSummary = summarizeOperatorControlSession(options.operatorControl, deps);
  const preserveVmLineageOnFailure = options.entryMode === 'snapshot';
  const checks = {
    guestPasswordFile: {
      status: checkStatus(existsSyncImpl(options.guestPasswordFilePath)),
      guestPasswordFilePath: options.guestPasswordFilePath
    },
    kickoffReceipt:
      options.entryMode === 'kickoff'
        ? {
            status: 'failed',
            kickoffReceiptPath: options.kickoffReceiptPath
          }
        : null,
    snapshotBaseline:
      options.entryMode === 'snapshot'
        ? {
            status: 'passed',
            source: options.snapshotBaseline?.source ?? null,
            snapshotName: options.snapshotBaseline?.snapshotName ?? null
          }
        : null,
    marketplaceSource: {
      status: 'passed',
      marketplaceItemName: options.marketplaceItemName,
      marketplaceUrl: options.marketplaceUrl
    },
    governedRepoTarget:
      options.procedureProfile.guestPreparation.enforceRepoTargetAndRightClickProof === true
        ? {
            status: 'pending',
            governedRepoUrl: options.procedureProfile.guestPreparation.governedRepoUrl,
            governedRepoLocalPath:
              options.procedureProfile.guestPreparation.governedRepoLocalPath,
            governedViTargetPath:
              options.procedureProfile.guestPreparation.governedViTargetPath,
            governedExplorerCommandLabel:
              options.procedureProfile.guestPreparation.governedExplorerCommandLabel
          }
        : null
  };

  if (
    options.procedureProfile.guestPreparation.enforceRepoTargetAndRightClickProof === true
  ) {
    checks.governedRepoTarget.status = checkStatus(
      Boolean(options.procedureProfile.guestPreparation.governedRepoUrl) &&
        Boolean(options.procedureProfile.guestPreparation.governedRepoLocalPath) &&
        Boolean(options.procedureProfile.guestPreparation.governedViTargetPath) &&
        Boolean(options.procedureProfile.guestPreparation.governedExplorerCommandLabel)
    );
    if (checks.governedRepoTarget.status !== 'passed') {
      nonAuthoritativeReasons.push('governed-repo-target-proof-contract-missing');
    }
  }

  if (checks.guestPasswordFile.status !== 'passed') {
    nonAuthoritativeReasons.push(`guest-password-file-missing: ${options.guestPasswordFilePath}`);
  }
  if (options.entryMode === 'kickoff') {
    if (options.kickoffReceipt?.schemaVersion !== kickoffReceiptSchemaVersion) {
      nonAuthoritativeReasons.push(
        `kickoff-receipt-schema-mismatch: expected ${kickoffReceiptSchemaVersion}, got ${options.kickoffReceipt?.schemaVersion ?? 'unknown'}`
      );
    } else if (options.kickoffReceipt?.authorityStatus !== 'authoritative') {
      nonAuthoritativeReasons.push(
        `kickoff-receipt-not-authoritative: ${options.kickoffReceipt?.authorityStatus ?? 'unknown'}`
      );
    } else if (options.kickoffReceipt?.kickoffStatus !== 'launched') {
      nonAuthoritativeReasons.push(
        `kickoff-receipt-not-launched: ${options.kickoffReceipt?.kickoffStatus ?? 'unknown'}`
      );
    } else if (options.kickoffReceipt?.vmProfileId !== expected.vmProfileId) {
      nonAuthoritativeReasons.push(
        `kickoff-receipt-vm-profile-mismatch: ${options.kickoffReceipt?.vmProfileId ?? 'unknown'}`
      );
    } else if (options.kickoffReceipt?.vmName !== options.vmName) {
      nonAuthoritativeReasons.push(
        `kickoff-receipt-vm-name-mismatch: ${options.kickoffReceipt?.vmName ?? 'unknown'}`
      );
    } else {
      checks.kickoffReceipt = {
        status: 'passed',
        kickoffReceiptPath: options.kickoffReceiptPath,
        attemptId: options.kickoffReceipt.attemptId ?? null
      };
    }
  } else {
    checks.snapshotBaseline = {
      status: 'passed',
      source: options.snapshotBaseline?.source ?? null,
      snapshotName: options.snapshotBaseline?.snapshotName ?? null,
      vmName: options.vmName
    };
  }

  const vboxManageCommand = resolveVBoxManageCommandImpl(deps);
  checks.vboxManage = {
    status: checkStatus(Boolean(vboxManageCommand)),
    command: vboxManageCommand ?? null
  };
  if (!vboxManageCommand) {
    nonAuthoritativeReasons.push('vboxmanage-unavailable');
  }

  let vmInfo = null;
  let lastProbeResult = null;
  let lastProbeSummary = null;
  let guestReadyReceipt = null;
  let guestPasswordFileWindows = null;
  let guestTempDirectory = `/home/${options.guestUser}/.mprr-vm-guest-preparation`;
  let guestPasswordFileGuestPath = `${guestTempDirectory}/vihs-password.txt`;
  let destroyResult = null;
  let baseBootstrapResult = null;
  let baseBootstrapWorkspace = null;
  let baseBootstrapAttempted = false;
  let installResult = null;
  let dependencyContract = null;
  let privilegedHelperReceipt = null;
  let dockerReadinessResult = null;
  let dockerReadinessReceipt = null;
  let repoTargetResult = null;
  let repoTargetReceipt = null;
  let rightClickProofReceipt = null;
  let desktopFallbackReceipt = null;
  let desktopFallbackCompleted = false;
  let lastDesktopFallbackFailureCount = 0;
  let guestControlFailureCount = 0;
  let lastVmState = null;
  let restartRecoveryAttemptsSinceRunning = 0;
  const vmLifecycleEvents = [];
  const restartRecoveryActions = [];
  updatePreparationLiveProgress(
    options.progressStatePath,
    options,
    (state) => {
      state.summary =
        options.entryMode === 'snapshot'
          ? 'Waiting for guest-control access from the governed snapshot baseline.'
          : 'Waiting for guest-control access and the manual Ubuntu install window.';
      state.overallStatus = 'running';
      setCurrentPhase(state, {
        id: 'preparation',
        label: 'Preparation',
        status: 'running',
        detail:
          options.entryMode === 'snapshot'
            ? 'Waiting for guest-control access and the base-ready markers from the snapshot baseline.'
            : 'Waiting for guest-control access and the base-ready markers.',
        progressPercent: 5
      });
      setOperatorAction(
        state,
        options.entryMode === 'snapshot' ? 'wait' : 'attention',
        options.entryMode === 'snapshot'
          ? 'Wait while the governed preparation lane resumes from the snapshot baseline and polls guest-control readiness.'
          : 'Continue the Ubuntu install in the VM until the installed desktop is available, then wait for the governed preparation lane to continue.'
      );
      upsertStage(state, 'kickoff', {
        label: 'Kickoff',
        status: 'completed',
        detail: 'Kickoff already launched the fresh VM lineage and supporting runtime.',
        progressPercent: 100
      });
      upsertStage(state, 'preparation', {
        label: 'Preparation',
        status: 'running',
        detail: 'Waiting for guest-control access.',
        progressPercent: 5
      });
      upsertStage(state, 'guest-ready', {
        label: 'Guest-ready proof',
        status: 'pending',
        detail: 'Waiting for preparation to complete.'
      });
      return state;
    },
    deps,
    'Guest preparation started.'
  );

  try {
    if (nonAuthoritativeReasons.length > 0) {
      throw new Error(nonAuthoritativeReasons.join('; '));
    }

    throwIfOperatorControlInterrupted(options.operatorControl, deps, 'preparation');

    const vmLookupResult = runVBoxManageImpl(
      vboxManageCommand,
      ['showvminfo', options.vmName, '--machinereadable'],
      deps
    );
    writeText(
      options.files.vmInfoPath,
      `${vmLookupResult.stdout}${vmLookupResult.stderr ? `\n${vmLookupResult.stderr}` : ''}`,
      deps
    );
    if (vmLookupResult.status !== 0) {
      throw new Error(
        `vm-not-found-or-inaccessible: ${vmLookupResult.stderr.trim() || vmLookupResult.stdout.trim() || options.vmName}`
      );
    }
    vmInfo = parseMachineReadableOutput(vmLookupResult.stdout);
    lastVmState = vmInfo.VMState ?? null;
    vmLifecycleEvents.push(
      summarizeLifecycleEvent(captureTimestampImpl(), lastVmState, 'initial-vm-state')
    );
    checks.vmRunning = {
      status: checkStatus(vmInfo.VMState === 'running'),
      vmState: vmInfo.VMState ?? null
    };
    if (checks.vmRunning.status !== 'passed') {
      throw new Error(`vm-not-running: ${vmInfo.VMState ?? 'unknown'}`);
    }
    updatePreparationLiveProgress(
      options.progressStatePath,
      options,
      (state) => {
        state.summary = 'VM is running. Polling guest-control readiness.';
        setCurrentPhase(state, {
          id: 'preparation',
          label: 'Preparation',
          status: 'running',
          detail: 'VM is running. Polling guest-control readiness.',
          progressPercent: 10
        });
        upsertStage(state, 'preparation', {
          label: 'Preparation',
          status: 'running',
          detail: 'VM is running. Polling guest-control readiness.',
          progressPercent: 10
        });
        return state;
      },
      deps,
      'VM is running and guest-control polling has started.'
    );

    guestPasswordFileWindows =
      translateAnyPathToWindowsImpl(options.guestPasswordFilePath, deps) ?? options.guestPasswordFilePath;

    const deadline = nowMsImpl() + options.waitTimeoutMs;
    while (nowMsImpl() <= deadline) {
      throwIfOperatorControlInterrupted(options.operatorControl, deps, 'preparation');
      const vmStateResult = runVBoxManageImpl(
        vboxManageCommand,
        ['showvminfo', options.vmName, '--machinereadable'],
        deps
      );
      if (vmStateResult.status === 0) {
        vmInfo = parseMachineReadableOutput(vmStateResult.stdout);
        const currentVmState = vmInfo.VMState ?? null;
        if (currentVmState !== lastVmState) {
          vmLifecycleEvents.push(
            summarizeLifecycleEvent(captureTimestampImpl(), currentVmState, 'vm-state-transition', {
              priorVmState: lastVmState
            })
          );
          lastVmState = currentVmState;
        }
        if (currentVmState === 'running') {
          restartRecoveryAttemptsSinceRunning = 0;
        }
        if (currentVmState === 'poweroff') {
          if (restartRecoveryAttemptsSinceRunning >= 1) {
            throw new Error('vm-relaunch-after-install-did-not-reach-running-state');
          }
          restartRecoveryAttemptsSinceRunning += 1;
          const recovery = recoverVmAfterInstallerRestart(
            options,
            vboxManageCommand,
            runVBoxManageImpl,
            captureTimestampImpl,
            deps
          );
          restartRecoveryActions.push(recovery);
          vmLifecycleEvents.push(
            summarizeLifecycleEvent(captureTimestampImpl(), 'poweroff', 'post-install-restart-recovery', {
              action: recovery.action
            })
          );
          updatePreparationLiveProgress(
            options.progressStatePath,
            options,
            (state) => {
              state.summary = 'Installer restart observed. Detaching ISO and relaunching the VM from disk.';
              setCurrentPhase(state, {
                id: 'preparation',
                label: 'Preparation',
                status: 'running',
                detail: 'Recovering from installer restart by detaching ISO and relaunching from disk.',
                progressPercent: 35
              });
              upsertStage(state, 'preparation', {
                label: 'Preparation',
                status: 'running',
                detail: 'Recovering from installer restart by detaching ISO and relaunching from disk.',
                progressPercent: 35
              });
              return state;
            },
            deps,
            'Installer restart recovery started.'
          );
          lastVmState = 'relaunch-requested';
          continue;
        }
      }

      throwIfOperatorControlInterrupted(options.operatorControl, deps, 'preparation');
      const guestProbeResult = runVBoxManageImpl(
        vboxManageCommand,
        [
          'guestcontrol',
          options.vmName,
          'run',
          '--exe=/usr/bin/env',
          `--username=${options.guestUser}`,
          `--passwordfile=${guestPasswordFileWindows}`,
          '--wait-stdout',
          '--wait-stderr',
          `--timeout=${String(options.pollIntervalMs)}`,
          '--',
          'bash',
          '-lc',
          buildGuestProbeScript(expected.installedExtensionId)
        ],
        deps
      );

      lastProbeResult = guestProbeResult;
      writeText(options.files.pollStdoutPath, guestProbeResult.stdout, deps);
      writeText(options.files.pollStderrPath, guestProbeResult.stderr, deps);

      if (guestProbeResult.status === 0) {
        lastProbeSummary = parseGuestProbeStdout(guestProbeResult.stdout, expected.installedExtensionId);
        guestControlFailureCount = 0;
        const waitProgressPercent = Math.max(
          10,
          Math.min(
            65,
            Math.round(
              ((options.waitTimeoutMs - Math.max(0, deadline - nowMsImpl())) / options.waitTimeoutMs) *
                55
            ) + 10
          )
        );
        const probeCapturedAt = captureTimestampImpl();
        pollAttempts.push({
          capturedAt: probeCapturedAt,
          actorPath: 'guest-control',
          guestControlStatus: 'passed',
          baseReady: lastProbeSummary.baseReady,
          guestAdditionsInstalled: lastProbeSummary.guestAdditionsInstalled,
          codeCommandAvailable: lastProbeSummary.codeCommandAvailable,
          extensionInstalled: lastProbeSummary.extensionInstalled
        });
        preparationActions.push(
          summarizePreparationAction(
            `guest-control-probe-${pollAttempts.length}`,
            'guest-control',
            'passed',
            probeCapturedAt,
            {
              guestControlStatus: 'passed',
              baseReady: lastProbeSummary.baseReady,
              guestAdditionsInstalled: lastProbeSummary.guestAdditionsInstalled,
              codeCommandAvailable: lastProbeSummary.codeCommandAvailable,
              extensionInstalled: lastProbeSummary.extensionInstalled
            }
          )
        );
        updatePreparationLiveProgress(
          options.progressStatePath,
          options,
          (state) => {
            const detail = [
              `guest-control=ready`,
              `base=${lastProbeSummary.baseReady ? 'yes' : 'no'}`,
              `vboxadd=${lastProbeSummary.guestAdditionsInstalled ? 'yes' : 'no'}`,
              `code=${lastProbeSummary.codeCommandAvailable ? 'yes' : 'no'}`,
              `extension=${lastProbeSummary.extensionInstalled ? 'yes' : 'no'}`
            ].join(' ');
            state.summary = `Preparation probe: ${detail}`;
            setCurrentPhase(state, {
              id: 'preparation',
              label: 'Preparation',
              status: 'running',
              detail,
              progressPercent: waitProgressPercent
            });
            upsertStage(state, 'preparation', {
              label: 'Preparation',
              status: 'running',
              detail,
              progressPercent: waitProgressPercent
            });
            if (!lastProbeSummary.baseReady || !lastProbeSummary.guestAdditionsInstalled) {
              setOperatorAction(
                state,
                options.entryMode === 'snapshot' ? 'wait' : 'attention',
                options.entryMode === 'snapshot'
                  ? 'Wait while the restored snapshot settles and the preparation lane rechecks base readiness.'
                  : 'If the Ubuntu installer or updater is still active in the VM, let it finish. The preparation lane is waiting for base readiness.'
              );
            } else {
              setOperatorAction(
                state,
                'wait',
                'Wait while the preparation lane installs governed guest prerequisites and the published extension.'
              );
            }
            return state;
          },
          deps
        );

        if (lastProbeSummary.baseReady && lastProbeSummary.guestAdditionsInstalled) {
          break;
        }

        if (!baseBootstrapAttempted) {
          throwIfOperatorControlInterrupted(options.operatorControl, deps, 'preparation');
          updatePreparationLiveProgress(
            options.progressStatePath,
            options,
            (state) => {
              state.summary = 'Guest-control is ready. Bootstrapping base preparation and Guest Additions.';
              setCurrentPhase(state, {
                id: 'preparation',
                label: 'Preparation',
                status: 'running',
                detail: 'Bootstrapping base preparation and Guest Additions inside the guest.',
                progressPercent: 70
              });
              upsertStage(state, 'preparation', {
                label: 'Preparation',
                status: 'running',
                detail: 'Bootstrapping base preparation and Guest Additions inside the guest.',
                progressPercent: 70
              });
              return state;
            },
            deps,
            'Guest base bootstrap started.'
          );
          baseBootstrapWorkspace = ensureGuestPreparationWorkspace(
            options,
            vboxManageCommand,
            guestPasswordFileWindows,
            guestTempDirectory,
            runVBoxManageImpl,
            deps
          );
          guestPasswordFileGuestPath = baseBootstrapWorkspace.guestPasswordFileGuestPath;
          baseBootstrapResult = runVBoxManageImpl(
            vboxManageCommand,
            [
              'guestcontrol',
              options.vmName,
              'run',
              '--exe=/usr/bin/env',
              `--username=${options.guestUser}`,
              `--passwordfile=${guestPasswordFileWindows}`,
              '--wait-stdout',
              '--wait-stderr',
              `--timeout=${String(options.installTimeoutMs)}`,
              '--',
              'bash',
              '-lc',
              buildGuestBasePreparationBootstrapScript(guestPasswordFileGuestPath)
            ],
            deps
          );
          writeText(options.files.bootstrapStdoutPath, baseBootstrapResult.stdout, deps);
          writeText(options.files.bootstrapStderrPath, baseBootstrapResult.stderr, deps);
          baseBootstrapAttempted = true;
          preparationActions.push(
            summarizePreparationAction(
              'guest-base-bootstrap',
              'guest-control',
              baseBootstrapResult.status === 0 ? 'completed' : 'failed',
              captureTimestampImpl(),
              {
                detail:
                  baseBootstrapResult.status === 0
                    ? 'Base readiness bootstrap completed through guest-control.'
                    : 'Base readiness bootstrap failed through guest-control.'
              }
            )
          );
          throwIfOperatorControlInterrupted(options.operatorControl, deps, 'preparation');
          if (baseBootstrapResult.status !== 0) {
            throw new Error(
              `guest-base-bootstrap-failed: ${baseBootstrapResult.stderr.trim() || baseBootstrapResult.stdout.trim() || 'unknown error'}`
            );
          }
          updatePreparationLiveProgress(
            options.progressStatePath,
            options,
            (state) => {
              state.summary = 'Guest base bootstrap completed. Rechecking readiness markers.';
              setCurrentPhase(state, {
                id: 'preparation',
                label: 'Preparation',
                status: 'running',
                detail: 'Base preparation bootstrap completed. Rechecking readiness markers.',
                progressPercent: 78
              });
              upsertStage(state, 'preparation', {
                label: 'Preparation',
                status: 'running',
                detail: 'Base preparation bootstrap completed. Rechecking readiness markers.',
                progressPercent: 78
              });
              return state;
            },
            deps,
            'Guest base bootstrap completed.'
          );
          continue;
        }
      } else {
        guestControlFailureCount += 1;
        const failureCapturedAt = captureTimestampImpl();
        pollAttempts.push({
          capturedAt: failureCapturedAt,
          actorPath: 'guest-control',
          guestControlStatus: 'failed',
          errorSummary: guestProbeResult.stderr.trim() || guestProbeResult.stdout.trim() || 'unknown error'
        });
        preparationActions.push(
          summarizePreparationAction(
            `guest-control-probe-${pollAttempts.length}`,
            'guest-control',
            'failed',
            failureCapturedAt,
            {
              guestControlStatus: 'failed',
              errorSummary:
                guestProbeResult.stderr.trim() || guestProbeResult.stdout.trim() || 'unknown error'
            }
          )
        );
        updatePreparationLiveProgress(
          options.progressStatePath,
          options,
          (state) => {
            const detail =
              guestProbeResult.stderr.trim() || guestProbeResult.stdout.trim() || 'guest control not ready';
            state.summary = `Waiting for guest-control access: ${detail}`;
            setCurrentPhase(state, {
              id: 'preparation',
              label: 'Preparation',
              status: 'running',
              detail,
              progressPercent: 12
            });
            upsertStage(state, 'preparation', {
              label: 'Preparation',
              status: 'running',
              detail,
              progressPercent: 12
            });
            setOperatorAction(
              state,
              options.entryMode === 'snapshot' ? 'wait' : 'attention',
              options.entryMode === 'snapshot'
                ? 'Wait while the preparation lane keeps polling guest-control access from the restored snapshot baseline.'
                : 'Continue the Ubuntu install or let the updater finish in the VM. The preparation lane is still waiting for guest-control access.'
            );
            return state;
          },
          deps
        );

        if (
          !desktopFallbackCompleted &&
          guestControlFailureCount >= desktopFallbackGuestControlFailureThreshold &&
          guestControlFailureCount - lastDesktopFallbackFailureCount >= desktopFallbackRetryFailureInterval &&
          (vmInfo?.VMState ?? lastVmState) === 'running'
        ) {
          const desktopFallbackFailureCount = guestControlFailureCount;
          updatePreparationLiveProgress(
            options.progressStatePath,
            options,
            (state) => {
              state.summary =
                'Guest-control is still unavailable. Running the governed desktop fallback on the visible VM surface.';
              setCurrentPhase(state, {
                id: 'preparation',
                label: 'Preparation',
                status: 'running',
                detail:
                  'Guest-control is still unavailable while the VM is running. MPRR is attempting the governed desktop-replay fallback.',
                progressPercent: 20
              });
              upsertStage(state, 'preparation', {
                label: 'Preparation',
                status: 'running',
                detail:
                  'Attempting the governed desktop-replay fallback while guest-control remains unavailable.',
                progressPercent: 20
              });
              setOperatorAction(
                state,
                'wait',
                'Wait while MPRR drives the governed desktop fallback on the visible VM surface.'
              );
              return state;
            },
            deps,
            'Desktop fallback actuator started.'
          );

          let desktopFallbackError = null;
          try {
            desktopFallbackReceipt = runVirtualBoxVmGuestPreparationDesktopFallbackActuatorImpl(
              {
                vmName: options.vmName,
                outputDirectory: options.outputDirectory,
                shortcutKeys: '^%t',
                triggerCondition: `running-vm-after-${guestControlFailureCount}-guest-control-failures`,
                assertContinueImpl: () =>
                  throwIfOperatorControlInterrupted(
                    options.operatorControl,
                    deps,
                    'preparation-desktop-fallback'
                  )
              },
              deps
            );
          } catch (error) {
            desktopFallbackError = error;
          } finally {
            desktopFallbackReceipt =
              readJsonIfExists(options.files.desktopFallbackReceiptPath, deps) ?? desktopFallbackReceipt;
          }

          if (desktopFallbackReceipt) {
            preparationActions.push(
              summarizePreparationAction(
                'desktop-fallback-open-terminal',
                'desktop-replay',
                desktopFallbackReceipt.status,
                desktopFallbackReceipt.completedAt ?? desktopFallbackReceipt.startedAt ?? failureCapturedAt,
                {
                  receiptPath: options.files.desktopFallbackReceiptPath,
                  actionLedgerPath: options.files.desktopFallbackActionLedgerPath,
                  triggerCondition: desktopFallbackReceipt.triggerCondition ?? null,
                  shortcutKeys: desktopFallbackReceipt.shortcutKeys ?? '^%t',
                  failureReason: desktopFallbackReceipt.failureReason ?? null
                }
              )
            );
          }

          if (desktopFallbackError) {
            throw desktopFallbackError;
          }

          if (!desktopFallbackReceipt || desktopFallbackReceipt.status !== 'completed') {
            if (
              desktopFallbackReceipt?.status === 'blocked' &&
              desktopFallbackReceipt.failureReason === 'desktop-surface-not-ready'
            ) {
              lastDesktopFallbackFailureCount = desktopFallbackFailureCount;
              updatePreparationLiveProgress(
                options.progressStatePath,
                options,
                (state) => {
                  state.summary =
                    'Desktop fallback deferred because the host-visible VM surface is not ready yet. Rechecking boot progress and guest-control readiness.';
                  setCurrentPhase(state, {
                    id: 'preparation',
                    label: 'Preparation',
                    status: 'running',
                    detail:
                      'The governed desktop fallback observed a non-desktop host-visible VM surface. MPRR is continuing to poll until the visible Ubuntu surface is eligible.',
                    progressPercent: 18
                  });
                  upsertStage(state, 'preparation', {
                    label: 'Preparation',
                    status: 'running',
                    detail:
                      'Desktop fallback deferred because the visible VM surface is still not eligible.',
                    progressPercent: 18
                  });
                  setOperatorAction(
                    state,
                    'attention',
                    'Wait for the visible Ubuntu desktop surface to appear. MPRR will retry the governed desktop fallback when the VM surface is eligible.'
                  );
                  return state;
                },
                deps,
                'Desktop fallback deferred because the host-visible surface is not ready yet.'
              );
              continue;
            }
            throw new Error(
              desktopFallbackReceipt?.failureReason ??
                'guest-preparation-desktop-fallback-did-not-complete'
            );
          }

          desktopFallbackCompleted = true;
          lastDesktopFallbackFailureCount = desktopFallbackFailureCount;

          updatePreparationLiveProgress(
            options.progressStatePath,
            options,
            (state) => {
              state.summary =
                'Desktop fallback completed. Rechecking guest-control readiness.';
              setCurrentPhase(state, {
                id: 'preparation',
                label: 'Preparation',
                status: 'running',
                detail:
                  'Desktop fallback completed. Rechecking guest-control readiness and continuing the governed preparation lane.',
                progressPercent: 24
              });
              upsertStage(state, 'preparation', {
                label: 'Preparation',
                status: 'running',
                detail:
                  'Desktop fallback completed. Rechecking guest-control readiness.',
                progressPercent: 24
              });
              setOperatorAction(
                state,
                'wait',
                'Wait while MPRR rechecks guest-control readiness after the governed desktop fallback.'
              );
              return state;
            },
            deps,
            'Desktop fallback actuator completed.'
          );
          continue;
        }
      }

      throwIfOperatorControlInterrupted(options.operatorControl, deps, 'preparation');
      sleepImpl(options.pollIntervalMs);
    }

    if (!lastProbeSummary || !lastProbeSummary.baseReady || !lastProbeSummary.guestAdditionsInstalled) {
      throw new Error(
        lastProbeResult?.status === 0
          ? 'guest-base-ready-or-vboxadd-not-ready-before-timeout'
          : `guestcontrol-not-ready-before-timeout: ${lastProbeResult?.stderr.trim() || lastProbeResult?.stdout.trim() || 'unknown error'}`
      );
    }

    if (!lastProbeSummary.codeCommandAvailable || !lastProbeSummary.extensionInstalled) {
      throwIfOperatorControlInterrupted(options.operatorControl, deps, 'preparation');
      updatePreparationLiveProgress(
        options.progressStatePath,
        options,
        (state) => {
          state.summary =
            'Installing governed guest dependencies, VS Code, and the published vi-history-suite extension inside the guest.';
          setCurrentPhase(state, {
            id: 'preparation',
            label: 'Preparation',
            status: 'running',
            detail:
              'Installing git, VS Code, the published vi-history-suite Marketplace extension, and the governed Docker dependency contract.',
            progressPercent: 88
          });
          upsertStage(state, 'preparation', {
            label: 'Preparation',
            status: 'running',
            detail:
              'Installing git, VS Code, the published vi-history-suite Marketplace extension, and the governed Docker dependency contract.',
            progressPercent: 88
          });
          return state;
        },
        deps,
        'Guest provisioning started.'
      );
      if (!baseBootstrapWorkspace) {
        baseBootstrapWorkspace = ensureGuestPreparationWorkspace(
          options,
          vboxManageCommand,
          guestPasswordFileWindows,
          guestTempDirectory,
          runVBoxManageImpl,
          deps
        );
        guestPasswordFileGuestPath = baseBootstrapWorkspace.guestPasswordFileGuestPath;
      }

      installResult = runVBoxManageImpl(
        vboxManageCommand,
        [
          'guestcontrol',
          options.vmName,
          'run',
          '--exe=/usr/bin/env',
          `--username=${options.guestUser}`,
          `--passwordfile=${guestPasswordFileWindows}`,
          '--wait-stdout',
          '--wait-stderr',
          `--timeout=${String(options.installTimeoutMs)}`,
          '--',
          'bash',
          '-lc',
          buildGuestPreparationScript(
            guestPasswordFileGuestPath,
            options.marketplaceItemName,
            expected.installedExtensionId,
            expected.codeInstallChannel
          )
        ],
        deps
      );
      writeText(options.files.installStdoutPath, installResult.stdout, deps);
      writeText(options.files.installStderrPath, installResult.stderr, deps);
      preparationActions.push(
        summarizePreparationAction(
          'guest-dependency-install',
          'guest-control',
          installResult.status === 0 ? 'completed' : 'failed',
          captureTimestampImpl(),
          {
            detail:
              installResult.status === 0
                ? 'Dependency contract install completed through guest-control.'
                : 'Dependency contract install failed through guest-control.'
          }
        )
      );
      const installEvidence = parseMachineReadableOutput(installResult.stdout);
      dependencyContract = buildGuestPreparationDependencyContract(
        installEvidence,
        options,
        expected,
        guestPasswordFileGuestPath,
        captureTimestampImpl()
      );
      privilegedHelperReceipt = buildGuestPreparationPrivilegedHelperReceipt(
        installEvidence,
        options,
        guestPasswordFileGuestPath,
        captureTimestampImpl()
      );
      writeJson(options.files.dependencyContractPath, dependencyContract, deps);
      writeJson(options.files.privilegedHelperReceiptPath, privilegedHelperReceipt, deps);
      throwIfOperatorControlInterrupted(options.operatorControl, deps, 'preparation');
      if (installResult.status !== 0) {
        throw new Error(
          `guest-provisioning-failed: ${installResult.stderr.trim() || installResult.stdout.trim() || 'unknown error'}`
        );
      }
      if (dependencyContract.contractStatus !== 'passed') {
        throw new Error(
          `guest-preparation-dependency-contract-failed: ${dependencyContract.failedChecks.join(', ') || 'unknown error'}`
        );
      }
      if (privilegedHelperReceipt.status !== 'passed') {
        throw new Error(
          `guest-preparation-privileged-helper-failed: ${privilegedHelperReceipt.failureReasons.join(', ') || 'unknown error'}`
        );
      }
    } else {
      writeText(options.files.installStdoutPath, '__MPRR_GUEST_PREPARATION_SKIPPED__=already-prepared\n', deps);
      writeText(options.files.installStderrPath, '', deps);
      preparationActions.push(
        summarizePreparationAction(
          'guest-dependency-install',
          'guest-control',
          'skipped',
          captureTimestampImpl(),
          {
            detail: 'Guest-control probe already reported the governed dependency contract as satisfied.'
          }
        )
      );
    }

    throwIfOperatorControlInterrupted(options.operatorControl, deps, 'preparation');
    updatePreparationLiveProgress(
      options.progressStatePath,
      options,
      (state) => {
        state.summary =
          'Guest dependency contract is satisfied. Verifying governed Docker readiness in the same VS Code execution context.';
        setCurrentPhase(state, {
          id: 'preparation',
          label: 'Preparation',
          status: 'running',
          detail:
            'Verifying Docker daemon reachability and the governed VS Code Docker context before guest-ready proof.',
          progressPercent: 92
        });
        upsertStage(state, 'preparation', {
          label: 'Preparation',
          status: 'running',
          detail:
            'Verifying Docker daemon reachability and the governed VS Code Docker context before guest-ready proof.',
          progressPercent: 92
        });
        upsertStage(state, 'guest-ready', {
          label: 'Guest-ready proof',
          status: 'pending',
          detail: 'Waiting for the Docker readiness gate to pass.'
        });
        return state;
      },
      deps,
      'Docker readiness verification started.'
    );
    baseBootstrapWorkspace = ensureGuestPreparationWorkspace(
      options,
      vboxManageCommand,
      guestPasswordFileWindows,
      guestTempDirectory,
      runVBoxManageImpl,
      deps
    );
    guestPasswordFileGuestPath = baseBootstrapWorkspace.guestPasswordFileGuestPath;
    dockerReadinessResult = runVBoxManageImpl(
      vboxManageCommand,
      [
        'guestcontrol',
        options.vmName,
        'run',
        '--exe=/usr/bin/env',
        `--username=${options.guestUser}`,
        `--passwordfile=${guestPasswordFileWindows}`,
        '--wait-stdout',
        '--wait-stderr',
        `--timeout=${String(options.installTimeoutMs)}`,
        '--',
        'bash',
        '-lc',
        buildGuestPreparationDockerReadinessScript(
          guestPasswordFileGuestPath,
          expected.codeInstallChannel
        )
      ],
      deps
    );
    writeText(options.files.dockerReadinessStdoutPath, dockerReadinessResult.stdout, deps);
    writeText(options.files.dockerReadinessStderrPath, dockerReadinessResult.stderr, deps);
    preparationActions.push(
      summarizePreparationAction(
        'guest-docker-readiness',
        'guest-control',
        dockerReadinessResult.status === 0 ? 'completed' : 'failed',
        captureTimestampImpl(),
        {
          detail:
            dockerReadinessResult.status === 0
              ? 'Docker readiness gate completed through guest-control.'
              : 'Docker readiness gate failed through guest-control.'
        }
      )
    );
    dockerReadinessReceipt = buildGuestPreparationDockerReadinessReceipt(
      parseMachineReadableOutput(dockerReadinessResult.stdout),
      options,
      expected,
      captureTimestampImpl()
    );
    writeJson(options.files.dockerReadinessReceiptPath, dockerReadinessReceipt, deps);
    throwIfOperatorControlInterrupted(options.operatorControl, deps, 'preparation');
    if (dockerReadinessResult.status !== 0) {
      throw new Error(
        `guest-docker-readiness-probe-failed: ${dockerReadinessResult.stderr.trim() || dockerReadinessResult.stdout.trim() || 'unknown error'}`
      );
    }
    if (dockerReadinessReceipt.status !== 'passed') {
      throw new Error(
        `guest-docker-readiness-gate-failed: ${dockerReadinessReceipt.failedChecks.join(', ') || 'unknown error'}`
      );
    }
    if (expected.enforceRepoTargetAndRightClickProof === true) {
      throwIfOperatorControlInterrupted(options.operatorControl, deps, 'preparation');
      updatePreparationLiveProgress(
        options.progressStatePath,
        options,
        (state) => {
          state.summary =
            'Docker readiness is satisfied. Governing the repo target and right-click proof boundary before guest-ready proof.';
          setCurrentPhase(state, {
            id: 'preparation',
            label: 'Preparation',
            status: 'running',
            detail:
              'Refreshing the governed repo target, opening VS Code on that repo, and retaining right-click proof evidence.',
            progressPercent: 93
          });
          upsertStage(state, 'preparation', {
            label: 'Preparation',
            status: 'running',
            detail:
              'Governing repo target and right-click proof boundary before guest-ready proof.',
            progressPercent: 93
          });
          return state;
        },
        deps,
        'Repo target and right-click proof verification started.'
      );
      baseBootstrapWorkspace = ensureGuestPreparationWorkspace(
        options,
        vboxManageCommand,
        guestPasswordFileWindows,
        guestTempDirectory,
        runVBoxManageImpl,
        deps
      );
      guestPasswordFileGuestPath = baseBootstrapWorkspace.guestPasswordFileGuestPath;
      repoTargetResult = runVBoxManageImpl(
        vboxManageCommand,
        [
          'guestcontrol',
          options.vmName,
          'run',
          '--exe=/usr/bin/env',
          `--username=${options.guestUser}`,
          `--passwordfile=${guestPasswordFileWindows}`,
          '--wait-stdout',
          '--wait-stderr',
          `--timeout=${String(options.installTimeoutMs)}`,
          '--',
          'bash',
          '-lc',
          buildGuestPreparationRepoTargetAndRightClickProofScript(
            guestPasswordFileGuestPath,
            expected.governedRepoUrl,
            expected.governedRepoLocalPath,
            expected.governedViTargetPath,
            expected.governedExplorerCommandLabel,
            expected.codeInstallChannel
          )
        ],
        deps
      );
      writeText(options.files.repoTargetStdoutPath, repoTargetResult.stdout, deps);
      writeText(options.files.repoTargetStderrPath, repoTargetResult.stderr, deps);
      preparationActions.push(
        summarizePreparationAction(
          'guest-repo-target-and-right-click-proof',
          'guest-control',
          repoTargetResult.status === 0 ? 'completed' : 'failed',
          captureTimestampImpl(),
          {
            detail:
              repoTargetResult.status === 0
                ? 'Governed repo target and right-click proof boundary completed through guest-control.'
                : 'Governed repo target and right-click proof boundary failed through guest-control.'
          }
        )
      );
      const repoTargetEvidence = parseMachineReadableOutput(repoTargetResult.stdout);
      repoTargetReceipt = buildGuestPreparationRepoTargetReceipt(
        repoTargetEvidence,
        expected,
        captureTimestampImpl()
      );
      rightClickProofReceipt = buildGuestPreparationRightClickProofReceipt(
        repoTargetEvidence,
        expected,
        captureTimestampImpl()
      );
      writeJson(options.files.repoTargetReceiptPath, repoTargetReceipt, deps);
      writeJson(options.files.rightClickProofReceiptPath, rightClickProofReceipt, deps);
      throwIfOperatorControlInterrupted(options.operatorControl, deps, 'preparation');
      if (repoTargetResult.status !== 0) {
        throw new Error(
          `guest-repo-target-proof-failed: ${repoTargetResult.stderr.trim() || repoTargetResult.stdout.trim() || 'unknown error'}`
        );
      }
      if (repoTargetReceipt.status !== 'passed') {
        throw new Error(
          `guest-repo-target-gate-failed: ${repoTargetReceipt.failedChecks.join(', ') || 'unknown error'}`
        );
      }
      if (rightClickProofReceipt.status !== 'passed') {
        throw new Error(
          `guest-right-click-proof-gate-failed: ${rightClickProofReceipt.failedChecks.join(', ') || 'unknown error'}`
        );
      }
    }
    updatePreparationLiveProgress(
      options.progressStatePath,
      options,
      (state) => {
        state.summary =
          expected.enforceRepoTargetAndRightClickProof === true
            ? 'Guest dependency contract, Docker readiness, and governed repo-target proof are satisfied. Running the authoritative guest-ready probe.'
            : 'Guest dependency contract and Docker readiness are satisfied. Running the authoritative guest-ready probe.';
        setCurrentPhase(state, {
          id: 'guest-ready',
          label: 'Guest-ready proof',
          status: 'running',
          detail:
            expected.enforceRepoTargetAndRightClickProof === true
              ? 'Guest dependency contract, Docker readiness, and governed repo-target proof are satisfied. Running the authoritative guest-ready probe.'
              : 'Guest dependency contract and Docker readiness are satisfied. Running the authoritative guest-ready probe.',
          progressPercent: 94
        });
        upsertStage(state, 'preparation', {
          label: 'Preparation',
          status: 'completed',
          detail:
            expected.enforceRepoTargetAndRightClickProof === true
              ? 'Guest dependency contract, Docker readiness, and governed repo-target proof satisfied.'
              : 'Guest dependency contract and Docker readiness satisfied.',
          progressPercent: 100
        });
        upsertStage(state, 'guest-ready', {
          label: 'Guest-ready proof',
          status: 'running',
          detail: 'Running the authoritative guest-ready probe.',
          progressPercent: 94
        });
        return state;
      },
      deps,
      'Docker readiness gate passed.'
    );

    throwIfOperatorControlInterrupted(options.operatorControl, deps, 'preparation');
    guestReadyReceipt = runVirtualBoxVmGuestReadyProbeImpl(
      {
        procedureProfilePath: options.readyProcedureProfilePath,
        vmName: options.vmName,
        guestPasswordFile: options.guestPasswordFilePath
      },
      deps
    );
    if (guestReadyReceipt.authorityStatus !== 'authoritative') {
      throw new Error(
        `guest-ready-not-authoritative: ${(guestReadyReceipt.nonAuthoritativeReasons ?? []).join('; ') || 'unknown'}`
      );
    }
    updatePreparationLiveProgress(
      options.progressStatePath,
      options,
      (state) => {
        state.overallStatus = 'ready';
        state.summary = 'Guest-ready proof is authoritative. The explicit guest capture lane can now start.';
        setCurrentPhase(state, {
          id: 'guest-ready',
          label: 'Guest-ready proof',
          status: 'completed',
          detail: 'Guest-ready proof is authoritative.',
          progressPercent: 100
        });
        upsertStage(state, 'preparation', {
          label: 'Preparation',
          status: 'completed',
          detail: 'Guest preparation completed.',
          progressPercent: 100
        });
        upsertStage(state, 'guest-ready', {
          label: 'Guest-ready proof',
          status: 'completed',
          detail: 'Guest-ready proof is authoritative.',
          progressPercent: 100
        });
        setOperatorAction(
          state,
          'complete',
          'Guest-ready proof is authoritative. The explicit VirtualBox VM guest capture lane can start from this zero-lineage attempt.'
        );
        return state;
      },
      deps,
      'Guest-ready proof became authoritative.'
    );

    const receipt = {
      schemaVersion: 'virtualbox-vm-guest-preparation-receipt-v1',
      startedAt: options.now.toISOString(),
      completedAt: new Date().toISOString(),
      authorityStatus: 'authoritative',
      preparationStatus: 'prepared',
      procedure: summarizeProcedureProfile(options.procedureProfile),
      fixture: options.procedureProfile.fixture,
      vmProfileId: expected.vmProfileId,
      vmName: options.vmName,
      guestPlatformId: expected.guestPlatformId,
      installedExtensionId: expected.installedExtensionId,
      outputDirectory: options.outputDirectory,
      files: {
        receiptPath: options.files.receiptPath,
        dependencyContractPath: options.files.dependencyContractPath,
        privilegedHelperReceiptPath: options.files.privilegedHelperReceiptPath,
        dockerReadinessReceiptPath: options.files.dockerReadinessReceiptPath,
        repoTargetReceiptPath: options.files.repoTargetReceiptPath,
        rightClickProofReceiptPath: options.files.rightClickProofReceiptPath,
        desktopFallbackReceiptPath: options.files.desktopFallbackReceiptPath,
        desktopFallbackActionLedgerPath: options.files.desktopFallbackActionLedgerPath,
        desktopFallbackPreScreenshotPath: options.files.desktopFallbackPreScreenshotPath,
        desktopFallbackPostScreenshotPath: options.files.desktopFallbackPostScreenshotPath,
        vmInfoPath: options.files.vmInfoPath,
        pollStdoutPath: options.files.pollStdoutPath,
        pollStderrPath: options.files.pollStderrPath,
        bootstrapStdoutPath: options.files.bootstrapStdoutPath,
        bootstrapStderrPath: options.files.bootstrapStderrPath,
        installStdoutPath: options.files.installStdoutPath,
        installStderrPath: options.files.installStderrPath,
        dockerReadinessStdoutPath: options.files.dockerReadinessStdoutPath,
        dockerReadinessStderrPath: options.files.dockerReadinessStderrPath,
        repoTargetStdoutPath: options.files.repoTargetStdoutPath,
        repoTargetStderrPath: options.files.repoTargetStderrPath
      },
      packageSource: {
        installSource: 'marketplace',
        marketplaceItemName: options.marketplaceItemName,
        marketplaceUrl: options.marketplaceUrl,
        codeInstallChannel: expected.codeInstallChannel
      },
      probe: {
        guestUser: options.guestUser,
        waitTimeoutMs: options.waitTimeoutMs,
        pollIntervalMs: options.pollIntervalMs,
        installTimeoutMs: options.installTimeoutMs,
        vboxManageCommand
      },
      checks,
      pollAttempts,
      preparationActions,
      vmLifecycleEvents,
      restartRecoveryActions,
      kickoff: kickoffSummary,
      snapshotBaseline: snapshotBaselineSummary,
      operatorControl: operatorControlSummary,
      preProvisionSummary: lastProbeSummary,
      dependencyContract,
      privilegedHelperReceipt,
      dockerReadinessReceipt,
      repoTargetReceipt,
      rightClickProofReceipt,
      desktopFallbackReceipt,
      guestReadyReceipt: summarizeGuestReadyReceipt(guestReadyReceipt),
      nonAuthoritativeReasons: [],
      cleanup: null,
      baseBootstrapResult: summarizeVBoxResult(baseBootstrapResult),
      installResult: summarizeVBoxResult(installResult),
      dockerReadinessResult: summarizeVBoxResult(dockerReadinessResult),
      repoTargetResult: summarizeVBoxResult(repoTargetResult)
    };
    writeJson(options.files.receiptPath, receipt, deps);
    return receipt;
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    nonAuthoritativeReasons.push(reason);

    if (!destroyResult) {
      if (preserveVmLineageOnFailure) {
        destroyResult = buildSkippedDestroyResult('snapshot-baseline-preserved');
      } else if (!vboxManageCommand) {
        destroyResult = buildSkippedDestroyResult('vboxmanage-unavailable');
      } else {
        if (!vmInfo) {
          const refreshedLookup = runVBoxManageImpl(
            vboxManageCommand,
            ['showvminfo', options.vmName, '--machinereadable'],
            deps
          );
          if (refreshedLookup.status === 0) {
            vmInfo = parseMachineReadableOutput(refreshedLookup.stdout);
          }
        }
        if (!vmInfo) {
          destroyResult = buildSkippedDestroyResult('vm-not-found-or-inaccessible');
        } else {
          destroyResult = destroyVmLineage(
            options.vmName,
            vmInfo.VMState ?? null,
            vboxManageCommand,
            runVBoxManageImpl,
            deps
          );
        }
      }
    }

    const receipt = {
      schemaVersion: 'virtualbox-vm-guest-preparation-receipt-v1',
      startedAt: options.now.toISOString(),
      completedAt: captureTimestampImpl(),
      authorityStatus: 'non-authoritative',
      preparationStatus: 'poisoned',
      procedure: summarizeProcedureProfile(options.procedureProfile),
      fixture: options.procedureProfile.fixture,
      vmProfileId: expected.vmProfileId,
      vmName: options.vmName,
      guestPlatformId: expected.guestPlatformId,
      installedExtensionId: expected.installedExtensionId,
      outputDirectory: options.outputDirectory,
      files: {
        receiptPath: options.files.receiptPath,
        dependencyContractPath: options.files.dependencyContractPath,
        privilegedHelperReceiptPath: options.files.privilegedHelperReceiptPath,
        dockerReadinessReceiptPath: options.files.dockerReadinessReceiptPath,
        repoTargetReceiptPath: options.files.repoTargetReceiptPath,
        rightClickProofReceiptPath: options.files.rightClickProofReceiptPath,
        desktopFallbackReceiptPath: options.files.desktopFallbackReceiptPath,
        desktopFallbackActionLedgerPath: options.files.desktopFallbackActionLedgerPath,
        desktopFallbackPreScreenshotPath: options.files.desktopFallbackPreScreenshotPath,
        desktopFallbackPostScreenshotPath: options.files.desktopFallbackPostScreenshotPath,
        vmInfoPath: options.files.vmInfoPath,
        pollStdoutPath: options.files.pollStdoutPath,
        pollStderrPath: options.files.pollStderrPath,
        bootstrapStdoutPath: options.files.bootstrapStdoutPath,
        bootstrapStderrPath: options.files.bootstrapStderrPath,
        installStdoutPath: options.files.installStdoutPath,
        installStderrPath: options.files.installStderrPath,
        dockerReadinessStdoutPath: options.files.dockerReadinessStdoutPath,
        dockerReadinessStderrPath: options.files.dockerReadinessStderrPath,
        repoTargetStdoutPath: options.files.repoTargetStdoutPath,
        repoTargetStderrPath: options.files.repoTargetStderrPath
      },
      packageSource: {
        installSource: 'marketplace',
        marketplaceItemName: options.marketplaceItemName,
        marketplaceUrl: options.marketplaceUrl,
        codeInstallChannel: expected.codeInstallChannel
      },
      probe: {
        guestUser: options.guestUser,
        waitTimeoutMs: options.waitTimeoutMs,
        pollIntervalMs: options.pollIntervalMs,
        installTimeoutMs: options.installTimeoutMs,
        vboxManageCommand: vboxManageCommand ?? null
      },
      checks,
      pollAttempts,
      preparationActions,
      vmLifecycleEvents,
      restartRecoveryActions,
      kickoff: kickoffSummary,
      snapshotBaseline: snapshotBaselineSummary,
      operatorControl: summarizeOperatorControlSession(options.operatorControl, deps),
      preProvisionSummary: lastProbeSummary,
      dependencyContract,
      privilegedHelperReceipt,
      dockerReadinessReceipt,
      repoTargetReceipt,
      rightClickProofReceipt,
      desktopFallbackReceipt,
      guestReadyReceipt: guestReadyReceipt ? summarizeGuestReadyReceipt(guestReadyReceipt) : null,
      nonAuthoritativeReasons,
      cleanup: {
        destroyOnNonAuthoritative: !preserveVmLineageOnFailure,
        destroyResult
      },
      baseBootstrapResult: summarizeVBoxResult(baseBootstrapResult),
      installResult: summarizeVBoxResult(installResult),
      dockerReadinessResult: summarizeVBoxResult(dockerReadinessResult),
      repoTargetResult: summarizeVBoxResult(repoTargetResult)
    };
    updatePreparationLiveProgress(
      options.progressStatePath,
      options,
      (state) => {
        if (isOperatorControlStopReason(reason)) {
          state.overallStatus = 'running';
          state.summary =
            'Operator stop acknowledged during preparation. Review-capture sealing, operator-event transport sealing, and cleanup are continuing.';
          setCurrentPhase(state, {
            id: 'cleanup',
            label: 'Cleanup',
            status: 'running',
            detail: 'Preparation yielded to operator stop. Waiting for review-capture sealing, operator-event transport sealing, and cleanup.',
            progressPercent: 90
          });
          upsertStage(state, 'preparation', {
            label: 'Preparation',
            status: 'failed',
            detail: 'Operator stop requested during preparation.',
            progressPercent: 100
          });
          upsertStage(state, 'cleanup', {
            label: 'Cleanup',
            status: 'running',
            detail: 'Preparation cleanup finished. Supporting runtime sealing is still active.',
            progressPercent: 90
          });
          setOperatorAction(
            state,
            'wait',
            'Wait while review-capture sealing, operator-event transport sealing, and cleanup complete.'
          );
        } else if (isOperatorControlAbortReason(reason)) {
          state.overallStatus = 'running';
          state.summary =
            'Operator abort acknowledged during preparation. Review-capture sealing and cleanup are continuing.';
          setCurrentPhase(state, {
            id: 'cleanup',
            label: 'Cleanup',
            status: 'running',
            detail: 'Preparation yielded to operator abort. Waiting for review-capture sealing, operator-event transport sealing, and cleanup.',
            progressPercent: 90
          });
          upsertStage(state, 'preparation', {
            label: 'Preparation',
            status: 'failed',
            detail: 'Operator abort requested during preparation.',
            progressPercent: 100
          });
          upsertStage(state, 'cleanup', {
            label: 'Cleanup',
            status: 'running',
            detail: 'Preparation cleanup finished. Supporting runtime sealing is still active.',
            progressPercent: 90
          });
          setOperatorAction(
            state,
            'wait',
            'Wait while review-capture sealing, operator-event transport sealing, and cleanup complete.'
          );
        } else {
          state.overallStatus = 'poisoned';
          state.summary = `Preparation poisoned: ${reason}`;
          setCurrentPhase(state, {
            id: 'preparation-failed',
            label: 'Preparation failed',
            status: 'failed',
            detail: reason,
            progressPercent: 100
          });
          upsertStage(state, 'preparation', {
            label: 'Preparation',
            status: 'failed',
            detail: reason,
            progressPercent: 100
          });
          upsertStage(state, 'cleanup', {
            label: 'Cleanup',
            status: destroyResult?.status === 'destroyed' ? 'completed' : 'failed',
            detail: `Poisoned lineage cleanup: ${destroyResult?.status ?? 'unknown'}.`,
            progressPercent: 100
          });
          setOperatorAction(
            state,
            'blocked',
            preserveVmLineageOnFailure
              ? 'Preparation poisoned against the preserved snapshot baseline. Restore the snapshot and rerun preparation instead of falling back to kickoff.'
              : 'Preparation poisoned and the VM lineage was destroyed. Start a fresh zero-lineage kickoff instead of repairing this lineage in place.'
          );
        }
        return state;
      },
      deps,
      `Guest preparation poisoned: ${reason}`,
      'error'
    );
    writeJson(options.files.receiptPath, receipt, deps);
    return receipt;
  }
}

function main(argv = process.argv.slice(2)) {
  const parsed = parseArgs(argv);
  if (parsed.helpRequested) {
    process.stdout.write(`${usage()}\n`);
    return;
  }

  const receipt = runVirtualBoxVmGuestPreparationProcedureLane(parsed);
  process.stdout.write(`${parsed.json ? JSON.stringify(receipt, null, 2) : JSON.stringify(receipt, null, 2)}\n`);
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
  }
}

module.exports = {
  buildGuestBasePreparationBootstrapScript,
  buildGuestPreparationDependencyContract,
  buildGuestPreparationDockerReadinessReceipt,
  buildGuestPreparationDockerReadinessScript,
  buildGuestPreparationPrivilegedHelperReceipt,
  buildGuestPreparationRepoTargetAndRightClickProofScript,
  buildGuestPreparationRepoTargetReceipt,
  buildGuestPreparationRightClickProofReceipt,
  buildGuestPreparationScript,
  ensureGuestPreparationWorkspace,
  loadKickoffReceipt,
  parseMachineReadableOutput,
  parseArgs,
  receiptFileName,
  resolveEffectiveOptions,
  runVBoxManageCommand,
  runVirtualBoxVmGuestPreparationProcedureLane
};
