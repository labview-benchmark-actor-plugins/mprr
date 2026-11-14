using System.Drawing;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json.Nodes;
using System.Text.Json;
using System.Windows.Forms;

LiveProgressOptions options;
try
{
    options = LiveProgressOptions.Parse(args);
}
catch (Exception ex)
{
    Console.Error.WriteLine(ex.Message);
    return;
}

ApplicationConfiguration.Initialize();
NativeMethods.SetProcessDPIAware();
Application.Run(new LiveProgressForm(options));

internal static class NativeMethods
{
    [DllImport("user32.dll")]
    internal static extern bool SetProcessDPIAware();
}

internal sealed class LiveProgressOptions
{
    internal string StatePath { get; set; } = string.Empty;
    internal string SessionReceiptPath { get; set; } = string.Empty;
    internal string ReadyReceiptPath { get; set; } = string.Empty;
    internal string HeartbeatPath { get; set; } = string.Empty;
    internal string CrashReceiptPath { get; set; } = string.Empty;

    internal string WindowTitle { get; set; } = "MPRR Live Progress";

    internal int PollIntervalMilliseconds { get; set; } = 500;

    internal int CloseAfterTerminalSeconds { get; set; } = 15;

    internal static LiveProgressOptions Parse(string[] args)
    {
        var parsed = new LiveProgressOptions();
        for (var index = 0; index < args.Length; index += 1)
        {
            var argument = args[index];
            if (argument is "--state-path")
            {
                parsed.StatePath = RequireValue(argument, args, ref index);
                continue;
            }

            if (argument is "--window-title")
            {
                parsed.WindowTitle = RequireValue(argument, args, ref index);
                continue;
            }

            if (argument is "--session-receipt-path")
            {
                parsed.SessionReceiptPath = RequireValue(argument, args, ref index);
                continue;
            }

            if (argument is "--ready-receipt-path")
            {
                parsed.ReadyReceiptPath = RequireValue(argument, args, ref index);
                continue;
            }

            if (argument is "--heartbeat-path")
            {
                parsed.HeartbeatPath = RequireValue(argument, args, ref index);
                continue;
            }

            if (argument is "--crash-receipt-path")
            {
                parsed.CrashReceiptPath = RequireValue(argument, args, ref index);
                continue;
            }

            if (argument is "--poll-interval-ms")
            {
                parsed.PollIntervalMilliseconds = int.Parse(RequireValue(argument, args, ref index));
                continue;
            }

            if (argument is "--close-after-terminal-seconds")
            {
                parsed.CloseAfterTerminalSeconds = int.Parse(RequireValue(argument, args, ref index));
                continue;
            }

            if (argument is "--help" or "-h")
            {
                throw new InvalidOperationException(
                    "Usage: ReviewCaptureLiveProgressSurface.dll --state-path <path> --session-receipt-path <path> --ready-receipt-path <path> --heartbeat-path <path> --crash-receipt-path <path> [--window-title <title>] [--poll-interval-ms <integer>] [--close-after-terminal-seconds <integer>]");
            }

            throw new InvalidOperationException($"Unknown argument: {argument}");
        }

        if (string.IsNullOrWhiteSpace(parsed.StatePath))
        {
            throw new InvalidOperationException("--state-path is required.");
        }
        if (string.IsNullOrWhiteSpace(parsed.SessionReceiptPath)
            || string.IsNullOrWhiteSpace(parsed.ReadyReceiptPath)
            || string.IsNullOrWhiteSpace(parsed.HeartbeatPath)
            || string.IsNullOrWhiteSpace(parsed.CrashReceiptPath))
        {
            throw new InvalidOperationException(
                "--session-receipt-path, --ready-receipt-path, --heartbeat-path, and --crash-receipt-path are required.");
        }

        return parsed;
    }

    private static string RequireValue(string flag, string[] args, ref int index)
    {
        if (index + 1 >= args.Length || args[index + 1].StartsWith("--", StringComparison.Ordinal))
        {
            throw new InvalidOperationException($"Missing value for {flag}.");
        }

        index += 1;
        return args[index];
    }
}

internal sealed class LiveProgressForm : Form
{
    private readonly LiveProgressOptions options;
    private readonly System.Windows.Forms.Timer timer;
    private readonly Label headerLabel;
    private readonly Label statusLabel;
    private readonly Label summaryLabel;
    private readonly Label operatorActionLabel;
    private readonly ProgressBar progressBar;
    private readonly TextBox stageTextBox;
    private readonly TextBox eventTextBox;
    private readonly Label footerLabel;
    private DateTimeOffset? terminalObservedAt;
    private DateTimeOffset? readyObservedAt;
    private string? lastLoadedHash;
    private LiveProgressState? lastLoadedState;
    private string? lastOverallStatus;
    private bool crashReceiptWritten;
    private bool exitRequested;

    internal LiveProgressForm(LiveProgressOptions options)
    {
        this.options = options;
        timer = new System.Windows.Forms.Timer
        {
            Interval = Math.Max(200, options.PollIntervalMilliseconds)
        };

        Application.ThreadException += (_, eventArgs) =>
            TryWriteCrashReceipt("ui-thread-exception", eventArgs.Exception);
        AppDomain.CurrentDomain.UnhandledException += (_, eventArgs) =>
            TryWriteCrashReceipt(
                "unhandled-exception",
                eventArgs.ExceptionObject as Exception
                ?? new InvalidOperationException(Convert.ToString(eventArgs.ExceptionObject) ?? "unknown-unhandled-exception")
            );

        Text = options.WindowTitle;
        StartPosition = FormStartPosition.Manual;
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = false;
        MinimizeBox = true;
        ShowIcon = false;
        AutoScaleMode = AutoScaleMode.None;
        BackColor = Color.FromArgb(245, 246, 248);
        Font = new Font("Segoe UI", 10f, FontStyle.Regular, GraphicsUnit.Point);
        MinimumSize = new Size(640, 520);

        var workingArea = ResolveTargetWorkingArea();
        var width = Math.Min(760, Math.Max(640, workingArea.Width - 32));
        var height = Math.Min(620, Math.Max(520, workingArea.Height - 32));
        Bounds = new Rectangle(
            workingArea.Right - width - 16,
            workingArea.Top + 16,
            width,
            height);

        var root = new TableLayoutPanel
        {
            Dock = DockStyle.Fill,
            ColumnCount = 1,
            RowCount = 6,
            Padding = new Padding(16),
            BackColor = BackColor
        };
        root.RowStyles.Add(new RowStyle(SizeType.Absolute, 44f));
        root.RowStyles.Add(new RowStyle(SizeType.Absolute, 72f));
        root.RowStyles.Add(new RowStyle(SizeType.Absolute, 54f));
        root.RowStyles.Add(new RowStyle(SizeType.Absolute, 18f));
        root.RowStyles.Add(new RowStyle(SizeType.Percent, 60f));
        root.RowStyles.Add(new RowStyle(SizeType.Percent, 40f));
        Controls.Add(root);

        var headerPanel = new TableLayoutPanel
        {
            Dock = DockStyle.Fill,
            ColumnCount = 2
        };
        headerPanel.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100f));
        headerPanel.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 170f));
        root.Controls.Add(headerPanel, 0, 0);

        headerLabel = new Label
        {
            Dock = DockStyle.Fill,
            Font = new Font("Segoe UI", 16f, FontStyle.Bold, GraphicsUnit.Point),
            ForeColor = Color.FromArgb(27, 28, 31),
            TextAlign = ContentAlignment.MiddleLeft
        };
        headerPanel.Controls.Add(headerLabel, 0, 0);

        statusLabel = new Label
        {
            Dock = DockStyle.Fill,
            Font = new Font("Segoe UI Semibold", 11f, FontStyle.Bold, GraphicsUnit.Point),
            TextAlign = ContentAlignment.MiddleCenter,
            BorderStyle = BorderStyle.FixedSingle,
            BackColor = Color.FromArgb(230, 235, 239)
        };
        headerPanel.Controls.Add(statusLabel, 1, 0);

        var summaryPanel = new TableLayoutPanel
        {
            Dock = DockStyle.Fill,
            ColumnCount = 1,
            RowCount = 2,
            BackColor = Color.White,
            Padding = new Padding(12)
        };
        summaryPanel.RowStyles.Add(new RowStyle(SizeType.Absolute, 26f));
        summaryPanel.RowStyles.Add(new RowStyle(SizeType.Percent, 100f));
        root.Controls.Add(summaryPanel, 0, 1);

        summaryLabel = new Label
        {
            Dock = DockStyle.Fill,
            Font = new Font("Segoe UI", 11f, FontStyle.Regular, GraphicsUnit.Point),
            ForeColor = Color.FromArgb(51, 54, 61),
            TextAlign = ContentAlignment.TopLeft
        };
        summaryPanel.Controls.Add(summaryLabel, 0, 0);

        operatorActionLabel = new Label
        {
            Dock = DockStyle.Fill,
            Font = new Font("Segoe UI Semibold", 10f, FontStyle.Bold, GraphicsUnit.Point),
            ForeColor = Color.FromArgb(29, 32, 36),
            BackColor = Color.FromArgb(255, 244, 204),
            Padding = new Padding(10),
            TextAlign = ContentAlignment.MiddleLeft
        };
        summaryPanel.Controls.Add(operatorActionLabel, 0, 1);

        progressBar = new ProgressBar
        {
            Dock = DockStyle.Fill,
            Style = ProgressBarStyle.Continuous,
            Minimum = 0,
            Maximum = 100
        };
        root.Controls.Add(progressBar, 0, 2);

        footerLabel = new Label
        {
            Dock = DockStyle.Fill,
            Font = new Font("Segoe UI", 8.5f, FontStyle.Regular, GraphicsUnit.Point),
            ForeColor = Color.FromArgb(94, 100, 109),
            TextAlign = ContentAlignment.MiddleLeft
        };
        root.Controls.Add(footerLabel, 0, 3);

        stageTextBox = BuildReadOnlyTextBox();
        root.Controls.Add(stageTextBox, 0, 4);

        eventTextBox = BuildReadOnlyTextBox();
        root.Controls.Add(eventTextBox, 0, 5);

        timer.Tick += (_, _) => RefreshState();
        Shown += (_, _) =>
        {
            EmitReadyReceipt();
            RefreshState();
            timer.Start();
        };
        FormClosed += (_, _) =>
        {
            timer.Stop();
            timer.Dispose();
            if (!exitRequested && !IsTerminal(lastOverallStatus))
            {
                TryWriteCrashReceipt("form-closed", null);
            }
        };
    }

    private static TextBox BuildReadOnlyTextBox()
    {
        return new TextBox
        {
            Dock = DockStyle.Fill,
            Multiline = true,
            ReadOnly = true,
            ScrollBars = ScrollBars.Vertical,
            BorderStyle = BorderStyle.FixedSingle,
            BackColor = Color.White,
            Font = new Font("Consolas", 10f, FontStyle.Regular, GraphicsUnit.Point)
        };
    }

    private static Rectangle ResolveTargetWorkingArea()
    {
        var secondaryScreen = Screen.AllScreens.FirstOrDefault(screen => !screen.Primary);
        return (secondaryScreen ?? Screen.PrimaryScreen ?? Screen.AllScreens[0]).WorkingArea;
    }

    private void EmitReadyReceipt()
    {
        if (readyObservedAt is not null)
        {
            return;
        }

        var state = LoadState();
        var now = DateTimeOffset.UtcNow;
        readyObservedAt = now;
        var payload = new JsonObject
        {
            ["schemaVersion"] = "vm-live-progress-surface-ready-v1",
            ["readyAtUtc"] = now.ToString("O"),
            ["processId"] = Environment.ProcessId,
            ["statePath"] = options.StatePath,
            ["sessionReceiptPath"] = options.SessionReceiptPath,
            ["readyReceiptPath"] = options.ReadyReceiptPath,
            ["heartbeatPath"] = options.HeartbeatPath,
            ["crashReceiptPath"] = options.CrashReceiptPath,
            ["windowTitle"] = options.WindowTitle,
            ["overallStatus"] = state?.OverallStatus ?? "unknown",
            ["currentPhaseId"] = state?.CurrentPhase?.Id ?? "unknown"
        };
        WriteJson(options.ReadyReceiptPath, payload);
        UpdateSessionReceiptStatus("ready", now);
        WriteHeartbeat(state);
    }

    private void WriteHeartbeat(LiveProgressState? state = null)
    {
        if (readyObservedAt is null || crashReceiptWritten)
        {
            return;
        }

        var effectiveState = state ?? LoadState();
        var now = DateTimeOffset.UtcNow;
        var payload = new JsonObject
        {
            ["schemaVersion"] = "vm-live-progress-surface-heartbeat-v1",
            ["lastSeenAliveAtUtc"] = now.ToString("O"),
            ["processId"] = Environment.ProcessId,
            ["statePath"] = options.StatePath,
            ["readyReceiptPath"] = options.ReadyReceiptPath,
            ["overallStatus"] = effectiveState?.OverallStatus ?? "unknown",
            ["currentPhaseId"] = effectiveState?.CurrentPhase?.Id ?? "unknown",
            ["surfacePhase"] = readyObservedAt is null ? "launching" : "ready"
        };
        WriteJson(options.HeartbeatPath, payload);
        UpdateSessionReceiptStatus(IsTerminal(effectiveState?.OverallStatus) ? "terminal" : "running", now);
    }

    private void TryWriteCrashReceipt(string failureClass, Exception? exception)
    {
        if (crashReceiptWritten)
        {
            return;
        }

        crashReceiptWritten = true;
        var state = LoadState();
        var now = DateTimeOffset.UtcNow;
        var payload = new JsonObject
        {
            ["schemaVersion"] = "vm-live-progress-surface-crash-v1",
            ["crashedAtUtc"] = now.ToString("O"),
            ["processId"] = Environment.ProcessId,
            ["statePath"] = options.StatePath,
            ["sessionReceiptPath"] = options.SessionReceiptPath,
            ["readyReceiptPath"] = options.ReadyReceiptPath,
            ["heartbeatPath"] = options.HeartbeatPath,
            ["failureClass"] = failureClass,
            ["surfacePhase"] = readyObservedAt is null ? "pre-ready" : "post-ready",
            ["overallStatus"] = state?.OverallStatus ?? "unknown",
            ["currentPhaseId"] = state?.CurrentPhase?.Id ?? "unknown",
            ["exceptionType"] = exception?.GetType().FullName,
            ["message"] = exception?.Message,
            ["stackTrace"] = exception?.StackTrace
        };
        WriteJson(options.CrashReceiptPath, payload);
        UpdateSessionReceiptStatus("crashed", now);
    }

    private void UpdateSessionReceiptStatus(string status, DateTimeOffset observedAt)
    {
        JsonObject sessionReceipt;
        if (File.Exists(options.SessionReceiptPath))
        {
            var existing = TryReadSharedText(options.SessionReceiptPath);
            sessionReceipt = string.IsNullOrWhiteSpace(existing)
                ? new JsonObject()
                : JsonNode.Parse(existing)?.AsObject() ?? new JsonObject();
        }
        else
        {
            sessionReceipt = new JsonObject();
        }

        sessionReceipt["status"] = status;
        sessionReceipt["processId"] = Environment.ProcessId;
        sessionReceipt["readyReceiptPath"] ??= options.ReadyReceiptPath;
        sessionReceipt["heartbeatPath"] ??= options.HeartbeatPath;
        sessionReceipt["crashReceiptPath"] ??= options.CrashReceiptPath;
        if (readyObservedAt is not null)
        {
            sessionReceipt["readyAtUtc"] = readyObservedAt.Value.ToString("O");
        }

        sessionReceipt["lastObservedAtUtc"] = observedAt.ToString("O");
        if (status == "crashed")
        {
            sessionReceipt["crashedAtUtc"] = observedAt.ToString("O");
        }

        WriteJson(options.SessionReceiptPath, sessionReceipt);
    }

    private LiveProgressState? LoadState()
    {
        if (!File.Exists(options.StatePath))
        {
            return null;
        }

        var json = TryReadSharedText(options.StatePath);
        if (string.IsNullOrWhiteSpace(json))
        {
            return null;
        }

        try
        {
            return JsonSerializer.Deserialize<LiveProgressState>(
                json,
                new JsonSerializerOptions
                {
                    PropertyNameCaseInsensitive = true
                });
        }
        catch (JsonException)
        {
            return null;
        }
    }

    private void RefreshState()
    {
        LiveProgressState? state = null;
        string? payload = null;
        try
        {
            if (File.Exists(options.StatePath))
            {
                payload = File.ReadAllText(options.StatePath);
                if (payload == lastLoadedHash)
                {
                    WriteHeartbeat(lastLoadedState);
                    EvaluateTerminalAutoClose(lastOverallStatus);
                    return;
                }

                lastLoadedHash = payload;
                state = JsonSerializer.Deserialize<LiveProgressState>(
                    payload,
                    new JsonSerializerOptions
                    {
                        PropertyNameCaseInsensitive = true
                    });
                lastLoadedState = state;
            }
        }
        catch (Exception error)
        {
            RenderFallback(
                $"Failed to load progress state at {options.StatePath}",
                $"Read error: {error.Message}",
                Color.FromArgb(191, 64, 64));
            WriteHeartbeat(lastLoadedState);
            return;
        }

        if (state is null)
        {
            RenderFallback(
                "Waiting for progress state",
                $"No retained state available yet at {options.StatePath}",
                Color.FromArgb(70, 92, 122));
            WriteHeartbeat(lastLoadedState);
            return;
        }

        Text = string.IsNullOrWhiteSpace(state.WindowTitle) ? options.WindowTitle : state.WindowTitle;
        headerLabel.Text = BuildHeaderText(state);
        summaryLabel.Text = BuildSummaryText(state);
        operatorActionLabel.Text = BuildOperatorActionText(state);
        operatorActionLabel.BackColor = ResolveOperatorActionColor(state.OperatorAction?.Status);

        var progressValue = ResolveProgressValue(state);
        progressBar.Value = progressValue;
        statusLabel.Text = BuildStatusText(state);
        statusLabel.BackColor = ResolveStatusColor(state.OverallStatus);
        statusLabel.ForeColor = Color.FromArgb(20, 22, 26);

        stageTextBox.Text = BuildStageText(state);
        eventTextBox.Text = BuildEventText(state);
        footerLabel.Text = BuildFooterText(state);
        lastOverallStatus = state.OverallStatus;
        WriteHeartbeat(state);

        EvaluateTerminalAutoClose(state.OverallStatus);
    }

    private void EvaluateTerminalAutoClose(string? overallStatus)
    {
        if (!IsTerminal(overallStatus))
        {
            terminalObservedAt = null;
            return;
        }

        terminalObservedAt ??= DateTimeOffset.UtcNow;
        if (DateTimeOffset.UtcNow - terminalObservedAt >= TimeSpan.FromSeconds(options.CloseAfterTerminalSeconds))
        {
            exitRequested = true;
            UpdateSessionReceiptStatus("terminal", DateTimeOffset.UtcNow);
            Close();
        }
    }

    private void RenderFallback(string header, string summary, Color statusColor)
    {
        headerLabel.Text = header;
        summaryLabel.Text = summary;
        operatorActionLabel.Text = "Operator action: wait";
        operatorActionLabel.BackColor = Color.FromArgb(235, 238, 241);
        progressBar.Value = 0;
        statusLabel.Text = "WAITING";
        statusLabel.BackColor = statusColor;
        stageTextBox.Text = $"statePath: {options.StatePath}{Environment.NewLine}";
        eventTextBox.Text = string.Empty;
        footerLabel.Text = DateTimeOffset.UtcNow.ToString("u");
        terminalObservedAt = null;
    }

    private static void WriteJson(string filePath, JsonNode payload)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(filePath)!);
        File.WriteAllText(
            filePath,
            payload.ToJsonString(new JsonSerializerOptions { WriteIndented = true }) + Environment.NewLine);
    }

    private static string? TryReadSharedText(string filePath, int maxAttempts = 5, int delayMilliseconds = 25)
    {
        for (var attempt = 0; attempt < maxAttempts; attempt += 1)
        {
            try
            {
                using var stream = new FileStream(
                    filePath,
                    FileMode.Open,
                    FileAccess.Read,
                    FileShare.ReadWrite | FileShare.Delete);
                using var reader = new StreamReader(stream, Encoding.UTF8, detectEncodingFromByteOrderMarks: true);
                return reader.ReadToEnd();
            }
            catch (IOException)
            {
                if (attempt >= maxAttempts - 1)
                {
                    return null;
                }

                Thread.Sleep(delayMilliseconds);
            }
        }

        return null;
    }

    private static bool IsTerminal(string? overallStatus)
    {
        return overallStatus is "ready" or "completed" or "poisoned" or "failed" or "stopped";
    }

    private static string BuildHeaderText(LiveProgressState state)
    {
        var builder = new StringBuilder();
        builder.Append(string.IsNullOrWhiteSpace(state.AttemptId) ? "MPRR live progress" : state.AttemptId);
        if (!string.IsNullOrWhiteSpace(state.ProcedureLabel))
        {
            builder.Append(" · ");
            builder.Append(state.ProcedureLabel);
        }

        return builder.ToString();
    }

    private static string BuildSummaryText(LiveProgressState state)
    {
        var phaseLabel = state.CurrentPhase?.Label ?? "Unknown phase";
        var phaseDetail = state.CurrentPhase?.Detail ?? state.Summary ?? "No retained summary.";
        return $"{phaseLabel}{Environment.NewLine}{phaseDetail}";
    }

    private static string BuildOperatorActionText(LiveProgressState state)
    {
        var status = state.OperatorAction?.Status ?? "wait";
        var message = state.OperatorAction?.Message ?? "Wait for the next governed handoff.";
        return $"Operator action: {status}{Environment.NewLine}{message}";
    }

    private static string BuildStatusText(LiveProgressState state)
    {
        return string.IsNullOrWhiteSpace(state.OverallStatus)
            ? "UNKNOWN"
            : state.OverallStatus.ToUpperInvariant();
    }

    private static int ResolveProgressValue(LiveProgressState state)
    {
        if (state.CurrentPhase?.ProgressPercent is >= 0 and <= 100)
        {
            return state.CurrentPhase.ProgressPercent.Value;
        }

        var runningStage = state.Stages?.LastOrDefault(stage => stage.Status == "running");
        if (runningStage?.ProgressPercent is >= 0 and <= 100)
        {
            return runningStage.ProgressPercent.Value;
        }

        return IsTerminal(state.OverallStatus) ? 100 : 0;
    }

    private static string BuildStageText(LiveProgressState state)
    {
        if (state.Stages is null || state.Stages.Count == 0)
        {
            return "Stages\n  (no retained stages)";
        }

        var builder = new StringBuilder();
        builder.AppendLine("Stages");
        foreach (var stage in state.Stages)
        {
            builder.Append("- ");
            builder.Append(stage.Label ?? stage.Id ?? "unknown-stage");
            builder.Append(" [");
            builder.Append(stage.Status ?? "unknown");
            builder.Append(']');
            if (stage.ProgressPercent is >= 0 and <= 100)
            {
                builder.Append(' ');
                builder.Append(stage.ProgressPercent.Value);
                builder.Append('%');
            }

            builder.AppendLine();
            if (!string.IsNullOrWhiteSpace(stage.Detail))
            {
                builder.Append("    ");
                builder.AppendLine(stage.Detail);
            }

            var hasLiveness =
                !string.IsNullOrWhiteSpace(stage.StartedAt)
                || !string.IsNullOrWhiteSpace(stage.LastAdvancedAt)
                || !string.IsNullOrWhiteSpace(stage.DeadlineAt)
                || stage.StalledAfterMilliseconds is not null
                || !string.IsNullOrWhiteSpace(stage.FailureClass);
            if (hasLiveness)
            {
                builder.Append("    liveness: startedAt=");
                builder.Append(stage.StartedAt ?? "null");
                builder.Append(", lastAdvancedAt=");
                builder.Append(stage.LastAdvancedAt ?? "null");
                builder.Append(", deadlineAt=");
                builder.Append(stage.DeadlineAt ?? "null");
                builder.Append(", stalledAfterMilliseconds=");
                builder.Append(stage.StalledAfterMilliseconds?.ToString() ?? "null");
                builder.Append(", failureClass=");
                builder.AppendLine(stage.FailureClass ?? "null");
            }
        }

        return builder.ToString().TrimEnd();
    }

    private static string BuildEventText(LiveProgressState state)
    {
        if (state.Events is null || state.Events.Count == 0)
        {
            return "Events\n  (no retained events)";
        }

        var builder = new StringBuilder();
        builder.AppendLine("Recent events");
        foreach (var entry in state.Events.TakeLast(10))
        {
            builder.Append("- ");
            builder.Append(entry.CapturedAt ?? "unknown-time");
            builder.Append(" [");
            builder.Append(entry.Level ?? "info");
            builder.Append("] ");
            builder.AppendLine(entry.Message ?? string.Empty);
        }

        return builder.ToString().TrimEnd();
    }

    private string BuildFooterText(LiveProgressState state)
    {
        var updatedAt = state.UpdatedAt ?? "unknown";
        return $"Updated {updatedAt} · {options.StatePath}";
    }

    private static Color ResolveStatusColor(string? overallStatus)
    {
        return overallStatus switch
        {
            "ready" or "completed" => Color.FromArgb(181, 230, 196),
            "poisoned" or "failed" => Color.FromArgb(245, 194, 194),
            "running" => Color.FromArgb(196, 223, 245),
            "stopped" => Color.FromArgb(226, 226, 226),
            _ => Color.FromArgb(230, 235, 239)
        };
    }

    private static Color ResolveOperatorActionColor(string? status)
    {
        return status switch
        {
            "begin-now" or "attention" => Color.FromArgb(255, 237, 184),
            "restart" => Color.FromArgb(255, 228, 181),
            "complete" => Color.FromArgb(201, 236, 208),
            "blocked" => Color.FromArgb(245, 205, 205),
            _ => Color.FromArgb(235, 238, 241)
        };
    }
}

internal sealed class LiveProgressState
{
    public string? AttemptId { get; set; }
    public string? ProcedureLabel { get; set; }
    public string? WindowTitle { get; set; }
    public string? OverallStatus { get; set; }
    public string? Summary { get; set; }
    public string? UpdatedAt { get; set; }
    public LiveProgressPhase? CurrentPhase { get; set; }
    public LiveProgressOperatorAction? OperatorAction { get; set; }
    public List<LiveProgressStage>? Stages { get; set; }
    public List<LiveProgressEvent>? Events { get; set; }
}

internal sealed class LiveProgressPhase
{
    public string? Id { get; set; }
    public string? Label { get; set; }
    public string? Status { get; set; }
    public string? Detail { get; set; }
    public int? ProgressPercent { get; set; }
}

internal sealed class LiveProgressOperatorAction
{
    public string? Status { get; set; }
    public string? Message { get; set; }
}

internal sealed class LiveProgressStage
{
    public string? Id { get; set; }
    public string? Label { get; set; }
    public string? Status { get; set; }
    public string? Detail { get; set; }
    public int? ProgressPercent { get; set; }
    public string? StartedAt { get; set; }
    public string? LastAdvancedAt { get; set; }
    public string? DeadlineAt { get; set; }
    public int? StalledAfterMilliseconds { get; set; }
    public string? FailureClass { get; set; }
}

internal sealed class LiveProgressEvent
{
    public string? CapturedAt { get; set; }
    public string? Level { get; set; }
    public string? Message { get; set; }
}
