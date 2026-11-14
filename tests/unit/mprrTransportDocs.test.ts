import * as fs from 'node:fs';
import * as path from 'node:path';

import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(__dirname, '..', '..');

function read(relativePath: string) {
  return fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');
}

function normalizeWhitespace(text: string) {
  return text.replace(/([A-Za-z])-\s+([A-Za-z])/g, '$1-$2').replace(/\s+/g, ' ');
}

describe('MPRR transport docs alignment', () => {
  it('keeps the repo boundary and transport proof surface aligned', () => {
    const readme = read('README.md');
    const normalizedReadme = normalizeWhitespace(readme);
    const adr = read('docs/architecture/adr/ADR-0001-mprr-tdms-transport-and-fixture-repo-boundary.md');
    const workflowAdr = read('docs/architecture/adr/ADR-0002-agent-operated-local-validation-and-evidence-workflow.md');
    const replayAdr = read('docs/architecture/adr/ADR-0003-reader-driven-normalized-replay-timeline-surface.md');
    const syntheticReplayAdr = read(
      'docs/architecture/adr/ADR-0004-synthetic-vm-replay-proof-before-real-vm-injection.md'
    );
    const virtualBoxReplayBridgeAdr = read(
      'docs/architecture/adr/ADR-0005-virtualbox-shared-folder-replay-bridge-before-guest-input-adapter.md'
    );
    const hostGovernedReplayAdr = read(
      'docs/architecture/adr/ADR-0006-host-governed-replay-controller-and-target-sinks.md'
    );
    const guestReplayAdapterAdr = read(
      'docs/architecture/adr/ADR-0007-virtualbox-guest-replay-adapter-from-staged-bridge-artifacts.md'
    );
    const windowsHostActuatorAdr = read(
      'docs/architecture/adr/ADR-0008-windows-host-primary-monitor-sendinput-actuator-with-safety-gates.md'
    );
    const windowsHostAttemptAdr = read(
      'docs/architecture/adr/ADR-0009-attempt-scoped-windows-host-replay-runner.md'
    );
    const fixtureProfileAdr = read(
      'docs/architecture/adr/ADR-0010-machine-readable-vi-history-suite-fixture-profile-binding.md'
    );
    const normalizedFixtureProfileAdr = normalizeWhitespace(fixtureProfileAdr);
    const fixtureProfile = read('fixtures/vi-history-suite.fixture-profile.json');
    const procedureProfileAdr = read(
      'docs/architecture/adr/ADR-0011-machine-readable-vi-history-suite-procedure-lane-profile.md'
    );
    const normalizedProcedureProfileAdr = normalizeWhitespace(procedureProfileAdr);
    const procedureProfile = read(
      'procedures/vi-history-suite/windows-host-primary-monitor-replay.procedure-profile.json'
    );
    const windowsHostCaptureProcedureAdr = read(
      'docs/architecture/adr/ADR-0012-machine-readable-vi-history-suite-windows-host-capture-procedure-lane.md'
    );
    const normalizedWindowsHostCaptureProcedureAdr = normalizeWhitespace(
      windowsHostCaptureProcedureAdr
    );
    const operatorEventRecorderAdr = read(
      'docs/architecture/adr/ADR-0013-windows-host-capture-operator-event-recorder-companion-and-transport-packaging.md'
    );
    const normalizedOperatorEventRecorderAdr = normalizeWhitespace(operatorEventRecorderAdr);
    const vmGuestCaptureAdr = read(
      'docs/architecture/adr/ADR-0014-virtualbox-vm-guest-capture-lane-boundary.md'
    );
    const normalizedVmGuestCaptureAdr = normalizeWhitespace(vmGuestCaptureAdr);
    const vmGuestReadyProbeAdr = read(
      'docs/architecture/adr/ADR-0015-virtualbox-vm-guest-ready-receipt-probe.md'
    );
    const normalizedVmGuestReadyProbeAdr = normalizeWhitespace(vmGuestReadyProbeAdr);
    const vmGuestKickoffAdr = read(
      'docs/architecture/adr/ADR-0016-virtualbox-vm-guest-zero-lineage-kickoff-and-grub-proof-boundary.md'
    );
    const normalizedVmGuestKickoffAdr = normalizeWhitespace(vmGuestKickoffAdr);
    const vmGuestPreparationAdr = read(
      'docs/architecture/adr/ADR-0017-virtualbox-vm-guest-preparation-lane-for-marketplace-install.md'
    );
    const normalizedVmGuestPreparationAdr = normalizeWhitespace(vmGuestPreparationAdr);
    const vmGuestReadyFromZeroAdr = read(
      'docs/architecture/adr/ADR-0018-zero-lineage-vm-guest-ready-control-plane.md'
    );
    const normalizedVmGuestReadyFromZeroAdr = normalizeWhitespace(vmGuestReadyFromZeroAdr);
    const vmLiveProgressAdr = read(
      'docs/architecture/adr/ADR-0019-zero-lineage-live-progress-surface-for-operator-visible-vm-runtime-state.md'
    );
    const normalizedVmLiveProgressAdr = normalizeWhitespace(vmLiveProgressAdr);
    const selfTestAdr = read(
      'docs/architecture/adr/ADR-0020-mprr-owned-self-test-fiducial-stopwatch-and-ground-truth-ledger.md'
    );
    const normalizedSelfTestAdr = normalizeWhitespace(selfTestAdr);
    const dualStreamAdr = read(
      'docs/architecture/adr/ADR-0021-dual-packet-stream-tdms-timing-trigger-and-post-seal-consolidation.md'
    );
    const normalizedDualStreamAdr = normalizeWhitespace(dualStreamAdr);
    const dualPacketStructureAdr = read(
      'docs/architecture/adr/ADR-0022-dual-packet-stream-v2-packet-header-footer-structure.md'
    );
    const normalizedDualPacketStructureAdr = normalizeWhitespace(dualPacketStructureAdr);
    const dualPacketArtifactAdr = read(
      'docs/architecture/adr/ADR-0023-dual-packet-stream-raw-artifact-manifest-and-correlation-contract.md'
    );
    const normalizedDualPacketArtifactAdr = normalizeWhitespace(dualPacketArtifactAdr);
    const dualPacketBufferingAdr = read(
      'docs/architecture/adr/ADR-0024-dual-packet-stream-buffering-policy-and-telemetry-contract.md'
    );
    const normalizedDualPacketBufferingAdr = normalizeWhitespace(dualPacketBufferingAdr);
    const dualPacketTimingAdr = read(
      'docs/architecture/adr/ADR-0025-dual-packet-stream-timing-authority-interface-and-heartbeat-contract.md'
    );
    const normalizedDualPacketTimingAdr = normalizeWhitespace(dualPacketTimingAdr);
    const dualPacketTriggerAdr = read(
      'docs/architecture/adr/ADR-0026-dual-packet-stream-trigger-coordinator-and-handshake-contract.md'
    );
    const normalizedDualPacketTriggerAdr = normalizeWhitespace(dualPacketTriggerAdr);
    const dualPacketOperatorControlAdr = read(
      'docs/architecture/adr/ADR-0027-dual-packet-operator-control-session-and-start-stop-contract.md'
    );
    const normalizedDualPacketOperatorControlAdr = normalizeWhitespace(dualPacketOperatorControlAdr);
    const dualPacketPostSealConsolidationAdr = read(
      'docs/architecture/adr/ADR-0029-dual-packet-post-seal-consolidation-artifact-and-verification-contract.md'
    );
    const normalizedDualPacketPostSealConsolidationAdr = normalizeWhitespace(
      dualPacketPostSealConsolidationAdr
    );
    const dualPacketFailClosedGateAdr = read(
      'docs/architecture/adr/ADR-0030-dual-packet-fail-closed-gate-and-fixture-enforcement.md'
    );
    const normalizedDualPacketFailClosedGateAdr = normalizeWhitespace(
      dualPacketFailClosedGateAdr
    );
    const windowsZeroCopyAdr = read(
      'docs/architecture/adr/ADR-0031-windows-first-zero-copy-rolling-block-substrate-beneath-dual-packet-path.md'
    );
    const normalizedWindowsZeroCopyAdr = normalizeWhitespace(windowsZeroCopyAdr);
    const windowsZeroCopyPacketHarnessAdr = read(
      'docs/architecture/adr/ADR-0032-windows-zero-copy-packet-harness-cli-boundary.md'
    );
    const normalizedWindowsZeroCopyPacketHarnessAdr = normalizeWhitespace(
      windowsZeroCopyPacketHarnessAdr
    );
    const realVmOperatorControlAdr = read(
      'docs/architecture/adr/ADR-0033-real-vm-operator-control-first-gate-before-zero-lineage-kickoff.md'
    );
    const normalizedRealVmOperatorControlAdr = normalizeWhitespace(
      realVmOperatorControlAdr
    );
    const realVmLiveSelfTestGateAdr = read(
      'docs/architecture/adr/ADR-0034-live-attempt-scoped-fiducial-stopwatch-gate-before-real-vm-kickoff.md'
    );
    const normalizedRealVmLiveSelfTestGateAdr = normalizeWhitespace(
      realVmLiveSelfTestGateAdr
    );
    const realVmOperatorControlReadyAdr = read(
      'docs/architecture/adr/ADR-0035-real-vm-operator-control-ready-heartbeat-and-crash-receipts.md'
    );
    const normalizedRealVmOperatorControlReadyAdr = normalizeWhitespace(
      realVmOperatorControlReadyAdr
    );
    const realVmStopwatchTimingSealVisibilityAdr = read(
      'docs/architecture/adr/ADR-0036-real-vm-stopwatch-timing-validation-and-post-stop-seal-visibility.md'
    );
    const normalizedRealVmStopwatchTimingSealVisibilityAdr = normalizeWhitespace(
      realVmStopwatchTimingSealVisibilityAdr
    );
    const realVmDualPacketExportAdr = read(
      'docs/architecture/adr/ADR-0037-real-attempt-raw-dual-packet-export-integration-for-replay-capable-capture-lanes.md'
    );
    const normalizedRealVmDualPacketExportAdr = normalizeWhitespace(
      realVmDualPacketExportAdr
    );
    const realAttemptStreamingConsolidationAdr = read(
      'docs/architecture/adr/ADR-0038-real-attempt-streaming-post-seal-consolidation-for-portable-replay.md'
    );
    const normalizedRealAttemptStreamingConsolidationAdr = normalizeWhitespace(
      realAttemptStreamingConsolidationAdr
    );
    const realVmLiveProgressHardGateAdr = read(
      'docs/architecture/adr/ADR-0039-real-vm-live-progress-surface-hard-gate-and-published-binary-boundary.md'
    );
    const normalizedRealVmLiveProgressHardGateAdr = normalizeWhitespace(
      realVmLiveProgressHardGateAdr
    );
    const realVmGuestPreparationAutomationAdr = read(
      'docs/architecture/adr/ADR-0040-real-vm-guest-preparation-automation-for-docker-repo-target-and-right-click-proof.md'
    );
    const normalizedRealVmGuestPreparationAutomationAdr = normalizeWhitespace(
      realVmGuestPreparationAutomationAdr
    );
    const successorSchemaFeedbackAdr = read(
      'docs/architecture/adr/ADR-0041-successor-schema-paired-sealed-segments-and-deterministic-agent-feedback.md'
    );
    const normalizedSuccessorSchemaFeedbackAdr = normalizeWhitespace(
      successorSchemaFeedbackAdr
    );
    const successorRuntimeImplementationAdr = read(
      'docs/architecture/adr/ADR-0042-successor-runtime-implementation-beneath-sealed-proof-substrate.md'
    );
    const normalizedSuccessorRuntimeImplementationAdr = normalizeWhitespace(
      successorRuntimeImplementationAdr
    );
    const successorRuntimeFixtureAdoptionAdr = read(
      'docs/architecture/adr/ADR-0043-successor-runtime-shadow-adoption-on-real-vm-fixture-lane.md'
    );
    const normalizedSuccessorRuntimeFixtureAdoptionAdr = normalizeWhitespace(
      successorRuntimeFixtureAdoptionAdr
    );
    const windowsHostCaptureProcedureProfile = read(
      'procedures/vi-history-suite/windows-host-review-capture.procedure-profile.json'
    );
    const vmGuestKickoffProcedureProfile = read(
      'procedures/vi-history-suite/virtualbox-vm-guest-kickoff.procedure-profile.json'
    );
    const vmGuestPreparationProcedureProfile = read(
      'procedures/vi-history-suite/virtualbox-vm-guest-preparation.procedure-profile.json'
    );
    const vmGuestReadyFromZeroProcedureProfile = read(
      'procedures/vi-history-suite/virtualbox-vm-guest-ready-from-zero.procedure-profile.json'
    );
    const vmGuestCaptureProcedureProfile = read(
      'procedures/vi-history-suite/virtualbox-vm-guest-review-capture.procedure-profile.json'
    );
    const mergeRequestTemplate = read('.gitlab/merge_request_templates/Default.md');
    const srs = read('docs/requirements/srs.md');
    const rtm = read('docs/requirements/rtm.csv');
    const testPlan = read('docs/testing/test-plan.md');
    const normalizedTestPlan = normalizeWhitespace(testPlan);
    const watchdogRoadmap = read(
      'docs/architecture/roadmaps/zero-lineage-watchdog-supervision-roadmap.md'
    );
    const normalizedWatchdogRoadmap = normalizeWhitespace(watchdogRoadmap);
    const selfTestRoadmap = read(
      'docs/architecture/roadmaps/mprr-self-test-surface-roadmap.md'
    );
    const normalizedSelfTestRoadmap = normalizeWhitespace(selfTestRoadmap);
    const dualStreamRoadmap = read(
      'docs/architecture/roadmaps/mprr-dual-packet-stream-self-test-roadmap.md'
    );
    const normalizedDualStreamRoadmap = normalizeWhitespace(dualStreamRoadmap);
    const windowsZeroCopyRoadmap = read(
      'docs/architecture/roadmaps/mprr-windows-zero-copy-ring-buffer-roadmap.md'
    );
    const normalizedWindowsZeroCopyRoadmap = normalizeWhitespace(windowsZeroCopyRoadmap);
    const realVmLiveSelfTestGateRoadmap = read(
      'docs/architecture/roadmaps/real-vm-live-self-test-gate-roadmap.md'
    );
    const normalizedRealVmLiveSelfTestGateRoadmap = normalizeWhitespace(
      realVmLiveSelfTestGateRoadmap
    );
    const realVmStopwatchTimingSealVisibilityRoadmap = read(
      'docs/architecture/roadmaps/real-vm-stopwatch-timing-and-seal-visibility-roadmap.md'
    );
    const normalizedRealVmStopwatchTimingSealVisibilityRoadmap = normalizeWhitespace(
      realVmStopwatchTimingSealVisibilityRoadmap
    );
    const realVmDualPacketExportRoadmap = read(
      'docs/architecture/roadmaps/real-vm-dual-packet-export-integration-roadmap.md'
    );
    const normalizedRealVmDualPacketExportRoadmap = normalizeWhitespace(
      realVmDualPacketExportRoadmap
    );
    const realAttemptStreamingConsolidationRoadmap = read(
      'docs/architecture/roadmaps/real-attempt-streaming-consolidation-roadmap.md'
    );
    const normalizedRealAttemptStreamingConsolidationRoadmap = normalizeWhitespace(
      realAttemptStreamingConsolidationRoadmap
    );
    const realVmLiveProgressHardGateRoadmap = read(
      'docs/architecture/roadmaps/real-vm-live-progress-surface-hard-gate-roadmap.md'
    );
    const normalizedRealVmLiveProgressHardGateRoadmap = normalizeWhitespace(
      realVmLiveProgressHardGateRoadmap
    );
    const realVmGuestPreparationAutomationRoadmap = read(
      'docs/architecture/roadmaps/real-vm-guest-preparation-automation-roadmap.md'
    );
    const normalizedRealVmGuestPreparationAutomationRoadmap = normalizeWhitespace(
      realVmGuestPreparationAutomationRoadmap
    );
    const successorSchemaFeedbackRoadmap = read(
      'docs/architecture/roadmaps/successor-schema-feedback-roadmap.md'
    );
    const normalizedSuccessorSchemaFeedbackRoadmap = normalizeWhitespace(
      successorSchemaFeedbackRoadmap
    );
    const successorRuntimeImplementationRoadmap = read(
      'docs/architecture/roadmaps/successor-runtime-implementation-roadmap.md'
    );
    const normalizedSuccessorRuntimeImplementationRoadmap = normalizeWhitespace(
      successorRuntimeImplementationRoadmap
    );
    const successorRuntimeFixtureAdoptionRoadmap = read(
      'docs/architecture/roadmaps/successor-runtime-fixture-adoption-roadmap.md'
    );
    const normalizedSuccessorRuntimeFixtureAdoptionRoadmap = normalizeWhitespace(
      successorRuntimeFixtureAdoptionRoadmap
    );
    const windowsZeroCopyResearchIndex = read(
      'docs/research/windows/zero-copy-ring-buffer/README.md'
    );
    const normalizedWindowsZeroCopyResearchIndex = normalizeWhitespace(
      windowsZeroCopyResearchIndex
    );
    const windowsZeroCopyResearchManifest = read(
      'docs/research/windows/zero-copy-ring-buffer/research-manifest.json'
    );
    const normalizedWindowsZeroCopyResearchManifest = normalizeWhitespace(
      windowsZeroCopyResearchManifest
    );
    const windowsZeroCopyPageTopicIndex = read(
      'docs/research/windows/zero-copy-ring-buffer/page-topic-index.md'
    );
    const normalizedWindowsZeroCopyPageTopicIndex = normalizeWhitespace(
      windowsZeroCopyPageTopicIndex
    );
    const windowsZeroCopyConceptCrosswalk = read(
      'docs/research/windows/zero-copy-ring-buffer/mprr-concept-crosswalk.md'
    );
    const normalizedWindowsZeroCopyConceptCrosswalk = normalizeWhitespace(
      windowsZeroCopyConceptCrosswalk
    );
    const windowsZeroCopyDesignRiskMatrix = read(
      'docs/research/windows/zero-copy-ring-buffer/design-risk-and-migration-matrix.md'
    );
    const normalizedWindowsZeroCopyDesignRiskMatrix = normalizeWhitespace(
      windowsZeroCopyDesignRiskMatrix
    );
    const windowsZeroCopyFutureSessionWorkflow = read(
      'docs/research/windows/zero-copy-ring-buffer/future-session-research-workflow.md'
    );
    const normalizedWindowsZeroCopyFutureSessionWorkflow = normalizeWhitespace(
      windowsZeroCopyFutureSessionWorkflow
    );

    expect(readme).toContain('Manual Procedure Record and Replay');
    expect(readme).toContain('vi-history-suite');
    expect(readme).toContain('E:\\VI History Suite');
    expect(readme).toContain('E:\\VI History Suite\\vm-review-capture');
    expect(readme).toContain('E:\\VI History Suite\\vm-review-capture\\guest-kickoff-attempts');
    expect(readme).toContain('E:\\VI History Suite\\vm-review-capture\\guest-preparation-attempts');
    expect(readme).toContain('vm-live-progress-state.json');
    expect(readme).toContain('watchdog supervision');
    expect(readme).toContain('zero-lineage-watchdog-supervision-roadmap.md');
    expect(readme).toContain('mprr-self-test-surface-roadmap.md');
    expect(readme).toContain('mprr-dual-packet-stream-self-test-roadmap.md');
    expect(readme).toContain('ADR-0023-dual-packet-stream-raw-artifact-manifest-and-correlation-contract.md');
    expect(readme).toContain('ADR-0024-dual-packet-stream-buffering-policy-and-telemetry-contract.md');
    expect(readme).toContain(
      'ADR-0025-dual-packet-stream-timing-authority-interface-and-heartbeat-contract.md'
    );
    expect(readme).toContain(
      'ADR-0026-dual-packet-stream-trigger-coordinator-and-handshake-contract.md'
    );
    expect(readme).toContain(
      'ADR-0027-dual-packet-operator-control-session-and-start-stop-contract.md'
    );
    expect(readme).toContain(
      'ADR-0029-dual-packet-post-seal-consolidation-artifact-and-verification-contract.md'
    );
    expect(readme).toContain(
      'ADR-0030-dual-packet-fail-closed-gate-and-fixture-enforcement.md'
    );
    expect(readme).toContain(
      'ADR-0031-windows-first-zero-copy-rolling-block-substrate-beneath-dual-packet-path.md'
    );
    expect(readme).toContain(
      'ADR-0032-windows-zero-copy-packet-harness-cli-boundary.md'
    );
    expect(readme).toContain(
      'ADR-0033-real-vm-operator-control-first-gate-before-zero-lineage-kickoff.md'
    );
    expect(readme).toContain(
      'ADR-0034-live-attempt-scoped-fiducial-stopwatch-gate-before-real-vm-kickoff.md'
    );
    expect(readme).toContain(
      'ADR-0035-real-vm-operator-control-ready-heartbeat-and-crash-receipts.md'
    );
    expect(readme).toContain(
      'ADR-0036-real-vm-stopwatch-timing-validation-and-post-stop-seal-visibility.md'
    );
    expect(readme).toContain(
      'ADR-0037-real-attempt-raw-dual-packet-export-integration-for-replay-capable-capture-lanes.md'
    );
    expect(readme).toContain(
      'ADR-0038-real-attempt-streaming-post-seal-consolidation-for-portable-replay.md'
    );
    expect(readme).toContain(
      'ADR-0039-real-vm-live-progress-surface-hard-gate-and-published-binary-boundary.md'
    );
    expect(readme).toContain(
      'ADR-0040-real-vm-guest-preparation-automation-for-docker-repo-target-and-right-click-proof.md'
    );
    expect(readme).toContain(
      'ADR-0043-successor-runtime-shadow-adoption-on-real-vm-fixture-lane.md'
    );
    expect(readme).toContain('mprr-windows-zero-copy-ring-buffer-roadmap.md');
    expect(readme).toContain('real-vm-live-self-test-gate-roadmap.md');
    expect(readme).toContain('real-vm-stopwatch-timing-and-seal-visibility-roadmap.md');
    expect(readme).toContain('real-vm-dual-packet-export-integration-roadmap.md');
    expect(readme).toContain('real-attempt-streaming-consolidation-roadmap.md');
    expect(readme).toContain('real-vm-live-progress-surface-hard-gate-roadmap.md');
    expect(readme).toContain('real-vm-guest-preparation-automation-roadmap.md');
    expect(readme).toContain('successor-runtime-fixture-adoption-roadmap.md');
    expect(readme).toContain('docs/research/windows/zero-copy-ring-buffer/');
    expect(normalizedReadme).toContain('machine-readable provenance manifest');
    expect(normalizedReadme).toContain('page-topic and diagram index');
    expect(normalizedReadme).toContain('concept crosswalk');
    expect(normalizedReadme).toContain('design-risk and migration matrix');
    expect(normalizedReadme).toContain('future-session workflow note');
    expect(normalizedReadme).toContain('repo-owned self-test surface');
    expect(normalizedReadme).toContain('dual-packet-stream TDMS architecture');
    expect(normalizedReadme).toContain('Windows-first zero-copy ring-buffer phase');
    expect(normalizedReadme).toContain('operator-control surface before kickoff begins');
    expect(normalizedReadme).toContain('published Windows binary launch boundary');
    expect(normalizedRealVmLiveProgressHardGateAdr).toContain('hard gate with one governed published Windows binary launch boundary');
    expect(normalizedRealVmLiveProgressHardGateRoadmap).toContain('blocked-launch classification and the healthy published-binary launch path');
    expect(normalizedReadme).toContain(
      'live attempt-scoped fiducial immediately followed by the `mprr` stopwatch surface'
    );
    expect(normalizedReadme).toContain('bounded-memory rolling-block substrate');
    expect(normalizedReadme).toContain('dual-packet-correlation-receipt.json');
    expect(normalizedReadme).toContain('short-packet-analysis-summary.json');
    expect(normalizedReadme).toContain('transport schema `1.0`');
    expect(normalizedReadme).toContain('promotes `MPRR-REQ-113`');
    expect(readme).toContain('short-packet TDMS stream');
    expect(readme).toContain('long-packet TDMS stream');
    expect(readme).toContain('timing authority');
    expect(readme).toContain('ready-for-trigger');
    expect(readme).toContain('five-second');
    expect(readme).toContain('consolidation phase');
    expect(readme).toContain('emergency abort');
    expect(readme).toContain('review:capture:self-test:dual-packet-contract');
    expect(readme).toContain('review:capture:self-test:dual-packet-buffering-policy');
    expect(readme).toContain('review:capture:self-test:dual-packet-timing-authority');
    expect(readme).toContain('review:capture:self-test:dual-packet-trigger-handshake');
    expect(readme).toContain('review:capture:self-test:dual-packet-operator-control');
    expect(readme).toContain('review:capture:self-test:dual-packet-live');
    expect(readme).toContain('review:capture:self-test:dual-packet-optimization');
    expect(readme).toContain('review:capture:self-test:dual-packet-consolidate');
    expect(readme).toContain('review:capture:self-test:dual-packet-gate');
    expect(readme).toContain('review:capture:vm-operator-control:host');
    expect(readme).toContain('post-seal-consolidation');
    expect(readme).toContain('dual-packet-fail-closed-gate');
    expect(readme).toContain('dual-packet-consolidation-receipt.json');
    expect(readme).toContain('dual-packet-verification-receipt.json');
    expect(readme).toContain('consolidated.tdms');
    expect(normalizedReadme).toContain('separate packet-structure ADR');
    expect(readme).toContain('fiducial');
    expect(readme).toContain('ground-truth ledger');
    expect(readme).toContain('TDMS short-packet timing slots');
    expect(readme).toContain('jitter');
    expect(readme).toContain('poisonedAttemptClassification');
    expect(readme).toContain('startedAt');
    expect(readme).toContain('lastAdvancedAt');
    expect(readme).toContain('deadlineAt');
    expect(readme).toContain('stalledAfterMilliseconds');
    expect(readme).toContain('failureClass');
    expect(normalizedReadme).toContain('explicit `restart` or `blocked` recovery instruction');
    expect(readme).toContain('review-capture-stopwatch-surface');
    expect(readme).toContain('review-capture-calibration-surface');
    expect(readme).toContain('review-capture-benchmark');
    expect(readme).toContain('docker-diagnostics');
    expect(readme).toContain('frozen governed `1.0`');
    expect(readme).toContain('CreateFileMapping(INVALID_HANDLE_VALUE, ...)');
    expect(readme).toContain('VirtualAlloc2');
    expect(readme).toContain('MapViewOfFile3');
    expect(readme).toContain('CRC32C');
    expect(readme).toContain('45-second');
    expect(readme).toContain('TDMS-compatible');
    expect(readme).toContain('C# writer');
    expect(readme).toContain('C# reader');
    expect(readme).toContain('VirtualBox');
    expect(readme).toContain('review-capture start/stop');
    expect(readme).toContain('stopwatch');
    expect(readme).toContain('autoinstall');
    expect(readme).toContain('normalized replay timeline');
    expect(readme).toContain('cursor-path');
    expect(readme).toContain('frame-reference');
    expect(readme).toContain('synthetic VirtualBox-target replay proof');
    expect(readme).toContain('VirtualBox shared-folder replay bridge');
    expect(readme).toContain('VirtualBox guest replay adapter');
    expect(readme).toContain('guest-side command dispatch');
    expect(readme).toContain('shared-folder boundary');
    expect(readme).toContain('host-governed replay controller');
    expect(readme).toContain('Windows-host');
    expect(readme).toContain('Windows host primary-monitor actuator');
    expect(readme).toContain('Windows host primary-monitor replay attempt runner');
    expect(readme).toContain('explicit target monitor');
    expect(readme).toContain('target-monitor');
    expect(readme).toContain('session display');
    expect(readme).toContain('selected target monitor');
    expect(readme).toContain('wording for continuity');
    expect(readme).toContain('canonical target monitor');
    expect(readme).toContain('laptop');
    expect(readme).toContain('secondary monitor');
    expect(readme).toContain('Task Manager');
    expect(readme).toContain('agent instructions');
    expect(readme).toContain('machine-readable fixture profile');
    expect(readme).toContain('fixtures/vi-history-suite.fixture-profile.json');
    expect(readme).toContain('procedures/vi-history-suite/windows-host-primary-monitor-replay.procedure-profile.json');
    expect(readme).toContain('procedures/vi-history-suite/windows-host-review-capture.procedure-profile.json');
    expect(readme).toContain('procedures/vi-history-suite/virtualbox-vm-guest-kickoff.procedure-profile.json');
    expect(readme).toContain('procedures/vi-history-suite/virtualbox-vm-guest-preparation.procedure-profile.json');
    expect(readme).toContain('procedures/vi-history-suite/virtualbox-vm-guest-ready-from-zero.procedure-profile.json');
    expect(readme).toContain('procedures/vi-history-suite/virtualbox-vm-guest-review-capture.procedure-profile.json');
    expect(readme).toContain('scripts/loadFixtureProfile.js');
    expect(readme).toContain('scripts/loadProcedureProfile.js');
    expect(readme).toContain('scripts/runProcedureLane.js');
    expect(readme).toContain('scripts/runWindowsHostCaptureProcedureLane.js');
    expect(readme).toContain('scripts/runVirtualBoxVmGuestKickoffProcedureLane.js');
    expect(readme).toContain('scripts/runVirtualBoxVmGuestPreparationProcedureLane.js');
    expect(readme).toContain('scripts/runVirtualBoxVmGuestReadyFromZeroProcedureLane.js');
    expect(readme).toContain('scripts/runVirtualBoxVmGuestReadyProbe.js');
    expect(readme).toContain('scripts/runVirtualBoxVmGuestCaptureProcedureLane.js');
    expect(readme).toContain('operator-event recorder');
    expect(readme).toContain('recordWindowsHostOperatorEvents.ps1');
    expect(readme).toContain('operator-event-transport');
    expect(readme).toContain('replay-compatible keyboard');
    expect(readme).toContain('capture-start');
    expect(readme).toContain('capture-stop');
    expect(normalizedReadme).toContain('fixture lineage');
    expect(readme).toContain('procedure-lane runner');
    expect(readme).toContain('Windows-host capture procedure runner');
    expect(readme).toContain('VM guest procedure runner');
    expect(readme).toContain('calibration-oracle');
    expect(readme).toContain('independent-witness');
    expect(readme).toContain('guest-ready receipt');
    expect(readme).toContain('guest-ready-receipts');
    expect(readme).toContain('guest-kickoff-attempts');
    expect(readme).toContain('guest-preparation-attempts');
    expect(readme).toContain('zero-lineage');
    expect(readme).toContain('GRUB');
    expect(readme).toContain('Marketplace');
    expect(readme).toContain('svelderrainruiz.vi-history-suite');
    expect(readme).toContain('fixture:vihs:procedure:vm-guest-kickoff');
    expect(readme).toContain('fixture:vihs:procedure:vm-guest-ready');
    expect(readme).toContain('fixture:vihs:proof:real-vm-stopwatch-seal');
    expect(readme).toContain('fixture:vihs:proof:real-attempt-streaming-consolidation');
    expect(readme).toContain('fixture:vihs:procedure:vm-guest-ready-probe');
    expect(readme).toContain('review:capture:live-progress:host');
    expect(readme).toContain('destroy-on-non-authoritative');
    expect(readme).toContain('vihs-linux-vm-rebuild-password.txt');
    expect(normalizedReadme).toContain('diagnostic proof surface');
    expect(normalizedReadme).toContain('foreground window remains on that canonical monitor');
    expect(readme).toContain('countdown');
    expect(readme).toContain('stop-file');
    expect(readme).toContain('pre/post safety-screenshot');
    expect(readme).toContain('develop');
    expect(readme).toContain('Successful local validation is the authoritative gate');
    expect(readme).toContain('Merge requests are retained evidence packets');
    expect(readme).toContain('default merge request template');
    expect(readme).toContain('Merged feature branches are deleted by default');
    expect(readme).toContain('remote pipeline-success gate');

    expect(adr).toContain('`mprr` is the authority repo');
    expect(adr).toContain('fixture repos');
    expect(adr).toContain('`vi-history-suite` is the first governed fixture repo');
    expect(adr).toContain('E:\\VI History Suite');
    expect(adr).toContain('E:\\VI History Suite\\vm-review-capture');
    expect(adr).toContain('E:\\VI History Suite\\review-capture-stopwatch-surface');
    expect(adr).toContain('E:\\VI History Suite\\review-capture-calibration-surface');
    expect(adr).toContain('E:\\VI History Suite\\review-capture-benchmark');
    expect(adr).toContain('E:\\VI History Suite\\docker-diagnostics');
    expect(adr).toContain('transport schema `1.0` is the frozen governed replay contract');
    expect(adr).toContain('24-byte');
    expect(adr).toContain('72-byte');
    expect(adr).toContain('48-byte');
    expect(adr).toContain('capture-bus.jsonl');
    expect(adr).toContain('transport-writer-reliability-receipt.json');
    expect(adr).toContain('setup-profile.json');
    expect(adr).toContain('4 GiB');
    expect(adr).toContain('VirtualBox');

    expect(workflowAdr).toContain('Agent-Operated Local Validation And Evidence Workflow');
    expect(workflowAdr).toContain('`develop` is the forward-progress integration trunk');
    expect(workflowAdr).toContain('Successful governed local validation is the authoritative gate');
    expect(workflowAdr).toContain('Merge requests are retained evidence packets');
    expect(workflowAdr).toContain('default project template');
    expect(workflowAdr).toContain('Merged feature branches are deleted by default');
    expect(workflowAdr).toContain('GitLab CI remains non-blocking');

    expect(mergeRequestTemplate).toContain('# Merge Request Evidence Packet');
    expect(mergeRequestTemplate).toContain('## Objective');
    expect(mergeRequestTemplate).toContain('## Local Validation');
    expect(mergeRequestTemplate).toContain('## Requirements And Docs');
    expect(mergeRequestTemplate).toContain('## Residual Risk');
    expect(mergeRequestTemplate).toContain('## Next Gate');
    expect(mergeRequestTemplate).toContain('Delete the source branch after merge');

    expect(replayAdr).toContain('Reader-Driven Normalized Replay Timeline Surface');
    expect(replayAdr).toContain('reader owns the replay-time projection boundary');
    expect(replayAdr).toContain('stitched logical replay timeline');
    expect(replayAdr).toContain('cursor-path, click, keyboard-path');
    expect(replayAdr).toContain('fails closed');

    expect(syntheticReplayAdr).toContain('Synthetic VM Replay Proof Before Real VM Injection');
    expect(syntheticReplayAdr).toContain('synthetic VM replay proof lane');
    expect(syntheticReplayAdr).toContain('VirtualBox VM profile');
    expect(syntheticReplayAdr).toContain('ordered replay action ledger');
    expect(syntheticReplayAdr).toContain('mapped VM-client coordinates');

    expect(virtualBoxReplayBridgeAdr).toContain('VirtualBox Shared-Folder Replay Bridge');
    expect(virtualBoxReplayBridgeAdr).toContain('synthetic VM replay proof receipt');
    expect(virtualBoxReplayBridgeAdr).toContain('shared-folder boundary');
    expect(virtualBoxReplayBridgeAdr).toContain('guest-side input adapter');
    expect(virtualBoxReplayBridgeAdr).toContain('fails closed');

    expect(hostGovernedReplayAdr).toContain('Host-Governed Replay Controller And Target Sinks');
    expect(hostGovernedReplayAdr).toContain('replay governance should live on the host');
    expect(hostGovernedReplayAdr).toContain('VirtualBox shared-folder bridge');
    expect(hostGovernedReplayAdr).toContain('Windows host primary-monitor planning sink');
    expect(hostGovernedReplayAdr).toContain('Windows host primary-monitor actuator sink');
    expect(hostGovernedReplayAdr).toContain('explicit target monitor');
    expect(hostGovernedReplayAdr).toContain('non-session monitor');
    expect(hostGovernedReplayAdr).toContain('laptop');
    expect(hostGovernedReplayAdr).toContain('secondary monitor');
    expect(hostGovernedReplayAdr).toContain('Task Manager');
    expect(hostGovernedReplayAdr).toContain('agent instructions');
    expect(hostGovernedReplayAdr).toContain('dry-run plan');

    expect(guestReplayAdapterAdr).toContain('VirtualBox Guest Replay Adapter From Staged Bridge Artifacts');
    expect(guestReplayAdapterAdr).toContain('staged replay bridge envelope');
    expect(guestReplayAdapterAdr).toContain('guest-side commands');
    expect(guestReplayAdapterAdr).toContain('dry-run proof as the');
    expect(guestReplayAdapterAdr).toContain('marker-only dispatch entries');

    expect(windowsHostActuatorAdr).toContain('Windows Host Primary-Monitor SendInput Actuator With Safety Gates');
    expect(windowsHostActuatorAdr).toContain('retained dry-run plan receipt');
    expect(windowsHostActuatorAdr).toContain('countdown gate');
    expect(windowsHostActuatorAdr).toContain('stop-file gate');
    expect(windowsHostActuatorAdr).toContain('independent pre/post target-monitor safety screenshots');
    expect(windowsHostActuatorAdr).toContain('SendInput-based');
    expect(windowsHostActuatorAdr).toContain('primary-monitor` wording for continuity');
    expect(windowsHostActuatorAdr).toContain('laptop');
    expect(windowsHostActuatorAdr).toContain('secondary monitor');
    expect(windowsHostActuatorAdr).toContain('Task Manager');
    expect(windowsHostActuatorAdr).toContain('agent instructions');

    expect(windowsHostAttemptAdr).toContain('Attempt-Scoped Windows Host Replay Runner');
    expect(windowsHostAttemptAdr).toContain('retained synthetic proof receipt');
    expect(windowsHostAttemptAdr).toContain('setup profile');
    expect(windowsHostAttemptAdr).toContain('stop-file path');
    expect(windowsHostAttemptAdr).toContain('controller receipt');
    expect(windowsHostAttemptAdr).toContain('actuator receipt');
    expect(windowsHostAttemptAdr).toContain('target-monitor facts');
    expect(windowsHostAttemptAdr).toContain('secondary monitor');
    expect(windowsHostAttemptAdr).toContain('Task Manager');
    expect(windowsHostAttemptAdr).toContain('agent instructions');

    expect(fixtureProfileAdr).toContain('Machine-Readable `vi-history-suite` Fixture Profile Binding');
    expect(fixtureProfileAdr).toContain('fixtures/vi-history-suite.fixture-profile.json');
    expect(fixtureProfileAdr).toContain('replay stack shall resolve its default output roots');
    expect(normalizedFixtureProfileAdr).toContain('retain fixture-profile lineage');
    expect(fixtureProfileAdr).toContain('guest preparation attempt root');
    expect(fixtureProfileAdr).toContain('Marketplace');
    expect(fixtureProfileAdr).toContain('fail closed');

    expect(procedureProfileAdr).toContain('Machine-Readable `vi-history-suite` Procedure-Lane Profile');
    expect(procedureProfileAdr).toContain('windows-host-primary-monitor-replay.procedure-profile.json');
    expect(normalizedProcedureProfileAdr).toContain('derives one attempt id when the operator does not provide one');
    expect(normalizedProcedureProfileAdr).toContain('retains one procedure-lane receipt');
    expect(procedureProfileAdr).toContain('fail closed');

    expect(windowsHostCaptureProcedureAdr).toContain(
      'Machine-Readable `vi-history-suite` Windows-Host Capture Procedure Lane'
    );
    expect(windowsHostCaptureProcedureAdr).toContain(
      'windows-host-review-capture.procedure-profile.json'
    );
    expect(normalizedWindowsHostCaptureProcedureAdr).toContain('supported `start` and `stop` phases');
    expect(normalizedWindowsHostCaptureProcedureAdr).toContain('phase-specific procedure-lane receipts');
    expect(windowsHostCaptureProcedureAdr).toContain('calibration-oracle');
    expect(windowsHostCaptureProcedureAdr).toContain('independent-witness');
    expect(windowsHostCaptureProcedureAdr).toContain('fail closed');
    expect(operatorEventRecorderAdr).toContain(
      'Windows-Host Capture Operator-Event Recorder Companion And Transport Packaging'
    );
    expect(operatorEventRecorderAdr).toContain('detached host operator-event recorder');
    expect(operatorEventRecorderAdr).toContain('foreground window remains on that canonical monitor');
    expect(operatorEventRecorderAdr).toContain('replay-compatible keyboard');
    expect(operatorEventRecorderAdr).toContain('capture-start');
    expect(operatorEventRecorderAdr).toContain('capture-stop');
    expect(normalizedOperatorEventRecorderAdr).toContain('one composite procedure-lane receipt');
    expect(operatorEventRecorderAdr).toContain('secondary monitor');
    expect(vmGuestCaptureAdr).toContain('Explicit VirtualBox VM Guest Capture Lane Boundary');
    expect(vmGuestCaptureAdr).toContain('guest-ready receipt');
    expect(vmGuestCaptureAdr).toContain('installed extension');
    expect(vmGuestCaptureAdr).toContain('scripts/runVirtualBoxVmGuestKickoffProcedureLane.js');
    expect(normalizedVmGuestCaptureAdr).toContain('fail closed until explicit guest-readiness evidence exists');
    expect(vmGuestReadyProbeAdr).toContain('VirtualBox VM Guest-Ready Receipt Probe');
    expect(vmGuestReadyProbeAdr).toContain('guest-ready-receipts');
    expect(vmGuestReadyProbeAdr).toContain('scripts/runVirtualBoxVmGuestReadyProbe.js');
    expect(vmGuestReadyProbeAdr).toContain('base-ready');
    expect(vmGuestReadyProbeAdr).toContain('vboxadd-installed');
    expect(vmGuestReadyProbeAdr).toContain('vihs-linux-vm-rebuild-password.txt');
    expect(vmGuestReadyProbeAdr).toContain('destroy-on-non-authoritative');
    expect(normalizedVmGuestReadyProbeAdr).toContain(
      'readiness remains authoritative only when the governed VM name'
    );
    expect(normalizedVmGuestReadyProbeAdr).toContain('diagnostic proof surface');
    expect(vmGuestKickoffAdr).toContain('VirtualBox VM Guest Zero-Lineage Kickoff And GRUB Proof Boundary');
    expect(vmGuestKickoffAdr).toContain('guest-kickoff-attempts');
    expect(vmGuestKickoffAdr).toContain('virtualbox-vm-guest-kickoff.procedure-profile.json');
    expect(vmGuestKickoffAdr).toContain('scripts/runVirtualBoxVmGuestKickoffProcedureLane.js');
    expect(vmGuestKickoffAdr).toContain(
      'review capture plus one companion operator-event recorder before the'
    );
    expect(vmGuestKickoffAdr).toContain('companion operator-event recorder');
    expect(vmGuestKickoffAdr).toContain('operator-event-recorder start');
    expect(vmGuestKickoffAdr).toContain('GRUB');
    expect(normalizedVmGuestKickoffAdr).toContain('destroy the VM lineage');
    expect(vmGuestPreparationAdr).toContain('VirtualBox VM Guest Preparation Lane For Marketplace Install');
    expect(vmGuestPreparationAdr).toContain('guest-preparation-attempts');
    expect(vmGuestPreparationAdr).toContain('virtualbox-vm-guest-preparation.procedure-profile.json');
    expect(vmGuestPreparationAdr).toContain('scripts/runVirtualBoxVmGuestPreparationProcedureLane.js');
    expect(vmGuestPreparationAdr).toContain('snap-classic');
    expect(vmGuestPreparationAdr).toContain('Marketplace item');
    expect(normalizedVmGuestPreparationAdr).toContain('operator-install wait window');
    expect(normalizedVmGuestPreparationAdr).toContain('detach the governed ISO');
    expect(normalizedVmGuestPreparationAdr).toContain('destroy that VM lineage');
    expect(normalizedVmGuestPreparationAdr).toContain('authoritative kickoff receipt');
    expect(vmGuestReadyFromZeroAdr).toContain('Zero-Lineage VM Guest-Ready Control Plane');
    expect(vmGuestReadyFromZeroAdr).toContain('scripts/runVirtualBoxVmGuestReadyFromZeroProcedureLane.js');
    expect(vmGuestReadyFromZeroAdr).toContain('virtualbox-vm-guest-ready-from-zero.procedure-profile.json');
    expect(normalizedVmGuestReadyFromZeroAdr).toContain('diagnostic proof surface');
    expect(normalizedVmGuestReadyFromZeroAdr).toContain('public `vm-guest-ready` control-plane command');
    expect(normalizedVmGuestReadyFromZeroAdr).toContain('authoritative kickoff receipt');
    expect(normalizedVmGuestReadyFromZeroAdr).toContain('supporting runtime surfaces');
    expect(normalizedVmGuestReadyFromZeroAdr).toContain('operator-event-recorder support surfaces');
    expect(vmLiveProgressAdr).toContain('Zero-Lineage Live Progress Surface');
    expect(normalizedVmLiveProgressAdr).toContain('secondary monitor');
    expect(normalizedVmLiveProgressAdr).toContain('vm-live-progress-state.json');
    expect(normalizedVmLiveProgressAdr).toContain('watchdog');
    expect(normalizedVmLiveProgressAdr).toContain('recovery instruction');
    expect(normalizedVmLiveProgressAdr).toContain('review-capture stop path');
    expect(normalizedVmLiveProgressAdr).toContain('operator-event recorder stop path');
    expect(normalizedVmLiveProgressAdr).toContain('runZeroLineageStartupWatchdog.js');
    expect(normalizedVmLiveProgressAdr).toContain('bootstrap-shell-succeeded');
    expect(normalizedVmLiveProgressAdr).toContain('startedAt');
    expect(normalizedVmLiveProgressAdr).toContain('lastAdvancedAt');
    expect(normalizedVmLiveProgressAdr).toContain('deadlineAt');
    expect(normalizedVmLiveProgressAdr).toContain('stalledAfterMilliseconds');
    expect(normalizedVmLiveProgressAdr).toContain('failureClass');
    expect(normalizedVmLiveProgressAdr).toContain('restart');
    expect(normalizedVmLiveProgressAdr).toContain('blocked');
    expect(normalizedVmLiveProgressAdr).toContain('poisonedAttemptClassification');
    expect(selfTestAdr).toContain('MPRR-Owned Self-Test Fiducial, Stopwatch, And Ground-Truth Ledger');
    expect(normalizedSelfTestAdr).toContain('repo-owned self-test capability');
    expect(normalizedSelfTestAdr).toContain('fiducial and stopwatch screen');
    expect(normalizedSelfTestAdr).toContain('ground-truth ledger');
    expect(normalizedSelfTestAdr).toContain('TDMS short-packet timing slots');
    expect(normalizedSelfTestAdr).toContain('jitter and skew');
    expect(normalizedSelfTestAdr).toContain('fail closed');
    expect(normalizedSelfTestAdr).toContain('vi-history-suite fixture lane');
    expect(dualStreamAdr).toContain('Dual-Packet-Stream TDMS');
    expect(normalizedDualStreamAdr).toContain('independent timing-authority process');
    expect(normalizedDualStreamAdr).toContain('independent trigger coordinator');
    expect(normalizedDualStreamAdr).toContain('ready-for-trigger');
    expect(normalizedDualStreamAdr).toContain('five-second countdown');
    expect(normalizedDualStreamAdr).toContain('consolidated TDMS artifact');
    expect(normalizedDualStreamAdr).toContain('frozen transport schema `1.0`');
    expect(normalizedDualStreamAdr).toContain('separate packet-structure ADR');
    expect(normalizedDualStreamAdr).toContain('shared memory');
    expect(normalizedDualStreamAdr).toContain('start skew');
    expect(normalizedDualStreamAdr).toContain('stop skew');
    expect(normalizedDualPacketPostSealConsolidationAdr).toContain('consolidated.tdms');
    expect(normalizedDualPacketPostSealConsolidationAdr).toContain('authoritative-merge');
    expect(normalizedDualPacketPostSealConsolidationAdr).toContain('non-authoritative-merge');
    expect(normalizedDualPacketPostSealConsolidationAdr).toContain('failed-merge');
    expect(normalizedDualPacketPostSealConsolidationAdr).toContain('vm-live-progress-state.json');
    expect(dualPacketFailClosedGateAdr).toContain(
      'Dual-Packet Fail-Closed Gate And Fixture Enforcement'
    );
    expect(normalizedDualPacketFailClosedGateAdr).toContain(
      'mprr-dual-packet-fail-closed-gate-receipt-v1'
    );
    expect(normalizedDualPacketFailClosedGateAdr).toContain('short.tdms');
    expect(normalizedDualPacketFailClosedGateAdr).toContain('long.tdms');
    expect(normalizedDualPacketFailClosedGateAdr).toContain('control-session receipt');
    expect(normalizedDualPacketFailClosedGateAdr).toContain('timing-authority receipt');
    expect(normalizedDualPacketFailClosedGateAdr).toContain('trigger-handshake receipt');
    expect(normalizedDualPacketFailClosedGateAdr).toContain('blockingReasons');
    expect(normalizedDualPacketFailClosedGateAdr).toContain('allow-downstream-promotion');
    expect(normalizedDualPacketFailClosedGateAdr).toContain('refresh-dual-packet-proof-set');
    expect(normalizedDualPacketFailClosedGateAdr).toContain('gateType = "dual-packet-proof-set"');
    expect(normalizedDualPacketFailClosedGateAdr).toContain('scripts/enforceFixtureSelfTestGate.js');
    expect(normalizedDualStreamAdr).toContain('merge policy');
    expect(normalizedDualStreamAdr).toContain('operator-control surface');
    expect(normalizedDualStreamAdr).toContain('control-session receipt');
    expect(normalizedDualStreamAdr).toContain('heartbeat or supervisory receipt');
    expect(normalizedDualStreamAdr).toContain('authoritative merge');
    expect(normalizedDualStreamAdr).toContain('non-authoritative merge');
    expect(normalizedDualStreamAdr).toContain('frame-start -> long payload -> frame-end');
    expect(normalizedDualStreamAdr).toContain('emergency abort hotkey');
    expect(dualPacketStructureAdr).toContain('Dual-Packet-Stream `v2.0` Packet Header/Footer Structure');
    expect(normalizedDualPacketStructureAdr).toContain('current governed transport schema `1.0` is frozen');
    expect(normalizedDualPacketStructureAdr).toContain('common packet header for schema `2.0` is one fixed `64-byte` record');
    expect(normalizedDualPacketStructureAdr).toContain('short-packet footer for schema `2.0` is one fixed `16-byte` record');
    expect(normalizedDualPacketStructureAdr).toContain('long-packet footer for schema `2.0` is one fixed `48-byte` record');
    expect(normalizedDualPacketStructureAdr).toContain('HeaderCrc32C');
    expect(normalizedDualPacketStructureAdr).toContain('PayloadCrc32C');
    expect(normalizedDualPacketStructureAdr).toContain('PayloadSha256');
    expect(normalizedDualPacketStructureAdr).toContain('CRC32C');
    expect(normalizedDualPacketStructureAdr).toContain('runId`, `triggerId`, `timingAuthorityId`');
    expect(normalizedDualPacketStructureAdr).toContain('one separate packet-structure ADR');
    expect(dualPacketArtifactAdr).toContain('Dual-Packet-Stream Raw Artifact, Manifest, And Correlation Contract');
    expect(normalizedDualPacketArtifactAdr).toContain('short.tdms');
    expect(normalizedDualPacketArtifactAdr).toContain('long.tdms');
    expect(normalizedDualPacketArtifactAdr).toContain('dual-packet-manifest.json');
    expect(normalizedDualPacketArtifactAdr).toContain('dual-packet-correlation-receipt.json');
    expect(normalizedDualPacketArtifactAdr).toContain('packet-stream responsibilities');
    expect(normalizedDualPacketArtifactAdr).toContain('mprr-dual-packet-manifest-contract-v1');
    expect(normalizedDualPacketArtifactAdr).toContain(
      'mprr-dual-packet-correlation-receipt-contract-v1'
    );
    expect(dualPacketBufferingAdr).toContain(
      'Dual-Packet-Stream Buffering Policy And Telemetry Contract'
    );
    expect(normalizedDualPacketBufferingAdr).toContain('16 MiB');
    expect(normalizedDualPacketBufferingAdr).toContain('32768');
    expect(normalizedDualPacketBufferingAdr).toContain('256 MiB');
    expect(normalizedDualPacketBufferingAdr).toContain('512');
    expect(normalizedDualPacketBufferingAdr).toContain('bounded-RAM ring buffers');
    expect(normalizedDualPacketBufferingAdr).toContain(
      'preserve short-packet continuity before long-packet payload completeness'
    );
    expect(normalizedDualPacketBufferingAdr).toContain('pendingBytes');
    expect(normalizedDualPacketBufferingAdr).toContain('pendingPackets');
    expect(normalizedDualPacketBufferingAdr).toContain('overflowCount');
    expect(normalizedDualPacketBufferingAdr).toContain('spillLagMilliseconds');
    expect(normalizedDualPacketBufferingAdr).toContain('memoryWatermarkBytes');
    expect(normalizedDualPacketBufferingAdr).toContain('lateWindowMemorySlopeBytesPerSecond');
    expect(normalizedDualPacketBufferingAdr).toContain(
      'mprr-dual-packet-buffering-policy-contract-v1'
    );
    expect(normalizedDualPacketBufferingAdr).toContain(
      'mprr-dual-packet-buffering-telemetry-contract-v1'
    );
    expect(dualPacketTimingAdr).toContain(
      'Dual-Packet-Stream Timing Authority Interface And Heartbeat Contract'
    );
    expect(normalizedDualPacketTimingAdr).toContain(
      'hardware-backed-high-resolution-monotonic-counter'
    );
    expect(normalizedDualPacketTimingAdr).toContain('memory-mapped-shared-page');
    expect(normalizedDualPacketTimingAdr).toContain('250');
    expect(normalizedDualPacketTimingAdr).toContain('short-packet-writer');
    expect(normalizedDualPacketTimingAdr).toContain('long-packet-writer');
    expect(normalizedDualPacketTimingAdr).toContain('timing-source-unavailable');
    expect(normalizedDualPacketTimingAdr).toContain('timing-read-late');
    expect(normalizedDualPacketTimingAdr).toContain('timing-non-monotonic');
    expect(normalizedDualPacketTimingAdr).toContain(
      'mprr-dual-packet-timing-authority-interface-contract-v1'
    );
    expect(normalizedDualPacketTimingAdr).toContain(
      'mprr-dual-packet-timing-authority-heartbeat-contract-v1'
    );
    expect(dualPacketTriggerAdr).toContain(
      'Dual-Packet-Stream Trigger Coordinator And Handshake Contract'
    );
    expect(normalizedDualPacketTriggerAdr).toContain('ready-for-trigger');
    expect(normalizedDualPacketTriggerAdr).toContain('2000');
    expect(normalizedDualPacketTriggerAdr).toContain('5000');
    expect(normalizedDualPacketTriggerAdr).toContain('dual-packet-trigger-coordinator');
    expect(normalizedDualPacketTriggerAdr).toContain('dual-packet-timing-authority');
    expect(normalizedDualPacketTriggerAdr).toContain('shortWriterAcknowledgedTick');
    expect(normalizedDualPacketTriggerAdr).toContain('longWriterAcknowledgedTick');
    expect(normalizedDualPacketTriggerAdr).toContain('shortWriterStartObservedTick');
    expect(normalizedDualPacketTriggerAdr).toContain('longWriterStartObservedTick');
    expect(normalizedDualPacketTriggerAdr).toContain('measuredStartSkewMicroseconds');
    expect(normalizedDualPacketTriggerAdr).toContain('timing-authority-not-authoritative');
    expect(normalizedDualPacketTriggerAdr).toContain('trigger-to-writer-start-skew-exceeded');
    expect(normalizedDualPacketTriggerAdr).toContain(
      'mprr-dual-packet-trigger-readiness-contract-v1'
    );
    expect(normalizedDualPacketTriggerAdr).toContain(
      'mprr-dual-packet-trigger-handshake-contract-v1'
    );
    expect(dualPacketOperatorControlAdr).toContain(
      'Dual-Packet Operator Control Session And Start-Stop Contract'
    );
    expect(normalizedDualPacketOperatorControlAdr).toContain(
      'target-monitor-start-control'
    );
    expect(normalizedDualPacketOperatorControlAdr).toContain(
      'off-target-stop-control'
    );
    expect(normalizedDualPacketOperatorControlAdr).toContain('Ctrl+Shift+F12');
    expect(normalizedDualPacketOperatorControlAdr).toContain('5');
    expect(normalizedDualPacketOperatorControlAdr).toContain('armed');
    expect(normalizedDualPacketOperatorControlAdr).toContain('countdown-running');
    expect(normalizedDualPacketOperatorControlAdr).toContain('countdown-completed');
    expect(normalizedDualPacketOperatorControlAdr).toContain('start-accepted');
    expect(normalizedDualPacketOperatorControlAdr).toContain('trigger-issued');
    expect(normalizedDualPacketOperatorControlAdr).toContain('capture-live');
    expect(normalizedDualPacketOperatorControlAdr).toContain('stop-requested');
    expect(normalizedDualPacketOperatorControlAdr).toContain('abort-requested');
    expect(normalizedDualPacketOperatorControlAdr).toContain('stop-acknowledged');
    expect(normalizedDualPacketOperatorControlAdr).toContain(
      'mprr-dual-packet-operator-control-session-contract-v1'
    );
    expect(normalizedDualPacketOperatorControlAdr).toContain(
      'mprr-dual-packet-operator-control-lifecycle-contract-v1'
    );
    expect(watchdogRoadmap).toContain('Zero-Lineage Watchdog Supervision Roadmap');
    expect(normalizedWatchdogRoadmap).toContain('feature/zero-lineage-watchdog-supervisor');
    expect(normalizedWatchdogRoadmap).toContain('feature/live-progress-liveness-contract');
    expect(normalizedWatchdogRoadmap).toContain('feature/live-progress-recovery-actions');
    expect(normalizedWatchdogRoadmap).toContain('feature/zero-lineage-poisoned-receipt-classifier');
    expect(normalizedWatchdogRoadmap).toContain('TEST-UNIT-034');
    expect(normalizedWatchdogRoadmap).toContain('MPRR-REQ-073');
    expect(normalizedWatchdogRoadmap).toContain('MPRR-REQ-077');
    expect(selfTestRoadmap).toContain('MPRR Self-Test Surface Roadmap');
    expect(normalizedSelfTestRoadmap).toContain('feature/mprr-self-test-surface');
    expect(normalizedSelfTestRoadmap).toContain('feature/mprr-self-test-ground-truth-ledger');
    expect(normalizedSelfTestRoadmap).toContain('feature/mprr-self-test-transport-conformance');
    expect(normalizedSelfTestRoadmap).toContain('feature/mprr-self-test-stress-profiles');
    expect(normalizedSelfTestRoadmap).toContain('feature/mprr-self-test-fail-closed-gate');
    expect(normalizedSelfTestRoadmap).toContain('feature/mprr-self-test-vihs-fixture-gate');
    expect(normalizedSelfTestRoadmap).toContain('scripts/startReviewCaptureSelfTestSurface.js');
    expect(normalizedSelfTestRoadmap).toContain('scripts/runReviewCaptureSelfTestTransportConformance.js');
    expect(normalizedSelfTestRoadmap).toContain('scripts/runReviewCaptureSelfTestStressProfiles.js');
    expect(normalizedSelfTestRoadmap).toContain('scripts/runReviewCaptureSelfTestFailClosedGate.js');
    expect(normalizedSelfTestRoadmap).toContain('scripts/enforceFixtureSelfTestGate.js');
    expect(normalizedSelfTestRoadmap).toContain('tools/review-capture-self-test-surface/Program.cs');
    expect(normalizedSelfTestRoadmap).toContain('ground-truth-ledger.json');
    expect(normalizedSelfTestRoadmap).toContain('review:capture:self-test:stress-profiles');
    expect(normalizedSelfTestRoadmap).toContain('review:capture:self-test:gate');
    expect(normalizedSelfTestRoadmap).toContain('MPRR-REQ-078');
    expect(normalizedSelfTestRoadmap).toContain('MPRR-REQ-082');
    expect(normalizedSelfTestRoadmap).toContain('MPRR-REQ-083');
    expect(dualStreamRoadmap).toContain('MPRR Dual-Packet-Stream Self-Test Roadmap');
    expect(normalizedDualStreamRoadmap).toContain('MPRR-REQ-084');
    expect(normalizedDualStreamRoadmap).toContain('MPRR-REQ-093');
    expect(normalizedDualStreamRoadmap).toContain('feature/mprr-dual-packet-structure-adr');
    expect(normalizedDualStreamRoadmap).toContain('feature/mprr-dual-packet-stream-transport-contract');
    expect(normalizedDualStreamRoadmap).toContain('feature/mprr-dual-packet-stream-buffering-policy');
    expect(normalizedDualStreamRoadmap).toContain('feature/mprr-dual-packet-stream-timing-authority');
    expect(normalizedDualStreamRoadmap).toContain('feature/mprr-dual-packet-stream-trigger-handshake');
    expect(normalizedDualStreamRoadmap).toContain('feature/mprr-dual-packet-stream-optimization-telemetry');
    expect(normalizedDualStreamRoadmap).toContain('feature/mprr-self-test-post-seal-consolidation');
    expect(normalizedDualStreamRoadmap).toContain('feature/mprr-dual-packet-stream-fail-closed-gate');
    expect(normalizedDualStreamRoadmap).toContain('review:capture:self-test:dual-packet-gate');
    expect(normalizedDualStreamRoadmap).toContain('Required retained artifacts');
    expect(normalizedDualStreamRoadmap).toContain(
      'Later branches shall not bypass earlier authoritative proof'
    );
    expect(normalizedDualStreamRoadmap).toContain('packet-stream responsibility table');
    expect(normalizedDualStreamRoadmap).toContain('target-monitor start control');
    expect(normalizedDualStreamRoadmap).toContain('off-target stop control');
    expect(normalizedDualStreamRoadmap).toContain('packet-structure ADR');
    expect(windowsZeroCopyRoadmap).toContain('MPRR Windows Zero-Copy Ring Buffer Roadmap');
    expect(normalizedWindowsZeroCopyRoadmap).toContain('MPRR-REQ-104');
    expect(normalizedWindowsZeroCopyRoadmap).toContain('MPRR-REQ-114');
    expect(normalizedWindowsZeroCopyRoadmap).toContain('feature/windows-zero-copy-short-ring-core');
    expect(normalizedWindowsZeroCopyRoadmap).toContain(
      'feature/windows-zero-copy-block-clock-and-descriptors'
    );
    expect(normalizedWindowsZeroCopyRoadmap).toContain(
      'feature/windows-zero-copy-event-window-intents'
    );
    expect(normalizedWindowsZeroCopyRoadmap).toContain(
      'feature/windows-zero-copy-persistence-journal'
    );
    expect(normalizedWindowsZeroCopyRoadmap).toContain(
      'feature/windows-zero-copy-long-ring-and-dual-packet-bridge'
    );
    expect(normalizedWindowsZeroCopyRoadmap).toContain(
      'feature/windows-zero-copy-replay-index-and-export'
    );
    expect(normalizedWindowsZeroCopyRoadmap).toContain(
      'feature/windows-zero-copy-pressure-and-gate'
    );
    expect(normalizedWindowsZeroCopyRoadmap).toContain('CreateFileMapping');
    expect(normalizedWindowsZeroCopyRoadmap).toContain('VirtualAlloc2');
    expect(normalizedWindowsZeroCopyRoadmap).toContain('MapViewOfFile3');
    expect(normalizedWindowsZeroCopyRoadmap).toContain('WaitOnAddress');
    expect(normalizedWindowsZeroCopyRoadmap).toContain('ring-buffer-config.json');
    expect(normalizedWindowsZeroCopyRoadmap).toContain('block-clock-summary.json');
    expect(normalizedWindowsZeroCopyRoadmap).toContain('block-journal.jsonl');
    expect(normalizedWindowsZeroCopyRoadmap).toContain('event-window-journal.jsonl');
    expect(normalizedWindowsZeroCopyRoadmap).toContain('persisted-range-index.json');
    expect(normalizedWindowsZeroCopyRoadmap).toContain('action-log.jsonl');
    expect(normalizedWindowsZeroCopyRoadmap).toContain('persisted-range-intents.json');
    expect(normalizedWindowsZeroCopyRoadmap).toContain('event-window-classifier-receipt.json');
    expect(normalizedVmLiveProgressAdr).toContain(
      'completed `mprr` lower-layer gate stage and gate-passed summary'
    );
    expect(normalizedDualPacketFailClosedGateAdr).toContain(
      'kickoff live-progress state and kickoff receipt shall surface that authoritative gate outcome'
    );
    expect(normalizedWindowsZeroCopyRoadmap).toContain('Recommended First Slice');
    expect(normalizedWindowsZeroCopyRoadmap).toContain('three logical time blocks');
    expect(normalizedWindowsZeroCopyRoadmap).toContain('steady-state-current-plus-next');
    expect(normalizedWindowsZeroCopyRoadmap).toContain('boundary-crossing-current-plus-next');
    expect(normalizedWindowsZeroCopyRoadmap).toContain('sustained-mouse-drag-with-keystrokes');
    expect(normalizedWindowsZeroCopyRoadmap).toContain('short-packet continuity');
    expect(normalizedWindowsZeroCopyRoadmap).toContain('CRC32C');
    expect(normalizedWindowsZeroCopyRoadmap).toContain('transport schema `1.0`');
    expect(normalizedWindowsZeroCopyAdr).toContain('Status Accepted');
    expect(normalizedWindowsZeroCopyAdr).toContain('CreateFileMapping(INVALID_HANDLE_VALUE');
    expect(normalizedWindowsZeroCopyAdr).toContain('VirtualAlloc2');
    expect(normalizedWindowsZeroCopyAdr).toContain('MapViewOfFile3');
    expect(normalizedWindowsZeroCopyAdr).toContain('WaitOnAddress');
    expect(normalizedWindowsZeroCopyAdr).toContain('SPSC');
    expect(normalizedWindowsZeroCopyAdr).toContain('45 seconds');
    expect(normalizedWindowsZeroCopyAdr).toContain('1 percent');
    expect(normalizedWindowsZeroCopyAdr).toContain('5 percent');
    expect(normalizedWindowsZeroCopyAdr).toContain('Implementation Note');
    expect(normalizedWindowsZeroCopyAdr).toContain('runReviewCaptureWindowsZeroCopyShortRing.js');
    expect(normalizedWindowsZeroCopyAdr).toContain('current logical block');
    expect(normalizedWindowsZeroCopyAdr).toContain('next chronological logical block');
    expect(normalizedWindowsZeroCopyAdr).toContain('CRC32C');
    expect(normalizedWindowsZeroCopyAdr).toContain('dual-packet-manifest.json');
    expect(normalizedWindowsZeroCopyAdr).toContain('dual-packet-correlation-receipt.json');
    expect(normalizedWindowsZeroCopyAdr).toContain('short-packet-analysis-summary.json');
    expect(normalizedWindowsZeroCopyAdr).toContain('dual-packet-bridge-receipt.json');
    expect(normalizedWindowsZeroCopyAdr).toContain('transport schema `1.0`');
    expect(normalizedWindowsZeroCopyResearchIndex).toContain(
      'Windows Zero-Copy Ring Buffer Research Index'
    );
    expect(normalizedWindowsZeroCopyResearchIndex).toContain('pdftotext');
    expect(normalizedWindowsZeroCopyResearchIndex).toContain('pdfinfo');
    expect(normalizedWindowsZeroCopyResearchIndex).toContain('rg');
    expect(normalizedWindowsZeroCopyResearchIndex).toContain(
      'Windows 11 zero-copy ring buffer blueprint.pdf'
    );
    expect(normalizedWindowsZeroCopyResearchIndex).toContain(
      'Windows 11 zero-copy ring buffer implementation blueprint.pdf'
    );
    expect(normalizedWindowsZeroCopyResearchIndex).toContain('VirtualAlloc2|MapViewOfFile3');
    expect(normalizedWindowsZeroCopyResearchIndex).toContain('Research Governance Package');
    expect(normalizedWindowsZeroCopyResearchIndex).toContain('research-manifest.json');
    expect(normalizedWindowsZeroCopyResearchIndex).toContain('page-topic-index.md');
    expect(normalizedWindowsZeroCopyResearchIndex).toContain('mprr-concept-crosswalk.md');
    expect(normalizedWindowsZeroCopyResearchIndex).toContain(
      'design-risk-and-migration-matrix.md'
    );
    expect(normalizedWindowsZeroCopyResearchIndex).toContain(
      'future-session-research-workflow.md'
    );
    expect(normalizedWindowsZeroCopyResearchManifest).toContain(
      '"researchPackageId": "windows-zero-copy-ring-buffer"'
    );
    expect(normalizedWindowsZeroCopyResearchManifest).toContain(
      '"authorityRole": "authoritative"'
    );
    expect(normalizedWindowsZeroCopyResearchManifest).toContain(
      '"authorityRole": "search aid only"'
    );
    expect(normalizedWindowsZeroCopyResearchManifest).toContain(
      '9629571e18c1c6fc26280dc59b72c8eec93e2d8faf4fccffe75d4568b0f578a3'
    );
    expect(normalizedWindowsZeroCopyResearchManifest).toContain(
      'f393a8e89ee0ce6824c6c169a6a5674dc8958005335aace16679d28c9a7281a9'
    );
    expect(normalizedWindowsZeroCopyResearchManifest).toContain('"pageCount": 22');
    expect(normalizedWindowsZeroCopyResearchManifest).toContain(
      '"installedPackage": "poppler-utils"'
    );
    expect(normalizedWindowsZeroCopyPageTopicIndex).toContain(
      'Windows Zero-Copy Ring Buffer Page-Topic And Diagram Index'
    );
    expect(normalizedWindowsZeroCopyPageTopicIndex).toContain('Diagram-Priority Pages');
    expect(normalizedWindowsZeroCopyPageTopicIndex).toContain('Page `14`. Type: sequence diagrams.');
    expect(normalizedWindowsZeroCopyPageTopicIndex).toContain(
      'Page `19`. Type: checklist. Topic: local verification checklist'
    );
    expect(normalizedWindowsZeroCopyConceptCrosswalk).toContain(
      'MPRR Concept Crosswalk For Windows Zero-Copy Ring Buffer Research'
    );
    expect(normalizedWindowsZeroCopyConceptCrosswalk).toContain('ADR-0021');
    expect(normalizedWindowsZeroCopyConceptCrosswalk).toContain('ADR-0030');
    expect(normalizedWindowsZeroCopyConceptCrosswalk).toContain('ADR-0031');
    expect(normalizedWindowsZeroCopyPacketHarnessAdr).toContain(
      'Windows Zero-Copy Packet Harness CLI Boundary'
    );
    expect(normalizedWindowsZeroCopyPacketHarnessAdr).toContain(
      'generated synthetic payloads'
    );
    expect(normalizedWindowsZeroCopyPacketHarnessAdr).toContain(
      'governed prerecorded on-disk corpora'
    );
    expect(normalizedWindowsZeroCopyPacketHarnessAdr).toContain(
      'zero-copy ring proof tool shall evolve to consume harness output'
    );
    expect(normalizedRealVmOperatorControlAdr).toContain(
      'separate attempt-scoped operator-control surface before zero-lineage kickoff begins'
    );
    expect(normalizedRealVmOperatorControlAdr).toContain('governed separately by ADR-0034');
    expect(normalizedRealVmOperatorControlAdr).toContain('vm-operator-control-state.json');
    expect(normalizedRealVmOperatorControlAdr).toContain(
      'operator-control/surface/vm-operator-control-surface-session.json'
    );
    expect(normalizedRealVmLiveSelfTestGateAdr).toContain('live attempt-scoped');
    expect(normalizedRealVmLiveSelfTestGateAdr).toContain('fiducial surface');
    expect(normalizedRealVmLiveSelfTestGateAdr).toContain('stopwatch surface');
    expect(normalizedRealVmLiveSelfTestGateAdr).toContain('not sufficient by themselves');
    expect(normalizedRealVmOperatorControlReadyAdr).toContain(
      'Real VM Operator-Control Ready Heartbeat And Crash Receipts'
    );
    expect(normalizedRealVmOperatorControlReadyAdr).toContain(
      'vm-operator-control-surface-ready.json'
    );
    expect(normalizedRealVmOperatorControlReadyAdr).toContain(
      'vm-operator-control-surface-heartbeat.json'
    );
    expect(normalizedRealVmStopwatchTimingSealVisibilityAdr).toContain(
      '`10` seconds'
    );
    expect(normalizedRealVmStopwatchTimingSealVisibilityAdr).toContain(
      '`15` seconds'
    );
    expect(normalizedRealVmStopwatchTimingSealVisibilityAdr).toContain(
      'image-derived stopwatch progression'
    );
    expect(normalizedRealVmStopwatchTimingSealVisibilityAdr).toContain(
      'sealing and cleanup phase'
    );
    expect(normalizedRealVmGuestPreparationAutomationAdr).toContain(
      'guest-control was still unavailable while the Ubuntu desktop was already visible'
    );
    expect(normalizedRealVmGuestPreparationAutomationAdr).toContain(
      'https://github.com/ni/labview-icon-editor.git'
    );
    expect(normalizedRealVmGuestPreparationAutomationAdr).toContain(
      'docker-provider-unavailable'
    );
    expect(normalizedSuccessorSchemaFeedbackAdr).toContain(
      'successor transport or storage schema effort'
    );
    expect(normalizedSuccessorSchemaFeedbackAdr).toContain(
      'paired sealed short and long segments'
    );
    expect(normalizedSuccessorSchemaFeedbackAdr).toContain('explicit opt-in activation');
    expect(normalizedSuccessorSchemaFeedbackAdr).toContain('byte-equivalent');
    expect(normalizedSuccessorSchemaFeedbackAdr).toContain('payload-size field');
    expect(normalizedSuccessorSchemaFeedbackAdr).toContain(
      'screenshot fallback proof per sealed segment'
    );
    expect(normalizedSuccessorRuntimeImplementationAdr).toContain(
      'actual successor runtime'
    );
    expect(normalizedSuccessorRuntimeImplementationAdr).toContain(
      'governed self-test surface'
    );
    expect(normalizedSuccessorRuntimeImplementationAdr).toContain(
      'not the future dashboard UI'
    );
    expect(normalizedSuccessorRuntimeImplementationAdr).toContain(
      'published-readable receipts'
    );
    expect(normalizedSuccessorRuntimeImplementationAdr).toContain(
      'reader acknowledgement or read-position receipts'
    );
    expect(normalizedSuccessorRuntimeImplementationAdr).toContain(
      'fail closed if characterized sealed feedback exceeds `10` seconds'
    );
    expect(normalizedSuccessorRuntimeFixtureAdoptionAdr).toContain(
      'explicit opt-in shadow path'
    );
    expect(normalizedSuccessorRuntimeFixtureAdoptionAdr).toContain(
      'real VM fixture lane'
    );
    expect(normalizedSuccessorRuntimeFixtureAdoptionAdr).toContain(
      'authority floor'
    );
    expect(normalizedSuccessorSchemaFeedbackRoadmap).toContain('Implemented on `develop`');
    expect(normalizedSuccessorSchemaFeedbackRoadmap).toContain('explicit-opt-in experimental-mode');
    expect(normalizedSuccessorRuntimeImplementationRoadmap).toContain(
      'feature/successor-runtime-self-test-writer-foundation'
    );
    expect(normalizedSuccessorRuntimeImplementationRoadmap).toContain(
      'feature/successor-runtime-packet-family-emission'
    );
    expect(normalizedSuccessorRuntimeImplementationRoadmap).toContain(
      'feature/successor-runtime-retention-and-eviction'
    );
    expect(normalizedSuccessorRuntimeImplementationRoadmap).toContain(
      'feature/successor-runtime-handshake-and-reader-receipts'
    );
    expect(normalizedSuccessorRuntimeImplementationRoadmap).toContain(
      'feature/successor-runtime-packet-derived-image-reader'
    );
    expect(normalizedSuccessorRuntimeImplementationRoadmap).toContain(
      'feature/successor-runtime-self-test-proof'
    );
    expect(normalizedSuccessorRuntimeImplementationRoadmap).toContain(
      'Implemented on `develop`'
    );
    expect(normalizedSuccessorRuntimeFixtureAdoptionRoadmap).toContain(
      'feature/successor-fixture-shadow-contract-and-attempt-root'
    );
    expect(normalizedSuccessorRuntimeFixtureAdoptionRoadmap).toContain(
      'feature/successor-fixture-shadow-segment-emission'
    );
    expect(normalizedSuccessorRuntimeFixtureAdoptionRoadmap).toContain(
      'feature/successor-fixture-shadow-agent-feedback-reader'
    );
    expect(normalizedSuccessorRuntimeFixtureAdoptionRoadmap).toContain(
      'feature/successor-fixture-shadow-authority-floor-and-gate'
    );
    expect(normalizedSuccessorRuntimeFixtureAdoptionRoadmap).toContain(
      'feature/successor-fixture-shadow-adoption-proof'
    );
    expect(normalizedRealVmStopwatchTimingSealVisibilityRoadmap).toContain(
      'feature/real-vm-stopwatch-timing-validation-contract'
    );
    expect(normalizedRealVmStopwatchTimingSealVisibilityRoadmap).toContain(
      'feature/real-vm-stop-seal-live-progress-visibility'
    );
    expect(normalizedRealVmStopwatchTimingSealVisibilityRoadmap).toContain(
      'feature/real-vm-stopwatch-seal-proof'
    );
    expect(normalizedRealVmGuestPreparationAutomationRoadmap).toContain(
      'feature/real-vm-guest-preparation-dependency-contract'
    );
    expect(normalizedRealVmGuestPreparationAutomationRoadmap).toContain(
      'feature/real-vm-guest-preparation-desktop-fallback-actuator'
    );
    expect(normalizedRealVmGuestPreparationAutomationRoadmap).toContain(
      'feature/real-vm-guest-preparation-docker-readiness-gate'
    );
    expect(normalizedRealVmGuestPreparationAutomationRoadmap).toContain(
      'feature/real-vm-guest-preparation-repo-target-and-right-click-proof'
    );
    expect(normalizedRealVmGuestPreparationAutomationRoadmap).toContain(
      'feature/real-vm-guest-preparation-automation-proof'
    );
    expect(normalizedSuccessorSchemaFeedbackRoadmap).toContain(
      'feature/successor-schema-contract-and-migration-boundary'
    );
    expect(normalizedSuccessorSchemaFeedbackRoadmap).toContain(
      'feature/successor-schema-paired-sealed-segment-contract'
    );
    expect(normalizedSuccessorSchemaFeedbackRoadmap).toContain(
      'feature/successor-schema-short-long-sync-packet-contract'
    );
    expect(normalizedSuccessorSchemaFeedbackRoadmap).toContain(
      'Implemented on `develop`'
    );
    expect(normalizedSuccessorSchemaFeedbackRoadmap).toContain(
      'feature/successor-schema-agent-feedback-reader-proof'
    );
    expect(normalizedRealVmDualPacketExportAdr).toContain(
      'Real-Attempt Raw Dual-Packet Export Integration For Replay-Capable Capture Lanes'
    );
    expect(normalizedRealVmDualPacketExportAdr).toContain('short.tdms');
    expect(normalizedRealVmDualPacketExportAdr).toContain('long.tdms');
    expect(normalizedRealVmDualPacketExportAdr).toContain(
      'real-attempt-dual-packet-export-receipt.json'
    );
    expect(normalizedRealVmDualPacketExportAdr).toContain('does not promise `consolidated.tdms`');
    expect(normalizedRealVmDualPacketExportRoadmap).toContain(
      'feature/real-vm-dual-packet-export-contract'
    );
    expect(normalizedRealVmDualPacketExportRoadmap).toContain(
      'feature/real-vm-dual-packet-export-procedure-integration'
    );
    expect(normalizedRealVmDualPacketExportRoadmap).toContain(
      'feature/real-vm-dual-packet-export-proof'
    );
    expect(normalizedRealAttemptStreamingConsolidationAdr).toContain(
      'Real-Attempt Streaming Post-Seal Consolidation For Portable Replay'
    );
    expect(normalizedRealAttemptStreamingConsolidationAdr).toContain('streaming-safe');
    expect(normalizedRealAttemptStreamingConsolidationAdr).toContain(
      'raw replay family as the minimum replay boundary'
    );
    expect(normalizedRealAttemptStreamingConsolidationAdr).toContain(
      'current in-memory reader'
    );
    expect(normalizedRealAttemptStreamingConsolidationRoadmap).toContain(
      'feature/real-attempt-streaming-consolidation-contract'
    );
    expect(normalizedRealAttemptStreamingConsolidationRoadmap).toContain(
      'feature/real-attempt-sequential-dual-packet-reader'
    );
    expect(normalizedRealAttemptStreamingConsolidationRoadmap).toContain(
      'feature/real-attempt-streaming-consolidator-runtime'
    );
    expect(normalizedRealAttemptStreamingConsolidationRoadmap).toContain(
      'feature/real-attempt-stop-lane-consolidation-integration'
    );
    expect(normalizedRealVmOperatorControlReadyAdr).toContain(
      'vm-operator-control-surface-crash.json'
    );
    expect(normalizedRealVmOperatorControlReadyAdr).toContain('operator-prompt-eligible');
    expect(normalizedRealVmLiveSelfTestGateRoadmap).toContain(
      'feature/real-vm-operator-control-ready-crash-proof'
    );
    expect(normalizedRealVmLiveSelfTestGateRoadmap).toContain(
      'feature/real-vm-live-self-test-contract'
    );
    expect(normalizedRealVmLiveSelfTestGateRoadmap).toContain(
      'feature/real-vm-operator-action-journal'
    );
    expect(normalizedRealVmLiveSelfTestGateRoadmap).toContain(
      'feature/real-vm-live-self-test-proof'
    );
    expect(normalizedWindowsZeroCopyConceptCrosswalk).toContain('DualPacketTransport.cs');
    expect(normalizedWindowsZeroCopyConceptCrosswalk).toContain(
      'runReviewCaptureSelfTestDualPacketLiveCapture.js'
    );
    expect(normalizedWindowsZeroCopyConceptCrosswalk).toContain(
      'recordWindowsHostOperatorEvents.ps1'
    );
    expect(normalizedWindowsZeroCopyDesignRiskMatrix).toContain(
      'Design Risk And Migration Matrix'
    );
    expect(normalizedWindowsZeroCopyDesignRiskMatrix).toContain('direct-fit');
    expect(normalizedWindowsZeroCopyDesignRiskMatrix).toContain(
      'direct-fit-with-new-substrate-artifacts'
    );
    expect(normalizedWindowsZeroCopyDesignRiskMatrix).toContain(
      'conflict-until-successor-adr'
    );
    expect(normalizedWindowsZeroCopyDesignRiskMatrix).toContain(
      'transport schema `1.0`'
    );
    expect(normalizedWindowsZeroCopyDesignRiskMatrix).toContain('MPSC');
    expect(normalizedWindowsZeroCopyDesignRiskMatrix).toContain('MPMC');
    expect(normalizedWindowsZeroCopyFutureSessionWorkflow).toContain(
      'Future-Session Research Workflow For Windows Zero-Copy Ring Buffer Work'
    );
    expect(normalizedWindowsZeroCopyFutureSessionWorkflow).toContain('Authority Order');
    expect(normalizedWindowsZeroCopyFutureSessionWorkflow).toContain(
      'research-manifest.json'
    );
    expect(normalizedWindowsZeroCopyFutureSessionWorkflow).toContain(
      'Fail-Closed Rules'
    );
    expect(normalizedWindowsZeroCopyFutureSessionWorkflow).toContain(
      'command -v pdftoppm'
    );

    expect(fixtureProfile).toContain('"fixtureId": "vi-history-suite"');
    expect(fixtureProfile).toContain('"windowsArtifactRoot": "E:\\\\VI History Suite"');
    expect(fixtureProfile).toContain(
      '"vmGuestReadyReceiptRoot": "/mnt/e/VI History Suite/vm-review-capture/guest-ready-receipts"'
    );
    expect(fixtureProfile).toContain(
      '"vmGuestKickoffAttemptRoot": "/mnt/e/VI History Suite/vm-review-capture/guest-kickoff-attempts"'
    );
    expect(fixtureProfile).toContain(
      '"vmGuestPreparationAttemptRoot": "/mnt/e/VI History Suite/vm-review-capture/guest-preparation-attempts"'
    );
    expect(fixtureProfile).toContain('"viHistorySuiteMarketplaceItemName": "svelderrainruiz.vi-history-suite"');
    expect(fixtureProfile).toContain(
      '"viHistorySuiteMarketplaceUrl": "https://marketplace.visualstudio.com/items?itemName=svelderrainruiz.vi-history-suite"'
    );
    expect(fixtureProfile).toContain('"syntheticProofRoot": "/mnt/e/VI History Suite/vm-review-capture/replay-proofs"');
    expect(fixtureProfile).toContain('"windowsHostReplayAttemptRoot": "/mnt/e/VI History Suite/vm-review-capture/windows-host-primary-monitor-replay-attempts"');
    expect(fixtureProfile).toContain('"canonicalLiveTarget": "windows-primary-laptop-screen"');
    expect(fixtureProfile).toContain('"operatorObservationSurface": "secondary-monitor"');
    expect(fixtureProfile).toContain('"stressEvidenceRoot": "/mnt/e/MPRR/review-capture-self-test-surface/stress-profiles"');
    expect(fixtureProfile).toContain('"gateType": "dual-packet-proof-set"');
    expect(fixtureProfile).toContain(
      '"liveCaptureRoot": "/mnt/e/MPRR/review-capture-self-test-surface/dual-packet-live-capture"'
    );
    expect(fixtureProfile).toContain(
      '"operatorControlRoot": "/mnt/e/MPRR/review-capture-self-test-surface/dual-packet-operator-control"'
    );
    expect(fixtureProfile).toContain(
      '"timingAuthorityRoot": "/mnt/e/MPRR/review-capture-self-test-surface/dual-packet-timing-authority"'
    );
    expect(fixtureProfile).toContain(
      '"triggerHandshakeRoot": "/mnt/e/MPRR/review-capture-self-test-surface/dual-packet-trigger-handshake"'
    );
    expect(fixtureProfile).toContain(
      '"bufferingEvidenceRoot": "/mnt/e/MPRR/review-capture-self-test-surface/dual-packet-optimization-telemetry"'
    );
    expect(fixtureProfile).toContain(
      '"consolidationRoot": "/mnt/e/MPRR/review-capture-self-test-surface/dual-packet-post-seal-consolidation"'
    );
    expect(fixtureProfile).toContain('"fixtureGateReceiptRoot": "/mnt/e/VI History Suite/vm-review-capture/self-test-gate"');

    expect(procedureProfile).toContain('"procedureId": "vi-history-suite.windows-host-primary-monitor-replay"');
    expect(procedureProfile).toContain('"procedureKind": "windows-host-primary-monitor-replay-attempt"');
    expect(procedureProfile).toContain('"fixtureProfilePath": "fixtures/vi-history-suite.fixture-profile.json"');
    expect(procedureProfile).toContain('"attemptIdPrefix": "vihs-host-replay"');
    expect(procedureProfile).toContain('"requiresLowerLayerSelfTestGate": true');
    expect(procedureProfile).toContain('"canonicalLiveTarget": "windows-primary-laptop-screen"');
    expect(procedureProfile).toContain('"operatorObservationSurface": "secondary-monitor"');

    expect(windowsHostCaptureProcedureProfile).toContain(
      '"procedureId": "vi-history-suite.windows-host-review-capture"'
    );
    expect(windowsHostCaptureProcedureProfile).toContain(
      '"procedureKind": "windows-host-review-capture"'
    );
    expect(windowsHostCaptureProcedureProfile).toContain(
      '"fixtureProfilePath": "fixtures/vi-history-suite.fixture-profile.json"'
    );
    expect(windowsHostCaptureProcedureProfile).toContain('"attemptIdPrefix": "vihs-windows-host-capture"');
    expect(windowsHostCaptureProcedureProfile).toContain('"requiresLowerLayerSelfTestGate": true');
    expect(windowsHostCaptureProcedureProfile).toContain('"supportedPhases"');
    expect(windowsHostCaptureProcedureProfile).toContain('"targetFps": 12');
    expect(windowsHostCaptureProcedureProfile).toContain(
      '"operatorObservationSurface": "secondary-monitor"'
    );

    expect(vmGuestCaptureProcedureProfile).toContain(
      '"procedureId": "vi-history-suite.virtualbox-vm-guest-review-capture"'
    );
    expect(vmGuestCaptureProcedureProfile).toContain('"requiresLowerLayerSelfTestGate": true');
    expect(vmGuestCaptureProcedureProfile).toContain(
      '"procedureKind": "virtualbox-vm-guest-review-capture"'
    );
    expect(vmGuestCaptureProcedureProfile).toContain('"attemptIdPrefix": "vihs-vm-guest-capture"');
    expect(vmGuestCaptureProcedureProfile).toContain('"vmProfileId": "ubuntu-24.04-lts-desktop-amd64"');
    expect(vmGuestCaptureProcedureProfile).toContain(
      '"installedExtensionId": "svelderrainruiz.vi-history-suite"'
    );
    expect(vmGuestKickoffProcedureProfile).toContain(
      '"procedureId": "vi-history-suite.virtualbox-vm-guest-kickoff"'
    );
    expect(vmGuestKickoffProcedureProfile).toContain(
      '"procedureKind": "virtualbox-vm-guest-kickoff"'
    );
    expect(vmGuestKickoffProcedureProfile).toContain('"attemptIdPrefix": "vihs-vm-guest-kickoff"');
    expect(vmGuestKickoffProcedureProfile).toContain('"requiresLowerLayerSelfTestGate": true');
    expect(vmGuestKickoffProcedureProfile).toContain('"guestPlatformId": "virtualbox-ubuntu-24.04.4-desktop"');
    expect(vmGuestKickoffProcedureProfile).toContain(
      '"installedExtensionId": "svelderrainruiz.vi-history-suite"'
    );
    expect(vmGuestPreparationProcedureProfile).toContain(
      '"procedureId": "vi-history-suite.virtualbox-vm-guest-preparation"'
    );
    expect(vmGuestPreparationProcedureProfile).toContain(
      '"procedureKind": "virtualbox-vm-guest-preparation"'
    );
    expect(vmGuestPreparationProcedureProfile).toContain('"attemptIdPrefix": "vihs-vm-guest-preparation"');
    expect(vmGuestPreparationProcedureProfile).toContain('"extensionMarketplaceItemName": "svelderrainruiz.vi-history-suite"');
    expect(vmGuestPreparationProcedureProfile).toContain('"codeInstallChannel": "snap-classic"');
    expect(vmGuestReadyFromZeroProcedureProfile).toContain(
      '"procedureId": "vi-history-suite.virtualbox-vm-guest-ready-from-zero"'
    );
    expect(vmGuestReadyFromZeroProcedureProfile).toContain(
      '"procedureKind": "virtualbox-vm-guest-ready-from-zero"'
    );
    expect(vmGuestReadyFromZeroProcedureProfile).toContain('"attemptIdPrefix": "vihs-vm-guest-ready-from-zero"');
    expect(vmGuestReadyFromZeroProcedureProfile).toContain(
      '"kickoffProcedureProfilePath": "procedures/vi-history-suite/virtualbox-vm-guest-kickoff.procedure-profile.json"'
    );
    expect(vmGuestReadyFromZeroProcedureProfile).toContain(
      '"preparationProcedureProfilePath": "procedures/vi-history-suite/virtualbox-vm-guest-preparation.procedure-profile.json"'
    );
    expect(vmGuestReadyFromZeroProcedureProfile).toContain('"surfaceReadyTimeoutMs": 15000');
    expect(vmGuestReadyFromZeroProcedureProfile).toContain('"heartbeatStaleAfterMs": 5000');

    for (const reqId of [
      'MPRR-REQ-001',
      'MPRR-REQ-002',
      'MPRR-REQ-003',
      'MPRR-REQ-004',
      'MPRR-REQ-005',
      'MPRR-REQ-006',
      'MPRR-REQ-007',
      'MPRR-REQ-008',
      'MPRR-REQ-009',
      'MPRR-REQ-010',
      'MPRR-REQ-011',
      'MPRR-REQ-012',
      'MPRR-REQ-013',
      'MPRR-REQ-014',
      'MPRR-REQ-015',
      'MPRR-REQ-016',
      'MPRR-REQ-017',
      'MPRR-REQ-018',
      'MPRR-REQ-019',
      'MPRR-REQ-020',
      'MPRR-REQ-021',
      'MPRR-REQ-022',
      'MPRR-REQ-023',
      'MPRR-REQ-024',
      'MPRR-REQ-025',
      'MPRR-REQ-026',
      'MPRR-REQ-027',
      'MPRR-REQ-028',
      'MPRR-REQ-029',
      'MPRR-REQ-030',
      'MPRR-REQ-031',
      'MPRR-REQ-032',
      'MPRR-REQ-033',
      'MPRR-REQ-034',
      'MPRR-REQ-035',
      'MPRR-REQ-036',
      'MPRR-REQ-037',
      'MPRR-REQ-038',
      'MPRR-REQ-039',
      'MPRR-REQ-040',
      'MPRR-REQ-041',
      'MPRR-REQ-042',
      'MPRR-REQ-043',
      'MPRR-REQ-044',
      'MPRR-REQ-045',
      'MPRR-REQ-046',
      'MPRR-REQ-047',
      'MPRR-REQ-048',
      'MPRR-REQ-049',
      'MPRR-REQ-050',
      'MPRR-REQ-051',
      'MPRR-REQ-052',
      'MPRR-REQ-053',
      'MPRR-REQ-054',
      'MPRR-REQ-055',
      'MPRR-REQ-056',
      'MPRR-REQ-057',
      'MPRR-REQ-058',
      'MPRR-REQ-059',
      'MPRR-REQ-060',
      'MPRR-REQ-061',
      'MPRR-REQ-062',
      'MPRR-REQ-063',
      'MPRR-REQ-064',
      'MPRR-REQ-065',
      'MPRR-REQ-066',
      'MPRR-REQ-067',
      'MPRR-REQ-068',
      'MPRR-REQ-069',
      'MPRR-REQ-070',
      'MPRR-REQ-071',
      'MPRR-REQ-072',
      'MPRR-REQ-073',
      'MPRR-REQ-074',
      'MPRR-REQ-075',
      'MPRR-REQ-076',
      'MPRR-REQ-077',
      'MPRR-REQ-078',
      'MPRR-REQ-079',
      'MPRR-REQ-080',
      'MPRR-REQ-081',
      'MPRR-REQ-082',
      'MPRR-REQ-083',
      'MPRR-REQ-084',
      'MPRR-REQ-085',
      'MPRR-REQ-086',
      'MPRR-REQ-087',
      'MPRR-REQ-088',
      'MPRR-REQ-089',
      'MPRR-REQ-090',
      'MPRR-REQ-091',
      'MPRR-REQ-092',
      'MPRR-REQ-093',
      'MPRR-REQ-094',
      'MPRR-REQ-095',
      'MPRR-REQ-096',
      'MPRR-REQ-097',
      'MPRR-REQ-098',
      'MPRR-REQ-099',
      'MPRR-REQ-100',
      'MPRR-REQ-101',
      'MPRR-REQ-102',
      'MPRR-REQ-103',
      'MPRR-REQ-104',
      'MPRR-REQ-105',
      'MPRR-REQ-106',
      'MPRR-REQ-107',
      'MPRR-REQ-108',
      'MPRR-REQ-109',
      'MPRR-REQ-110',
      'MPRR-REQ-111',
      'MPRR-REQ-112',
      'MPRR-REQ-113',
      'MPRR-REQ-114',
      'MPRR-REQ-121',
      'MPRR-REQ-122',
      'MPRR-REQ-123',
      'MPRR-REQ-124',
      'MPRR-REQ-125',
      'MPRR-REQ-126',
      'MPRR-REQ-127',
      'MPRR-REQ-128',
      'MPRR-REQ-129',
      'MPRR-REQ-130',
      'MPRR-REQ-131',
      'MPRR-REQ-132',
      'MPRR-REQ-133',
      'MPRR-REQ-134',
      'MPRR-REQ-135',
      'MPRR-REQ-136',
      'MPRR-REQ-137',
      'MPRR-REQ-138',
      'MPRR-REQ-139',
      'MPRR-REQ-140',
      'MPRR-REQ-141',
      'MPRR-REQ-142',
      'MPRR-REQ-143',
      'MPRR-REQ-144',
      'MPRR-REQ-145',
      'MPRR-REQ-146',
      'MPRR-REQ-147',
      'MPRR-REQ-148',
      'MPRR-REQ-149',
      'MPRR-REQ-150',
      'MPRR-REQ-151',
      'MPRR-REQ-152',
      'MPRR-REQ-153',
      'MPRR-REQ-154',
      'MPRR-REQ-155',
      'MPRR-REQ-156',
      'MPRR-REQ-157',
      'MPRR-REQ-158',
      'MPRR-REQ-159',
      'MPRR-REQ-160',
      'MPRR-REQ-161',
      'MPRR-REQ-162',
      'MPRR-REQ-163',
      'MPRR-REQ-164',
      'MPRR-REQ-165',
      'MPRR-REQ-166',
      'MPRR-REQ-167',
      'MPRR-REQ-168',
      'MPRR-REQ-169',
      'MPRR-REQ-170',
      'MPRR-REQ-171',
      'MPRR-REQ-172',
      'MPRR-REQ-173',
      'MPRR-REQ-174',
      'MPRR-REQ-175',
      'MPRR-REQ-176',
      'MPRR-REQ-177',
      'MPRR-REQ-178',
      'MPRR-REQ-179',
      'MPRR-REQ-180',
      'MPRR-REQ-181',
      'MPRR-REQ-182',
      'MPRR-REQ-183',
      'MPRR-REQ-184'
    ]) {
      expect(srs).toContain(reqId);
      expect(rtm).toContain(reqId);
    }
    expect(normalizeWhitespace(srs)).toContain('replay-compatible keyboard transitions only');
    expect(normalizeWhitespace(srs)).toContain('combined lane authority outcome');
    expect(normalizeWhitespace(srs)).toContain('Windows-first zero-copy rolling-block feature');
    expect(normalizeWhitespace(srs)).toContain('three logical time blocks');
    expect(normalizeWhitespace(srs)).toContain('`CRC32C`-protected block completion');
    expect(normalizeWhitespace(srs)).toContain('persisted-range index');
    expect(normalizeWhitespace(srs)).toContain('successor experimental mode');
    expect(normalizeWhitespace(srs)).toContain('authoritative core plus diagnostic overlays');
    expect(normalizeWhitespace(srs)).toContain('paired sealed successor short and long segments');
    expect(normalizeWhitespace(srs)).toContain('packet timestamp as the primary external lookup key');
    expect(normalizeWhitespace(srs)).toContain('frame-start payload capability as a general successor feature');
    expect(normalizeWhitespace(srs)).toContain('authoritative detailed user-event records in successor frame-end payload');
    expect(normalizeWhitespace(srs)).toContain('authoritative payload-size field in the successor long-packet header');
    expect(normalizeWhitespace(srs)).toContain('`1 Hz`');
    expect(normalizeWhitespace(srs)).toContain('Windows-host CPU and RAM plus governed active capture-volume');
    expect(normalizeWhitespace(srs)).toContain('fresh` versus `carried-forward');
    expect(normalizeWhitespace(srs)).toContain('stay separate from the sealed segment publication authority');
    expect(normalizeWhitespace(srs)).toContain('first 4-phase writer or reader handshake');
    expect(normalizeWhitespace(srs)).toContain('resolve a packet timestamp to one published-readable paired segment');
    expect(normalizeWhitespace(srs)).toContain('cross-check that image against one screenshot fallback proof retained once per sealed segment');
    expect(normalizeWhitespace(srs)).toContain('explicit-opt-in shadow path on the public `virtualbox-vm-guest-ready-from-zero` lane');
    expect(normalizeWhitespace(srs)).toContain('advisory agent or operator assistance');
    expect(normalizeWhitespace(srs)).toContain('current governed capture floor as authoritative');
    expect(normalizeWhitespace(srs)).toContain('actual successor runtime only on the governed self-test surface');
    expect(normalizeWhitespace(srs)).toContain('reader acknowledgement or read-position receipts');
    expect(normalizeWhitespace(srs)).toContain('sealed-only Windows-workstation review consumer');
    expect(normalizeWhitespace(srs)).toContain('operator-selected packet timestamp');
    expect(normalizeWhitespace(srs)).toContain('Windows-local review shell');
    expect(normalizeWhitespace(srs)).toContain('synchronize benchmark graph navigation');
    expect(normalizeWhitespace(srs)).toContain('live-tail dashboard package');
    expect(normalizeWhitespace(srs)).toContain('fail closed if that measured lag exceeds `10` seconds');

    for (const testId of [
      'TEST-DOC-001',
      'TEST-UNIT-001',
      'TEST-UNIT-002',
      'TEST-UNIT-003',
      'TEST-UNIT-004',
      'TEST-UNIT-005',
      'TEST-UNIT-006',
      'TEST-UNIT-007',
      'TEST-UNIT-008',
      'TEST-UNIT-009',
      'TEST-UNIT-010',
      'TEST-UNIT-011',
      'TEST-UNIT-012',
      'TEST-UNIT-013',
      'TEST-UNIT-014',
      'TEST-UNIT-015',
      'TEST-UNIT-016',
      'TEST-UNIT-017',
      'TEST-UNIT-018',
      'TEST-UNIT-019',
      'TEST-UNIT-020',
      'TEST-UNIT-021',
      'TEST-UNIT-022',
      'TEST-UNIT-023',
      'TEST-UNIT-024',
      'TEST-UNIT-025',
      'TEST-UNIT-026',
      'TEST-UNIT-027',
      'TEST-UNIT-028',
      'TEST-UNIT-029',
      'TEST-UNIT-030',
      'TEST-UNIT-031',
      'TEST-UNIT-032',
      'TEST-UNIT-033',
      'TEST-UNIT-034',
      'TEST-UNIT-035',
      'TEST-UNIT-036',
      'TEST-UNIT-037',
      'TEST-UNIT-038',
      'TEST-UNIT-039',
      'TEST-UNIT-040',
      'TEST-UNIT-041',
      'TEST-UNIT-042',
      'TEST-UNIT-043',
      'TEST-UNIT-044',
      'TEST-UNIT-045',
      'TEST-UNIT-046',
      'TEST-UNIT-047',
      'TEST-UNIT-048',
      'TEST-UNIT-049',
      'TEST-UNIT-050',
      'TEST-UNIT-051',
      'TEST-UNIT-052',
      'TEST-UNIT-053',
      'TEST-UNIT-054',
      'TEST-UNIT-055',
      'TEST-UNIT-056',
      'TEST-UNIT-057',
      'TEST-UNIT-058',
      'TEST-UNIT-059',
      'TEST-UNIT-060',
      'TEST-UNIT-061',
      'TEST-UNIT-062',
      'TEST-UNIT-063',
      'TEST-UNIT-064',
      'TEST-UNIT-065',
      'TEST-UNIT-066',
      'TEST-UNIT-067',
      'TEST-UNIT-068',
      'TEST-UNIT-069',
      'TEST-UNIT-070',
      'TEST-UNIT-071',
      'TEST-UNIT-072',
      'TEST-UNIT-073',
      'TEST-UNIT-074',
      'TEST-UNIT-075',
      'TEST-UNIT-076',
      'TEST-UNIT-077',
      'TEST-UNIT-078',
      'TEST-UNIT-079',
      'TEST-UNIT-080',
      'TEST-UNIT-081',
      'TEST-UNIT-082',
      'TEST-UNIT-083',
      'TEST-UNIT-084',
      'TEST-UNIT-085',
      'TEST-UNIT-086',
      'TEST-UNIT-087',
      'TEST-UNIT-088',
      'TEST-UNIT-089',
      'TEST-UNIT-090',
      'TEST-UNIT-091',
      'TEST-UNIT-092',
      'TEST-UNIT-093',
      'TEST-UNIT-094',
      'TEST-UNIT-095',
      'TEST-INTEG-001',
      'TEST-INTEG-002'
    ]) {
      expect(testPlan).toContain(testId);
    }

    expect(testPlan).toContain('reviewCaptureTransportWriterDotnet.test.ts');
    expect(testPlan).toContain('runReviewCaptureDualPacketTransportContractScript.test.ts');
    expect(testPlan).toContain('runReviewCaptureDualPacketBufferingPolicyScript.test.ts');
    expect(testPlan).toContain('runReviewCaptureDualPacketTimingAuthorityContractScript.test.ts');
    expect(testPlan).toContain('runReviewCaptureDualPacketTriggerHandshakeContractScript.test.ts');
    expect(testPlan).toContain('runReviewCaptureDualPacketOperatorControlContractScript.test.ts');
    expect(testPlan).toContain('runReviewCaptureDualPacketPostSealConsolidationScript.test.ts');
    expect(testPlan).toContain('reviewCaptureWindowsZeroCopyLiveLongPressure.test.ts');
    expect(testPlan).toContain('runReviewCaptureDualPacketFailClosedGateScript.test.ts');
    expect(testPlan).toContain('runReviewCaptureWindowsZeroCopyShortRingScript.test.ts');
    expect(testPlan).toContain('reviewCaptureWindowsZeroCopyShortRingDotnet.test.ts');
    expect(testPlan).toContain('reviewCaptureWindowsZeroCopyBlockLifecycle.test.ts');
    expect(testPlan).toContain('reviewCaptureWindowsZeroCopyOverlap.test.ts');
    expect(testPlan).toContain('reviewCaptureWindowsZeroCopyEventWindowClassifier.test.ts');
    expect(testPlan).toContain('vmAttemptOperatorEventRecorderScripts.test.ts');
    expect(testPlan).toContain('runReviewCaptureWindowsZeroCopyPressureProfilesScript.test.ts');
    expect(testPlan).toContain('reviewCaptureWindowsZeroCopyPersistenceJournal.test.ts');
    expect(testPlan).toContain('runReviewCaptureWindowsZeroCopyFailClosedGateScript.test.ts');
    expect(testPlan).toContain('runReviewCaptureWindowsZeroCopyPacketHarnessContractScript.test.ts');
    expect(testPlan).toContain('runReviewCaptureWindowsZeroCopyPacketHarnessGeneratorScript.test.ts');
    expect(testPlan).toContain('runReviewCaptureWindowsZeroCopyPacketHarnessPlaybackCorpusScript.test.ts');
    expect(testPlan).toContain('runReviewCaptureWindowsZeroCopyPacketHarnessRateProfilesScript.test.ts');
    expect(testPlan).toContain('runReviewCaptureWindowsZeroCopyRingConsumesHarnessScript.test.ts');
    expect(testPlan).not.toContain('reviewCaptureWindowsZeroCopyRingContract.test.ts');
    expect(testPlan).not.toContain('reviewCaptureWindowsZeroCopyTopology.test.ts');
    expect(testPlan).not.toContain('reviewCaptureWindowsZeroCopyPinAndWarmup.test.ts');
    expect(testPlan).not.toContain('reviewCaptureWindowsZeroCopyCrashRecovery.test.ts');
    expect(testPlan).toContain('reviewCaptureWindowsZeroCopyArtifactIndex.test.ts');
    expect(testPlan).toContain('reviewCaptureWindowsZeroCopyDualPacketBridge.test.ts');
    expect(testPlan).not.toContain('reviewCaptureWindowsZeroCopyMigrationBoundary.test.ts');
    expect(testPlan).toContain('reviewCaptureTransportWriterReliabilityDotnet.test.ts');
    expect(testPlan).toContain('reviewCaptureTransportReaderDotnet.test.ts');
    expect(testPlan).toContain('vmAttemptReviewCaptureScripts.test.ts');
    expect(testPlan).toContain('runInstalledRuntimeVirtualBoxVmBootstrapScript.test.ts');
    expect(testPlan).toContain('reviewCaptureEngineDotnet.test.ts');
    expect(testPlan).toContain('startReviewCaptureWindowsHostStopwatchSurfaceScript.test.ts');
    expect(testPlan).toContain('runReviewCaptureWindowsHostStopwatchBenchmark.test.ts');
    expect(testPlan).toContain('startReviewCaptureSelfTestSurfaceScript.test.ts');
    expect(testPlan).toContain('reviewCaptureSelfTestGroundTruthLedgerContract.test.ts');
    expect(testPlan).toContain('runReviewCaptureSelfTestTransportConformanceScript.test.ts');
    expect(testPlan).toContain('reviewCaptureSelfTestSurfaceDotnet.test.ts');
    expect(testPlan).toContain('reviewCaptureTransportSealResilienceDotnet.test.ts');
    expect(testPlan).toContain('reviewCaptureTransportRolloverDotnet.test.ts');
    expect(testPlan).toContain('reviewCaptureTransportWriterSoakDotnet.test.ts');
    expect(testPlan).toContain('reviewCaptureTransportReplayTimelineDotnet.test.ts');
    expect(testPlan).toContain('runSyntheticVmReplayProofScript.test.ts');
    expect(testPlan).toContain('runVirtualBoxVmReplayBridgeScript.test.ts');
    expect(testPlan).toContain('runHostGovernedReplayControllerScript.test.ts');
    expect(testPlan).toContain('runVirtualBoxGuestReplayAdapterScript.test.ts');
    expect(testPlan).toContain('runWindowsHostPrimaryMonitorReplayActuatorScript.test.ts');
    expect(testPlan).toContain('runWindowsHostPrimaryMonitorReplayAttemptScript.test.ts');
    expect(testPlan).toContain('loadFixtureProfileScript.test.ts');
    expect(testPlan).toContain('loadProcedureProfileScript.test.ts');
    expect(testPlan).toContain('runProcedureLaneScript.test.ts');
    expect(testPlan).toContain('runWindowsHostCaptureProcedureLaneScript.test.ts');
    expect(testPlan).toContain('runVirtualBoxVmGuestKickoffProcedureLaneScript.test.ts');
    expect(testPlan).toContain('runVirtualBoxVmGuestPreparationProcedureLaneScript.test.ts');
    expect(testPlan).toContain('runVirtualBoxVmGuestReadyFromZeroProcedureLaneScript.test.ts');
    expect(testPlan).toContain('vmOperatorControlStateScript.test.ts');
    expect(testPlan).toContain('startVmAttemptOperatorControlSurfaceScript.test.ts');
    expect(testPlan).toContain('reviewCaptureVmOperatorControlSurfaceDotnet.test.ts');
    expect(testPlan).toContain('runVirtualBoxVmGuestReadyFromZeroOperatorControlReadyGateScript.test.ts');
    expect(testPlan).toContain('runVirtualBoxVmGuestReadyFromZeroOperatorControlCrashReceiptScript.test.ts');
    expect(testPlan).toContain('runVirtualBoxVmGuestReadyFromZeroOperatorControlHeartbeatScript.test.ts');
    expect(testPlan).toContain('runZeroLineageStartupWatchdogScript.test.ts');
    expect(testPlan).toContain('zeroLineageStalledKickoffProof.test.ts');
    expect(testPlan).toContain('runVirtualBoxVmGuestCaptureProcedureLaneScript.test.ts');
    expect(testPlan).toContain('runVirtualBoxVmGuestReadyProbeScript.test.ts');
    expect(testPlan).toContain('vmAttemptOperatorEventRecorderScripts.test.ts');
    expect(testPlan).toContain('reviewCaptureTransportOperatorEventRecorderDotnet.test.ts');
    expect(testPlan).toContain('runVirtualBoxVmGuestPreparationDependencyContractScript.test.ts');
    expect(testPlan).toContain('runVirtualBoxVmGuestPreparationDesktopFallbackScript.test.ts');
    expect(testPlan).toContain('runVirtualBoxVmGuestPreparationRepoTargetScript.test.ts');
    expect(testPlan).toContain('runVirtualBoxVmGuestPreparationRightClickProofScript.test.ts');
    expect(testPlan).toContain('runVirtualBoxVmGuestPreparationDockerReadinessScript.test.ts');
    expect(testPlan).toContain('runVirtualBoxVmGuestPreparationPrivilegedHelperScript.test.ts');
    expect(testPlan).toContain('runVirtualBoxVmGuestPreparationAutomationStopScript.test.ts');
    expect(normalizedTestPlan).toContain('fiducial');
    expect(normalizedTestPlan).toContain('ground-truth ledger');
    expect(normalizedTestPlan).toContain('ground-truth-ledger.json');
    expect(normalizedTestPlan).toContain('short-packet timing slots');
    expect(normalizedTestPlan).toContain('jitter and skew metrics');
    expect(normalizedTestPlan).toContain('short-packet TDMS artifact');
    expect(normalizedTestPlan).toContain('timing-authority process');
    expect(normalizedTestPlan).toContain('ready-for-trigger');
    expect(normalizedTestPlan).toContain('consolidated TDMS artifact');
    expect(normalizedTestPlan).toContain('Windows-first zero-copy design');
    expect(normalizedTestPlan).toContain('CreateFileMapping');
    expect(normalizedTestPlan).toContain('three logical `45-second` time blocks');
    expect(normalizedTestPlan).toContain('`CRC32C`-protected block completion');
    expect(normalizedTestPlan).toContain('event-window journal');
    expect(normalizedTestPlan).toContain('persisted-range index');
    expect(normalizedTestPlan).toContain('packet-harness CLI');
    expect(testPlan).toContain('runReviewCaptureWindowsZeroCopyPacketHarnessContractScript.test.ts');
    expect(testPlan).toContain('runReviewCaptureWindowsZeroCopyPacketHarnessGeneratorScript.test.ts');
    expect(testPlan).toContain('runReviewCaptureWindowsZeroCopyPacketHarnessPlaybackCorpusScript.test.ts');
    expect(testPlan).toContain('runReviewCaptureWindowsZeroCopyPacketHarnessRateProfilesScript.test.ts');
    expect(testPlan).toContain('runReviewCaptureWindowsZeroCopyPacketHarnessRealEStorageProfilesScript.test.ts');
    expect(testPlan).toContain('loadSuccessorFeedbackSchemaProfileScript.test.ts');
    expect(testPlan).toContain('runReviewCaptureSuccessorSchemaContractScript.test.ts');
    expect(testPlan).toContain('loadSuccessorFeedbackPairedSealedSegmentProfileScript.test.ts');
    expect(testPlan).toContain('runReviewCaptureSuccessorPairedSealedSegmentContractScript.test.ts');
    expect(testPlan).toContain('loadSuccessorFeedbackPacketFamiliesProfileScript.test.ts');
    expect(testPlan).toContain('runReviewCaptureSuccessorPacketFamiliesContractScript.test.ts');
    expect(testPlan).toContain('loadSuccessorFeedbackBenchmarkOverlayRetentionProfileScript.test.ts');
    expect(testPlan).toContain('runReviewCaptureSuccessorBenchmarkOverlayRetentionContractScript.test.ts');
    expect(testPlan).toContain('loadSuccessorFeedbackSealedPublicationHandshakeProfileScript.test.ts');
    expect(testPlan).toContain('runReviewCaptureSuccessorSealedPublicationHandshakeContractScript.test.ts');
    expect(testPlan).toContain('loadSuccessorFeedbackAgentFeedbackReaderProofProfileScript.test.ts');
    expect(testPlan).toContain('runReviewCaptureSuccessorAgentFeedbackReaderProofScript.test.ts');
    expect(testPlan).toContain('loadSuccessorRuntimeSelfTestWriterProfileScript.test.ts');
    expect(testPlan).toContain('runReviewCaptureSuccessorRuntimeWriterFoundationScript.test.ts');
    expect(testPlan).toContain('runReviewCaptureSuccessorRuntimePacketFamilyEmissionScript.test.ts');
    expect(testPlan).toContain('runReviewCaptureSuccessorRuntimeRetentionEvictionScript.test.ts');
    expect(testPlan).toContain('runReviewCaptureSuccessorRuntimeHandshakeReaderReceiptsScript.test.ts');
    expect(testPlan).toContain('runReviewCaptureSuccessorRuntimePacketDerivedImageReaderScript.test.ts');
    expect(testPlan).toContain('runReviewCaptureSuccessorRuntimeSelfTestProofScript.test.ts');
    expect(normalizedTestPlan).toContain('prerecorded playback corpora');
    expect(normalizedTestPlan).toContain('asymmetric-short-vs-long');
    expect(normalizedTestPlan).toContain('real-E-near-full');
    expect(normalizedTestPlan).toContain('real-E-full');
    expect(normalizedTestPlan).toContain('100 GB');
    expect(normalizedTestPlan).toContain('150 MB/s');
    expect(normalizedTestPlan).toContain('failureErrorCode');
    expect(normalizedTestPlan).toContain('reserve-file');
    expect(normalizedTestPlan).toContain('desktop-replay');
    expect(normalizedTestPlan).toContain('labview-icon-editor');
    expect(normalizedTestPlan).toContain('docker-provider-unavailable');
    expect(normalizedTestPlan).toContain('successor experimental mode');
    expect(normalizedTestPlan).toContain('explicit-opt-in');
    expect(normalizedTestPlan).toContain('paired sealed short and long segments');
    expect(normalizedTestPlan).toContain('sealed-only first consumption');
    expect(normalizedTestPlan).toContain('packet timestamp as the primary external lookup key');
    expect(normalizedTestPlan).toContain('frame-start general payload capability');
    expect(normalizedTestPlan).toContain('in-band synchronization-pattern placement');
    expect(normalizedTestPlan).toContain('packet-derived image');
    expect(normalizedTestPlan).toContain('payload-size field');
    expect(normalizedTestPlan).toContain('fresh` versus `carried-forward');
    expect(normalizedTestPlan).toContain('storage-budget-based');
    expect(normalizedTestPlan).toContain('time-based');
    expect(normalizedTestPlan).toContain('published-readable');
    expect(normalizedTestPlan).toContain('acknowledgement or read-position evidence');
    expect(normalizedTestPlan).toContain('same-segment screenshot fallback proof');
    expect(normalizedTestPlan).toContain('10-second sealed feedback target');
    expect(normalizedTestPlan).toContain('actual successor runtime');
    expect(normalizedTestPlan).toContain('governed self-test surface');
    expect(normalizedTestPlan).toContain('reader acknowledgement or read-position receipts');
    expect(normalizedTestPlan).toContain('fails closed above the governed `10-second` budget');
    expect(normalizedTestPlan).toContain('five-second countdown');
    expect(normalizedTestPlan).toContain('emergency abort');
    expect(testPlan).toContain('separate packet-structure ADR');
    expect(testPlan).toContain('capture-bus.jsonl');
    expect(testPlan).toContain('reader replay projection');
    expect(testPlan).toContain('E:\\MPRR\\review-capture-self-test-surface\\surface-metadata.json');
    expect(normalizedTestPlan).toContain('fail-closed gate proof');
    expect(testPlan).toContain('ADR-0002');
    expect(testPlan).toContain('ADR-0003');
    expect(testPlan).toContain('ADR-0010');
    expect(testPlan).toContain('ADR-0011');
    expect(testPlan).toContain('ADR-0012');
    expect(testPlan).toContain('ADR-0013');
    expect(testPlan).toContain('ADR-0014');
    expect(testPlan).toContain('ADR-0015');
    expect(testPlan).toContain('ADR-0016');
    expect(testPlan).toContain('ADR-0017');
    expect(testPlan).toContain('ADR-0018');
    expect(testPlan).toContain('ADR-0019');
    expect(testPlan).toContain('ADR-0020');
    expect(testPlan).toContain('ADR-0021');
    expect(testPlan).toContain('ADR-0022');
    expect(testPlan).toContain('ADR-0023');
    expect(testPlan).toContain('ADR-0024');
    expect(testPlan).toContain('ADR-0025');
    expect(testPlan).toContain('ADR-0026');
    expect(testPlan).toContain('ADR-0027');
    expect(testPlan).toContain('ADR-0029');
    expect(testPlan).toContain('ADR-0030');
    expect(testPlan).toContain('ADR-0031');
    expect(testPlan).toContain('ADR-0032');
    expect(testPlan).toContain('ADR-0033');
    expect(testPlan).toContain('ADR-0034');
    expect(testPlan).toContain('ADR-0035');
    expect(testPlan).toContain('ADR-0036');
    expect(testPlan).toContain('ADR-0037');
    expect(testPlan).toContain('ADR-0038');
    expect(testPlan).toContain('ADR-0039');
    expect(testPlan).toContain('ADR-0040');
    expect(testPlan).toContain('ADR-0041');
    expect(testPlan).toContain('ADR-0042');
    expect(testPlan).toContain('ADR-0043');
    expect(testPlan).toContain('TEST-UNIT-081');
    expect(testPlan).toContain('TEST-UNIT-083');
    expect(testPlan).toContain('TEST-UNIT-084');
    expect(testPlan).toContain('TEST-UNIT-085');
    expect(testPlan).toContain('TEST-UNIT-086');
    expect(testPlan).toContain('TEST-UNIT-087');
    expect(testPlan).toContain('TEST-UNIT-088');
    expect(testPlan).toContain('TEST-UNIT-089');
    expect(testPlan).toContain('TEST-UNIT-090');
    expect(testPlan).toContain('TEST-UNIT-091');
    expect(testPlan).toContain('TEST-UNIT-092');
    expect(testPlan).toContain('TEST-UNIT-093');
    expect(testPlan).toContain('TEST-UNIT-094');
    expect(testPlan).toContain('TEST-UNIT-095');
    expect(testPlan).toContain('TEST-UNIT-096');
    expect(testPlan).toContain('TEST-UNIT-097');
    expect(testPlan).toContain('TEST-UNIT-098');
    expect(testPlan).toContain('TEST-UNIT-099');
    expect(testPlan).toContain('TEST-UNIT-100');
    expect(testPlan).toContain('TEST-UNIT-101');
    expect(testPlan).toContain('TEST-UNIT-102');
    expect(testPlan).toContain('TEST-UNIT-103');
    expect(testPlan).toContain('TEST-UNIT-104');
    expect(testPlan).toContain('TEST-UNIT-105');
    expect(testPlan).toContain('TEST-UNIT-106');
    expect(testPlan).toContain('TEST-UNIT-107');
    expect(testPlan).toContain('TEST-UNIT-108');
    expect(testPlan).toContain('TEST-UNIT-109');
    expect(testPlan).toContain('TEST-UNIT-110');
    expect(testPlan).toContain('TEST-UNIT-111');
    expect(testPlan).toContain('TEST-UNIT-112');
    expect(testPlan).toContain('TEST-UNIT-113');
    expect(testPlan).toContain('TEST-UNIT-114');
    expect(testPlan).toContain('TEST-UNIT-115');
    expect(testPlan).toContain('TEST-UNIT-116');
    expect(testPlan).toContain('TEST-UNIT-117');
    expect(testPlan).toContain('TEST-UNIT-118');
    expect(testPlan).toContain('TEST-UNIT-119');
    expect(testPlan).toContain('TEST-UNIT-120');
    expect(testPlan).toContain('TEST-UNIT-121');
    expect(testPlan).toContain('TEST-UNIT-122');
    expect(testPlan).toContain('TEST-UNIT-123');
    expect(testPlan).toContain('TEST-UNIT-124');
    expect(testPlan).toContain('TEST-UNIT-125');
    expect(testPlan).toContain('TEST-UNIT-126');
    expect(testPlan).toContain('TEST-UNIT-127');
    expect(testPlan).toContain('TEST-UNIT-128');
    expect(testPlan).toContain('TEST-UNIT-129');
    expect(testPlan).toContain('TEST-UNIT-130');
    expect(testPlan).toContain('TEST-UNIT-131');
    expect(testPlan).toContain('TEST-UNIT-132');
    expect(testPlan).toContain('TEST-UNIT-133');
    expect(testPlan).toContain('TEST-UNIT-134');
    expect(testPlan).toContain('TEST-UNIT-135');
    expect(testPlan).toContain('TEST-UNIT-136');
    expect(testPlan).toContain('TEST-UNIT-137');
    expect(testPlan).toContain('TEST-UNIT-138');
    expect(testPlan).toContain('TEST-UNIT-139');
    expect(testPlan).toContain('TEST-UNIT-140');
    expect(testPlan).toContain('TEST-UNIT-141');
    expect(testPlan).toContain('TEST-UNIT-142');
    expect(testPlan).toContain('TEST-UNIT-143');
    expect(testPlan).toContain('TEST-UNIT-144');
    expect(testPlan).toContain('TEST-UNIT-145');
    expect(normalizeWhitespace(srs)).toContain('one `1.10` capacity safety factor over that horizon');
    expect(normalizeWhitespace(srs)).toContain('one machine-readable shared contract fixture');
    expect(testPlan).toContain('TEST-UNIT-076');
    expect(testPlan).toContain('TEST-UNIT-077');
    expect(testPlan).toContain('machine-readable');
    expect(testPlan).toContain('fixture profile');
    expect(testPlan).toContain('fixture-profile lineage');
    expect(testPlan).toContain('procedure-lane receipt');
    expect(testPlan).toContain('phase-specific procedure-lane receipts');
    expect(testPlan).toContain('operator-event recorder');
    expect(testPlan).toContain('capture-start');
    expect(testPlan).toContain('capture-stop');
    expect(testPlan).toContain('Code Integrity');
    expect(testPlan).toContain('calibration-oracle');
    expect(testPlan).toContain('independent-witness');
    expect(testPlan).toContain('shared-folder boundary');
    expect(testPlan).toContain('guest tool commands');
    expect(testPlan).toContain('Windows host primary-monitor planning sink');
    expect(testPlan).toContain('Windows host primary-monitor actuator');
    expect(testPlan).toContain('attempt-scoped Windows host replay runner');
    expect(testPlan).toContain('explicit non-primary target monitor');
    expect(normalizedTestPlan).toContain('source-monitor and target-monitor facts');
    expect(testPlan).toContain('Task Manager');
    expect(testPlan).toContain('agent instructions');
    expect(testPlan).toContain('canonical laptop/');
    expect(testPlan).toContain('E:\\MPRR\\review-capture-self-test-surface\\packet-harness-storage-pressure');
    expect(testPlan).toContain('default merge request evidence template');
    expect(testPlan).toContain('merged feature');
    expect(testPlan).toContain('VirtualBox VM profile');
    expect(testPlan).toContain('GitLab CI as a');
    expect(testPlan).toContain('non-blocking remote signal');
    expect(testPlan).toContain('attempt-id prefix');
    expect(testPlan).toContain('supported `start`/`stop` phases');
    expect(testPlan).toContain('guest-ready receipt');
    expect(testPlan).toContain('guest-ready-receipts');
    expect(testPlan).toContain('guest-kickoff-attempts');
    expect(testPlan).toContain('live progress surface');
    expect(testPlan).toContain('vm-live-progress-state.json');
    expect(testPlan).toContain('poisonedAttemptClassification');
    expect(testPlan).toContain('governed host entrypoint');
    expect(normalizedTestPlan).toContain('last completed stage');
    expect(normalizedTestPlan).toContain('first missing or failed stage');
    expect(normalizedTestPlan).toContain('cleanup outcome');
    expect(testPlan).toContain('startedAt');
    expect(testPlan).toContain('lastAdvancedAt');
    expect(testPlan).toContain('deadlineAt');
    expect(testPlan).toContain('stalledAfterMilliseconds');
    expect(testPlan).toContain('failureClass');
    expect(normalizedTestPlan).toContain('consumed lateness budget');
    expect(testPlan).toContain('watchdog heartbeat');
    expect(testPlan).toContain('bootstrap-shell-succeeded');
    expect(testPlan).toContain('guest-preparation-attempts');
    expect(testPlan).toContain('GRUB proof boundaries');
    expect(testPlan).toContain('Marketplace');
    expect(normalizedTestPlan).toContain('zero-lineage combined ready-from-zero lane');
    expect(testPlan).toContain('destroy-on-non-authoritative');
  });
});
