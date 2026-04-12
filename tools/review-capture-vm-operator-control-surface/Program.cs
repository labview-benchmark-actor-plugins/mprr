using System.Drawing;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Windows.Forms;

var options = OperatorControlOptions.Parse(args);
ApplicationConfiguration.Initialize();
Application.Run(new OperatorControlContext(options));

internal sealed class OperatorControlOptions
{
    internal string StatePath { get; set; } = string.Empty;
    internal string StartRequestPath { get; set; } = string.Empty;
    internal string StopRequestPath { get; set; } = string.Empty;
    internal string AbortRequestPath { get; set; } = string.Empty;
    internal string WindowTitle { get; set; } = "MPRR Operator Control";
    internal int CountdownSeconds { get; set; } = 5;
    internal int PollIntervalMilliseconds { get; set; } = 250;
    internal int CloseAfterTerminalSeconds { get; set; } = 15;

    internal static OperatorControlOptions Parse(string[] args)
    {
        var parsed = new OperatorControlOptions();
        for (var index = 0; index < args.Length; index += 1)
        {
            var argument = args[index];
            if (argument is "--state-path")
            {
                parsed.StatePath = RequireValue(argument, args, ref index);
                continue;
            }

            if (argument is "--start-request-path")
            {
                parsed.StartRequestPath = RequireValue(argument, args, ref index);
                continue;
            }

            if (argument is "--stop-request-path")
            {
                parsed.StopRequestPath = RequireValue(argument, args, ref index);
                continue;
            }

            if (argument is "--abort-request-path")
            {
                parsed.AbortRequestPath = RequireValue(argument, args, ref index);
                continue;
            }

            if (argument is "--window-title")
            {
                parsed.WindowTitle = RequireValue(argument, args, ref index);
                continue;
            }

            if (argument is "--countdown-seconds")
            {
                parsed.CountdownSeconds = int.Parse(RequireValue(argument, args, ref index));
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
                    "Usage: ReviewCaptureVmOperatorControlSurface.dll --state-path <path> --start-request-path <path> --stop-request-path <path> --abort-request-path <path> [--window-title <title>] [--countdown-seconds <integer>] [--poll-interval-ms <integer>] [--close-after-terminal-seconds <integer>]");
            }

            throw new InvalidOperationException($"Unknown argument: {argument}");
        }

        if (string.IsNullOrWhiteSpace(parsed.StatePath)
            || string.IsNullOrWhiteSpace(parsed.StartRequestPath)
            || string.IsNullOrWhiteSpace(parsed.StopRequestPath)
            || string.IsNullOrWhiteSpace(parsed.AbortRequestPath))
        {
            throw new InvalidOperationException(
                "--state-path, --start-request-path, --stop-request-path, and --abort-request-path are required.");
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

internal sealed class OperatorControlContext : ApplicationContext
{
    private static readonly HashSet<string> TerminalStates = new(StringComparer.OrdinalIgnoreCase)
    {
        "cancelled-before-start",
        "sealed",
        "aborted",
        "failed-closed",
        "handoff-complete"
    };

    private readonly OperatorControlOptions options;
    private readonly System.Windows.Forms.Timer timer;
    private readonly StartControlForm startForm;
    private readonly StopControlForm stopForm;
    private string? lastLoadedHash;
    private DateTimeOffset? terminalObservedAt;

    internal OperatorControlContext(OperatorControlOptions options)
    {
        this.options = options;
        startForm = new StartControlForm(options.WindowTitle, options.CountdownSeconds, HandleStartRequested);
        stopForm = new StopControlForm($"{options.WindowTitle} · Stop", HandleStopRequested, HandleAbortRequested);
        timer = new System.Windows.Forms.Timer
        {
            Interval = Math.Max(200, options.PollIntervalMilliseconds)
        };

        PositionForms();
        startForm.FormClosed += (_, _) => ExitThread();
        stopForm.FormClosed += (_, _) => ExitThread();
        timer.Tick += (_, _) => RefreshState();
        startForm.Shown += (_, _) =>
        {
            stopForm.Show();
            RefreshState();
            timer.Start();
        };
    }

    private void PositionForms()
    {
        var primary = Screen.AllScreens.FirstOrDefault(screen => screen.Primary) ?? Screen.PrimaryScreen;
        var secondary = Screen.AllScreens.FirstOrDefault(screen => !screen.Primary) ?? primary;
        var primaryArea = primary?.WorkingArea ?? new Rectangle(0, 0, 1280, 800);
        var secondaryArea = secondary?.WorkingArea ?? primaryArea;

        startForm.Bounds = new Rectangle(
            primaryArea.Left + 24,
            primaryArea.Top + 24,
            Math.Max(640, primaryArea.Width - 48),
            Math.Max(420, primaryArea.Height - 48));

        var stopWidth = Math.Min(420, Math.Max(300, secondaryArea.Width - 40));
        var stopHeight = Math.Min(260, Math.Max(220, secondaryArea.Height / 2));
        stopForm.Bounds = new Rectangle(
            secondaryArea.Right - stopWidth - 20,
            secondaryArea.Top + 20,
            stopWidth,
            stopHeight);
    }

    private void HandleStartRequested()
    {
        WriteRequest(options.StartRequestPath, "start", "target-monitor-start-control");
    }

    private void HandleStopRequested()
    {
        WriteRequest(options.StopRequestPath, "stop", "off-target-stop-control");
    }

    private void HandleAbortRequested()
    {
        WriteRequest(options.AbortRequestPath, "abort", "off-target-abort-control");
    }

    private void WriteRequest(string requestPath, string requestType, string sourceControlId)
    {
        if (File.Exists(requestPath))
        {
            return;
        }

        Directory.CreateDirectory(Path.GetDirectoryName(requestPath)!);
        var payload = new JsonObject
        {
            ["schemaVersion"] = "vm-operator-control-request-v1",
            ["requestType"] = requestType,
            ["requestedAtUtc"] = DateTimeOffset.UtcNow.ToString("O"),
            ["sourceControlId"] = sourceControlId
        };
        File.WriteAllText(requestPath, payload.ToJsonString(new JsonSerializerOptions { WriteIndented = true }) + Environment.NewLine);
    }

    private void RefreshState()
    {
        if (!File.Exists(options.StatePath))
        {
            return;
        }

        var json = File.ReadAllText(options.StatePath);
        if (json == lastLoadedHash)
        {
            EvaluateTerminalWindow();
            return;
        }

        lastLoadedHash = json;
        var state = OperatorControlStateSnapshot.Parse(json, options);
        startForm.Apply(state);
        stopForm.Apply(state);
        EvaluateTerminalWindow(state);
    }

    private void EvaluateTerminalWindow(OperatorControlStateSnapshot? state = null)
    {
        var effectiveState = state ?? startForm.CurrentState;
        if (effectiveState is null)
        {
            return;
        }

        if (!TerminalStates.Contains(effectiveState.ControlSessionState))
        {
            terminalObservedAt = null;
            return;
        }

        terminalObservedAt ??= DateTimeOffset.UtcNow;
        if (DateTimeOffset.UtcNow - terminalObservedAt >= TimeSpan.FromSeconds(options.CloseAfterTerminalSeconds))
        {
            timer.Stop();
            startForm.Close();
            stopForm.Close();
            ExitThread();
        }
    }
}

internal sealed class StartControlForm : Form
{
    private readonly Label statusLabel;
    private readonly Label summaryLabel;
    private readonly Label instructionLabel;
    private readonly Label countdownLabel;
    private readonly Button startButton;
    private readonly Action startHandler;

    internal OperatorControlStateSnapshot? CurrentState { get; private set; }

    internal StartControlForm(string title, int countdownSeconds, Action startHandler)
    {
        this.startHandler = startHandler;
        Text = title;
        StartPosition = FormStartPosition.Manual;
        FormBorderStyle = FormBorderStyle.FixedDialog;
        ControlBox = false;
        ShowIcon = false;
        MaximizeBox = false;
        MinimizeBox = false;
        BackColor = Color.FromArgb(248, 249, 251);
        Font = new Font("Segoe UI", 11f, FontStyle.Regular, GraphicsUnit.Point);

        var root = new TableLayoutPanel
        {
            Dock = DockStyle.Fill,
            ColumnCount = 1,
            RowCount = 5,
            Padding = new Padding(24),
            BackColor = BackColor
        };
        root.RowStyles.Add(new RowStyle(SizeType.Absolute, 56f));
        root.RowStyles.Add(new RowStyle(SizeType.Absolute, 96f));
        root.RowStyles.Add(new RowStyle(SizeType.Absolute, 110f));
        root.RowStyles.Add(new RowStyle(SizeType.Absolute, 64f));
        root.RowStyles.Add(new RowStyle(SizeType.Percent, 100f));
        Controls.Add(root);

        statusLabel = new Label
        {
            Dock = DockStyle.Fill,
            Font = new Font("Segoe UI", 18f, FontStyle.Bold, GraphicsUnit.Point),
            ForeColor = Color.FromArgb(27, 28, 31),
            TextAlign = ContentAlignment.MiddleLeft
        };
        root.Controls.Add(statusLabel, 0, 0);

        summaryLabel = new Label
        {
            Dock = DockStyle.Fill,
            Font = new Font("Segoe UI", 13f, FontStyle.Regular, GraphicsUnit.Point),
            ForeColor = Color.FromArgb(49, 52, 58)
        };
        root.Controls.Add(summaryLabel, 0, 1);

        instructionLabel = new Label
        {
            Dock = DockStyle.Fill,
            Font = new Font("Segoe UI", 12f, FontStyle.Bold, GraphicsUnit.Point),
            BackColor = Color.FromArgb(255, 245, 205),
            ForeColor = Color.FromArgb(43, 46, 52),
            Padding = new Padding(12),
            Text = $"Press Start to authorize MPRR to begin. Governed countdown: {countdownSeconds} seconds."
        };
        root.Controls.Add(instructionLabel, 0, 2);

        countdownLabel = new Label
        {
            Dock = DockStyle.Fill,
            Font = new Font("Consolas", 18f, FontStyle.Bold, GraphicsUnit.Point),
            ForeColor = Color.FromArgb(16, 77, 120),
            TextAlign = ContentAlignment.MiddleCenter
        };
        root.Controls.Add(countdownLabel, 0, 3);

        startButton = new Button
        {
            Dock = DockStyle.Fill,
            Text = "Start MPRR VM Procedure",
            Font = new Font("Segoe UI", 16f, FontStyle.Bold, GraphicsUnit.Point),
            BackColor = Color.FromArgb(34, 120, 87),
            ForeColor = Color.White,
            FlatStyle = FlatStyle.Flat,
            MinimumSize = new Size(320, 88)
        };
        startButton.Click += (_, _) => startHandler();
        root.Controls.Add(startButton, 0, 4);
    }

    internal void Apply(OperatorControlStateSnapshot state)
    {
        CurrentState = state;
        statusLabel.Text = $"State: {state.ControlSessionState}";
        summaryLabel.Text = state.Summary;
        instructionLabel.Text = state.OperatorInstruction;
        countdownLabel.Text = state.CountdownRemainingSeconds is int remaining
            ? $"Countdown remaining: {remaining}s"
            : $"Countdown budget: {state.CountdownSeconds}s";
        startButton.Enabled = string.Equals(state.ControlSessionState, "armed", StringComparison.OrdinalIgnoreCase);
        if (!startButton.Enabled)
        {
            startButton.Text = "Start already requested";
        }
    }
}

internal sealed class StopControlForm : Form
{
    private readonly Label statusLabel;
    private readonly Label instructionLabel;
    private readonly Button stopButton;
    private readonly Button abortButton;
    private readonly Action stopHandler;
    private readonly Action abortHandler;

    internal StopControlForm(string title, Action stopHandler, Action abortHandler)
    {
        this.stopHandler = stopHandler;
        this.abortHandler = abortHandler;

        Text = title;
        StartPosition = FormStartPosition.Manual;
        FormBorderStyle = FormBorderStyle.FixedDialog;
        ControlBox = false;
        ShowIcon = false;
        MaximizeBox = false;
        MinimizeBox = false;
        BackColor = Color.FromArgb(247, 248, 250);
        Font = new Font("Segoe UI", 10f, FontStyle.Regular, GraphicsUnit.Point);

        var root = new TableLayoutPanel
        {
            Dock = DockStyle.Fill,
            ColumnCount = 1,
            RowCount = 4,
            Padding = new Padding(18)
        };
        root.RowStyles.Add(new RowStyle(SizeType.Absolute, 42f));
        root.RowStyles.Add(new RowStyle(SizeType.Absolute, 92f));
        root.RowStyles.Add(new RowStyle(SizeType.Absolute, 56f));
        root.RowStyles.Add(new RowStyle(SizeType.Absolute, 56f));
        Controls.Add(root);

        statusLabel = new Label
        {
            Dock = DockStyle.Fill,
            Font = new Font("Segoe UI", 12f, FontStyle.Bold, GraphicsUnit.Point),
            TextAlign = ContentAlignment.MiddleLeft
        };
        root.Controls.Add(statusLabel, 0, 0);

        instructionLabel = new Label
        {
            Dock = DockStyle.Fill,
            BackColor = Color.White,
            Padding = new Padding(10),
            Font = new Font("Segoe UI", 10f, FontStyle.Regular, GraphicsUnit.Point)
        };
        root.Controls.Add(instructionLabel, 0, 1);

        stopButton = new Button
        {
            Dock = DockStyle.Fill,
            Text = "Stop",
            BackColor = Color.FromArgb(215, 149, 35),
            ForeColor = Color.White,
            FlatStyle = FlatStyle.Flat
        };
        stopButton.Click += (_, _) => stopHandler();
        root.Controls.Add(stopButton, 0, 2);

        abortButton = new Button
        {
            Dock = DockStyle.Fill,
            Text = "Abort",
            BackColor = Color.FromArgb(176, 51, 51),
            ForeColor = Color.White,
            FlatStyle = FlatStyle.Flat
        };
        abortButton.Click += (_, _) => abortHandler();
        root.Controls.Add(abortButton, 0, 3);
    }

    internal void Apply(OperatorControlStateSnapshot state)
    {
        statusLabel.Text = $"Control state: {state.ControlSessionState}";
        instructionLabel.Text =
            $"Stop control: {state.OffTargetStopControlId}\r\nEmergency abort hotkey: {state.EmergencyAbortHotkey}\r\n\r\n{state.OperatorInstruction}";
        var terminal = OperatorControlContextReflector.IsTerminal(state.ControlSessionState);
        stopButton.Enabled = !terminal;
        abortButton.Enabled = !terminal;
    }
}

internal sealed class OperatorControlStateSnapshot
{
    internal string ControlSessionState { get; private init; } = "unknown";
    internal string Summary { get; private init; } = string.Empty;
    internal string OperatorInstruction { get; private init; } = string.Empty;
    internal int CountdownSeconds { get; private init; }
    internal int? CountdownRemainingSeconds { get; private init; }
    internal string OffTargetStopControlId { get; private init; } = "off-target-stop-control";
    internal string EmergencyAbortHotkey { get; private init; } = "Ctrl+Shift+F12";

    internal static OperatorControlStateSnapshot Parse(string json, OperatorControlOptions options)
    {
        using var document = JsonDocument.Parse(json);
        var root = document.RootElement;
        return new OperatorControlStateSnapshot
        {
            ControlSessionState = ReadString(root, "controlSessionState") ?? "unknown",
            Summary = ReadString(root, "summary") ?? "Waiting for MPRR operator control state.",
            OperatorInstruction =
                ReadString(root, "operatorInstruction")
                ?? "Wait for MPRR to update the operator-control state.",
            CountdownSeconds = ReadInt(root, "countdownSeconds") ?? options.CountdownSeconds,
            CountdownRemainingSeconds = ReadInt(root, "countdownRemainingSeconds"),
            OffTargetStopControlId = ReadString(root, "offTargetStopControlId") ?? "off-target-stop-control",
            EmergencyAbortHotkey = ReadString(root, "emergencyAbortHotkey") ?? "Ctrl+Shift+F12"
        };
    }

    private static string? ReadString(JsonElement element, string propertyName)
    {
        return element.TryGetProperty(propertyName, out var property) && property.ValueKind == JsonValueKind.String
            ? property.GetString()
            : null;
    }

    private static int? ReadInt(JsonElement element, string propertyName)
    {
        return element.TryGetProperty(propertyName, out var property) && property.TryGetInt32(out var numeric)
            ? numeric
            : null;
    }
}

internal static class OperatorControlContextReflector
{
    private static readonly HashSet<string> TerminalStates = new(StringComparer.OrdinalIgnoreCase)
    {
        "cancelled-before-start",
        "sealed",
        "aborted",
        "failed-closed",
        "handoff-complete"
    };

    internal static bool IsTerminal(string state)
    {
        return TerminalStates.Contains(state);
    }
}
