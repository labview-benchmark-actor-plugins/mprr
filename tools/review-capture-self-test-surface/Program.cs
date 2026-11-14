using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Text;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Windows.Forms;

var options = SelfTestSurfaceOptions.Parse(args);
ApplicationConfiguration.Initialize();
NativeMethods.SetProcessDPIAware();
Application.Run(new SelfTestSurfaceForm(options));

internal static class NativeMethods
{
    [DllImport("user32.dll")]
    internal static extern bool SetProcessDPIAware();

    [DllImport("winmm.dll", EntryPoint = "timeBeginPeriod")]
    internal static extern uint TimeBeginPeriod(uint milliseconds);

    [DllImport("winmm.dll", EntryPoint = "timeEndPeriod")]
    internal static extern uint TimeEndPeriod(uint milliseconds);
}

internal sealed class SelfTestSurfaceOptions
{
    internal string MetadataPath { get; set; } = string.Empty;

    internal string GroundTruthLedgerPath { get; set; } = string.Empty;

    internal string WindowTitle { get; set; } = "MPRR Self-Test Surface";

    internal static SelfTestSurfaceOptions Parse(string[] args)
    {
        var parsed = new SelfTestSurfaceOptions();
        for (var index = 0; index < args.Length; index += 1)
        {
            var argument = args[index];
            if (argument is "--metadata-path")
            {
                parsed.MetadataPath = RequireValue(argument, args, ref index);
                continue;
            }

            if (argument is "--window-title")
            {
                parsed.WindowTitle = RequireValue(argument, args, ref index);
                continue;
            }

            if (argument is "--ground-truth-ledger-path")
            {
                parsed.GroundTruthLedgerPath = RequireValue(argument, args, ref index);
                continue;
            }

            if (argument is "--help" or "-h")
            {
                throw new InvalidOperationException(
                    "Usage: ReviewCaptureSelfTestSurface.dll --metadata-path <path> --ground-truth-ledger-path <path> [--window-title <title>]");
            }

            throw new InvalidOperationException($"Unknown argument: {argument}");
        }

        if (string.IsNullOrWhiteSpace(parsed.MetadataPath))
        {
            throw new InvalidOperationException("--metadata-path is required.");
        }

        if (string.IsNullOrWhiteSpace(parsed.GroundTruthLedgerPath))
        {
            throw new InvalidOperationException("--ground-truth-ledger-path is required.");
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

internal sealed class SelfTestSurfaceForm : Form
{
    private readonly SelfTestSurfaceOptions options;
    private readonly Stopwatch stopwatch = Stopwatch.StartNew();
    private readonly System.Windows.Forms.Timer timer = new() { Interval = 1 };
    private readonly Screen primaryScreen = Screen.PrimaryScreen ?? throw new InvalidOperationException("Primary screen is unavailable.");
    private int latestCentiseconds = -1;
    private string latestTimeText = "00:00:00.00";
    private string latestBitStream = "1010010100000000000000000000000000000000";
    private string latestStatusText = "Waiting for a controlled click target or trigger.";
    private string? highlightedClickTargetId;
    private string? highlightedTriggerId;
    private DateTimeOffset? highlightExpiresAtUtc;

    internal SelfTestSurfaceForm(SelfTestSurfaceOptions options)
    {
        this.options = options;
        Text = options.WindowTitle;
        StartPosition = FormStartPosition.Manual;
        Bounds = primaryScreen.Bounds;
        BackColor = Color.FromArgb(250, 250, 248);
        FormBorderStyle = FormBorderStyle.None;
        KeyPreview = true;
        TopMost = true;
        WindowState = FormWindowState.Normal;
        AutoScaleMode = AutoScaleMode.None;
        DoubleBuffered = true;
        SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.UserPaint | ControlStyles.OptimizedDoubleBuffer, true);

        timer.Tick += (_, _) =>
        {
            var changed = UpdateStopwatchState();
            changed = ExpireTransientHighlights() || changed;
            if (changed)
            {
                Refresh();
            }
        };

        Shown += (_, _) =>
        {
            WriteSurfaceArtifacts();
            NativeMethods.TimeBeginPeriod(1);
            UpdateStopwatchState();
            timer.Start();
            Refresh();
        };

        Resize += (_, _) =>
        {
            WriteSurfaceArtifacts();
            UpdateStopwatchState();
            Refresh();
        };

        Paint += (_, eventArgs) => DrawSurface(eventArgs.Graphics);
        MouseDown += (_, eventArgs) => HandlePointerInput(eventArgs.Location);
        KeyDown += (_, eventArgs) =>
        {
            if (eventArgs.KeyCode == Keys.Escape)
            {
                Close();
                return;
            }

            HandleTriggerInput(eventArgs.KeyCode);
        };
        FormClosed += (_, _) =>
        {
            timer.Stop();
            timer.Dispose();
            NativeMethods.TimeEndPeriod(1);
        };
    }

    private LayoutMetrics GetLayoutMetrics()
    {
        var width = Math.Max(960, ClientSize.Width > 0 ? ClientSize.Width : primaryScreen.Bounds.Width);
        var height = Math.Max(640, ClientSize.Height > 0 ? ClientSize.Height : primaryScreen.Bounds.Height);
        var horizontalPadding = (int)Math.Round(width * 0.06d, 0);
        var verticalPadding = (int)Math.Round(height * 0.05d, 0);
        var contentWidth = Math.Max(640, width - (horizontalPadding * 2));
        var contentLeft = horizontalPadding;
        var markerSize = Math.Max(28, (int)Math.Round(Math.Min(width, height) * 0.038d, 0));
        var markerInset = Math.Max(8, markerSize / 4);
        var topMarkerY = verticalPadding;
        var bottomMarkerY = height - verticalPadding - markerSize;
        var leftMarkerX = horizontalPadding;
        var rightMarkerX = width - horizontalPadding - markerSize;

        var stripTop = topMarkerY + markerSize + Math.Max(18, (int)Math.Round(height * 0.018d, 0));
        var stripHeight = Math.Max(42, (int)Math.Round(height * 0.075d, 0));
        var stripRect = new Rectangle(contentLeft, stripTop, contentWidth, stripHeight);

        var titleTop = stripRect.Bottom + Math.Max(16, (int)Math.Round(height * 0.025d, 0));
        var titleRect = new Rectangle(contentLeft, titleTop, contentWidth, Math.Max(48, (int)Math.Round(height * 0.08d, 0)));

        var stopwatchTop = titleRect.Bottom + Math.Max(10, (int)Math.Round(height * 0.02d, 0));
        var stopwatchRect = new Rectangle(contentLeft, stopwatchTop, contentWidth, Math.Max(120, (int)Math.Round(height * 0.19d, 0)));

        var labelsTop = stopwatchRect.Bottom + Math.Max(18, (int)Math.Round(height * 0.03d, 0));
        var labelsHeight = Math.Max(54, (int)Math.Round(height * 0.075d, 0));
        var labelsRowRect = new Rectangle(contentLeft, labelsTop, contentWidth, labelsHeight);

        var targetsTop = labelsRowRect.Bottom + Math.Max(10, (int)Math.Round(height * 0.015d, 0));
        var targetsHeight = Math.Max(98, (int)Math.Round(height * 0.14d, 0));
        var targetsRowRect = new Rectangle(contentLeft, targetsTop, contentWidth, targetsHeight);

        var triggersTop = targetsRowRect.Bottom + Math.Max(14, (int)Math.Round(height * 0.022d, 0));
        var triggersHeight = Math.Max(72, (int)Math.Round(height * 0.09d, 0));
        var triggersRowRect = new Rectangle(contentLeft, triggersTop, contentWidth, triggersHeight);

        var statusTop = triggersRowRect.Bottom + Math.Max(14, (int)Math.Round(height * 0.022d, 0));
        var statusRect = new Rectangle(contentLeft, statusTop, contentWidth, Math.Max(44, (int)Math.Round(height * 0.065d, 0)));

        var footerHeight = Math.Max(28, (int)Math.Round(height * 0.045d, 0));
        var footerRect = new Rectangle(contentLeft, height - verticalPadding - footerHeight, contentWidth, footerHeight);

        var columnGap = Math.Max(18, (int)Math.Round(contentWidth * 0.02d, 0));
        var columnWidth = (contentWidth - (columnGap * 2)) / 3;
        var labelRects = new[]
        {
            new SurfaceElement("label-alpha", "LABEL ALPHA", new Rectangle(contentLeft, labelsRowRect.Y, columnWidth, labelsRowRect.Height), "#D1E3FF"),
            new SurfaceElement("label-beta", "LABEL BETA", new Rectangle(contentLeft + columnWidth + columnGap, labelsRowRect.Y, columnWidth, labelsRowRect.Height), "#DDF4E4"),
            new SurfaceElement("label-gamma", "LABEL GAMMA", new Rectangle(contentLeft + ((columnWidth + columnGap) * 2), labelsRowRect.Y, columnWidth, labelsRowRect.Height), "#FBE7C6")
        };
        var clickTargets = new[]
        {
            new SurfaceElement("click-target-alpha", "CLICK TARGET ALPHA", new Rectangle(contentLeft, targetsRowRect.Y, columnWidth, targetsRowRect.Height), "#2A6FDB"),
            new SurfaceElement("click-target-beta", "CLICK TARGET BETA", new Rectangle(contentLeft + columnWidth + columnGap, targetsRowRect.Y, columnWidth, targetsRowRect.Height), "#2F8F5B"),
            new SurfaceElement("click-target-gamma", "CLICK TARGET GAMMA", new Rectangle(contentLeft + ((columnWidth + columnGap) * 2), targetsRowRect.Y, columnWidth, targetsRowRect.Height), "#CE7B20")
        };
        var triggers = new[]
        {
            new SurfaceElement("trigger-start", "F1 / TRIGGER START", new Rectangle(contentLeft, triggersRowRect.Y, columnWidth, triggersRowRect.Height), "#F6E7A1", "F1"),
            new SurfaceElement("trigger-mark", "F2 / TRIGGER MARK", new Rectangle(contentLeft + columnWidth + columnGap, triggersRowRect.Y, columnWidth, triggersRowRect.Height), "#FAD7A0", "F2"),
            new SurfaceElement("trigger-stop", "F3 / TRIGGER STOP", new Rectangle(contentLeft + ((columnWidth + columnGap) * 2), triggersRowRect.Y, columnWidth, triggersRowRect.Height), "#F5C6C6", "F3")
        };

        return new LayoutMetrics(
            width,
            height,
            new[]
            {
                new CornerMarker("corner-top-left", new Rectangle(leftMarkerX, topMarkerY, markerSize, markerSize), markerInset),
                new CornerMarker("corner-top-right", new Rectangle(rightMarkerX, topMarkerY, markerSize, markerSize), markerInset),
                new CornerMarker("corner-bottom-left", new Rectangle(leftMarkerX, bottomMarkerY, markerSize, markerSize), markerInset),
                new CornerMarker("corner-bottom-right", new Rectangle(rightMarkerX, bottomMarkerY, markerSize, markerSize), markerInset)
            },
            stripRect,
            titleRect,
            stopwatchRect,
            labelRects,
            clickTargets,
            triggers,
            statusRect,
            footerRect);
    }

    private void WriteSurfaceArtifacts()
    {
        var layout = GetLayoutMetrics();
        WriteSurfaceMetadata(layout);
        WriteGroundTruthLedger(layout);
    }

    private void WriteSurfaceMetadata(LayoutMetrics layout)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(options.MetadataPath)!);
        var payload = new
        {
            schemaVersion = "mprr-self-test-surface-v1",
            surfaceId = "mprr-windows-primary-monitor-self-test",
            updatedAtUtc = DateTimeOffset.UtcNow.ToString("o"),
            windowTitle = options.WindowTitle,
            groundTruthLedgerPath = options.GroundTruthLedgerPath,
            screenBounds = new
            {
                width = primaryScreen.Bounds.Width,
                height = primaryScreen.Bounds.Height,
                x = primaryScreen.Bounds.X,
                y = primaryScreen.Bounds.Y
            },
            logicalSurface = new
            {
                width = layout.Width,
                height = layout.Height
            },
            fiducials = new
            {
                binaryStripRect = ToRectDto(layout.StripRect),
                cornerMarkers = layout.CornerMarkers.Select(marker => new
                {
                    markerId = marker.Id,
                    rect = ToRectDto(marker.Rect),
                    insetPixels = marker.InsetPixels
                }).ToArray()
            },
            stopwatch = new
            {
                rect = ToRectDto(layout.StopwatchRect),
                format = "hh:mm:ss.cc",
                source = "monotonic-stopwatch-centiseconds"
            },
            labels = layout.Labels.Select(element => ToElementDto(element)).ToArray(),
            clickTargets = layout.ClickTargets.Select(element => ToElementDto(element)).ToArray(),
            triggers = layout.Triggers.Select(element => ToElementDto(element)).ToArray(),
            controls = new
            {
                closeHint = "Esc closes this governed self-test surface."
            }
        };
        File.WriteAllText(
            options.MetadataPath,
            JsonSerializer.Serialize(payload, new JsonSerializerOptions { WriteIndented = true }) + Environment.NewLine);
    }

    private void WriteGroundTruthLedger(LayoutMetrics layout)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(options.GroundTruthLedgerPath)!);
        var payload = new
        {
            schemaVersion = "mprr-self-test-ground-truth-ledger-v1",
            surfaceId = "mprr-windows-primary-monitor-self-test",
            updatedAtUtc = DateTimeOffset.UtcNow.ToString("o"),
            windowTitle = options.WindowTitle,
            screenBounds = new
            {
                width = primaryScreen.Bounds.Width,
                height = primaryScreen.Bounds.Height,
                x = primaryScreen.Bounds.X,
                y = primaryScreen.Bounds.Y
            },
            logicalSurface = new
            {
                width = layout.Width,
                height = layout.Height
            },
            timingAuthority = new
            {
                clockId = "mprr-monotonic-centiseconds",
                source = "monotonic-stopwatch-centiseconds",
                unit = "centisecond",
                displayFormat = "hh:mm:ss.cc",
                periodicEventId = "stopwatch-tick",
                tickIntervalMilliseconds = 10
            },
            binaryStripEncoding = new
            {
                encodingId = "mprr-binary-strip-v1",
                prefixBits = "10100101",
                payloadBits = 24,
                checksumBits = 8,
                checksumAlgorithm = "xor-byte-checksum",
                totalBits = 40,
                renderedRect = ToRectDto(layout.StripRect)
            },
            renderedElements = new
            {
                title = new
                {
                    elementId = "surface-title",
                    label = "MPRR SELF-TEST SURFACE",
                    rect = ToRectDto(layout.TitleRect)
                },
                stopwatch = new
                {
                    elementId = "stopwatch-text",
                    rect = ToRectDto(layout.StopwatchRect),
                    format = "hh:mm:ss.cc"
                },
                labels = layout.Labels.Select(element => ToElementDto(element)).ToArray(),
                clickTargets = layout.ClickTargets.Select(element => ToElementDto(element)).ToArray(),
                triggers = layout.Triggers.Select(element => ToElementDto(element)).ToArray(),
                cornerMarkers = layout.CornerMarkers.Select(marker => new
                {
                    markerId = marker.Id,
                    rect = ToRectDto(marker.Rect),
                    insetPixels = marker.InsetPixels
                }).ToArray(),
                status = new
                {
                    elementId = "status-banner",
                    initialText = "Waiting for a controlled click target or trigger.",
                    rect = ToRectDto(layout.StatusRect)
                }
            },
            eventSchedule = new
            {
                periodic = new[]
                {
                    new
                    {
                        eventId = "stopwatch-tick",
                        cadenceMilliseconds = 10,
                        renderedFields = new[]
                        {
                            "stopwatch.text",
                            "fiducials.binary-strip"
                        }
                    }
                },
                inputDriven = new object[]
                {
                    BuildInputDrivenEvent("click-target-alpha-press", "pointer-down", "click-target-alpha", "click-target-alpha pressed at {timeText}."),
                    BuildInputDrivenEvent("click-target-beta-press", "pointer-down", "click-target-beta", "click-target-beta pressed at {timeText}."),
                    BuildInputDrivenEvent("click-target-gamma-press", "pointer-down", "click-target-gamma", "click-target-gamma pressed at {timeText}."),
                    BuildInputDrivenEvent("trigger-start-fire", "pointer-down-or-key-down", "trigger-start", "trigger-start fired at {timeText}.", "F1"),
                    BuildInputDrivenEvent("trigger-mark-fire", "pointer-down-or-key-down", "trigger-mark", "trigger-mark fired at {timeText}.", "F2"),
                    BuildInputDrivenEvent("trigger-stop-fire", "pointer-down-or-key-down", "trigger-stop", "trigger-stop fired at {timeText}.", "F3"),
                    new
                    {
                        eventId = "close-surface",
                        inputSource = "key-down",
                        targetElementId = "surface-window",
                        keyBinding = "Esc",
                        statusTemplate = "close",
                        closesSurface = true
                    }
                }
            },
            presentationContracts = new
            {
                transientHighlightDurationMilliseconds = 450,
                statusTextTemplate = "{eventId} at {timeText}.",
                closeHint = "Esc closes this governed self-test surface."
            }
        };
        File.WriteAllText(
            options.GroundTruthLedgerPath,
            JsonSerializer.Serialize(payload, new JsonSerializerOptions { WriteIndented = true }) + Environment.NewLine);
    }

    private static object BuildInputDrivenEvent(
        string eventId,
        string inputSource,
        string targetElementId,
        string statusTemplate,
        string? keyBinding = null)
        => new
        {
            eventId,
            inputSource,
            targetElementId,
            keyBinding,
            statusTemplate
        };

    private static object ToRectDto(Rectangle rectangle)
        => new
        {
            x = rectangle.X,
            y = rectangle.Y,
            width = rectangle.Width,
            height = rectangle.Height
        };

    private static object ToElementDto(SurfaceElement element)
        => new
        {
            elementId = element.Id,
            label = element.Label,
            color = element.ColorHex,
            keyBinding = element.KeyBinding,
            rect = ToRectDto(element.Rect)
        };

    private static string GetMachineStripBits(int centiseconds)
    {
        var boundedCentiseconds = Math.Max(0, Math.Min(16777215, centiseconds));
        var payloadBits = Convert.ToString(boundedCentiseconds, 2).PadLeft(24, '0');
        var highByte = (boundedCentiseconds >> 16) & 0xFF;
        var middleByte = (boundedCentiseconds >> 8) & 0xFF;
        var lowByte = boundedCentiseconds & 0xFF;
        var checksum = highByte ^ middleByte ^ lowByte;
        var checksumBits = Convert.ToString(checksum, 2).PadLeft(8, '0');
        return $"10100101{payloadBits}{checksumBits}";
    }

    private bool UpdateStopwatchState()
    {
        var elapsed = stopwatch.Elapsed;
        var hours = (int)Math.Floor(elapsed.TotalHours);
        var centiseconds = (int)Math.Floor(elapsed.TotalMilliseconds / 10d);
        if (centiseconds == latestCentiseconds)
        {
            return false;
        }

        latestCentiseconds = centiseconds;
        latestTimeText = $"{hours:00}:{elapsed.Minutes:00}:{elapsed.Seconds:00}.{Math.Floor(elapsed.Milliseconds / 10d):00}";
        latestBitStream = GetMachineStripBits(centiseconds);
        return true;
    }

    private bool ExpireTransientHighlights()
    {
        if (highlightExpiresAtUtc is null || DateTimeOffset.UtcNow <= highlightExpiresAtUtc)
        {
            return false;
        }

        highlightedClickTargetId = null;
        highlightedTriggerId = null;
        highlightExpiresAtUtc = null;
        return true;
    }

    private void HandlePointerInput(Point location)
    {
        var layout = GetLayoutMetrics();
        var clickedTarget = layout.ClickTargets.FirstOrDefault(target => target.Rect.Contains(location));
        if (clickedTarget is not null)
        {
            highlightedClickTargetId = clickedTarget.Id;
            highlightedTriggerId = null;
            highlightExpiresAtUtc = DateTimeOffset.UtcNow.AddMilliseconds(450);
            latestStatusText = $"{clickedTarget.Id} pressed at {latestTimeText}.";
            Refresh();
            return;
        }

        var clickedTrigger = layout.Triggers.FirstOrDefault(trigger => trigger.Rect.Contains(location));
        if (clickedTrigger is not null)
        {
            highlightedTriggerId = clickedTrigger.Id;
            highlightedClickTargetId = null;
            highlightExpiresAtUtc = DateTimeOffset.UtcNow.AddMilliseconds(450);
            latestStatusText = $"{clickedTrigger.Id} fired at {latestTimeText}.";
            Refresh();
        }
    }

    private void HandleTriggerInput(Keys keyCode)
    {
        var triggerId = keyCode switch
        {
            Keys.F1 => "trigger-start",
            Keys.F2 => "trigger-mark",
            Keys.F3 => "trigger-stop",
            _ => null
        };

        if (triggerId is null)
        {
            return;
        }

        highlightedClickTargetId = null;
        highlightedTriggerId = triggerId;
        highlightExpiresAtUtc = DateTimeOffset.UtcNow.AddMilliseconds(450);
        latestStatusText = $"{triggerId} fired at {latestTimeText}.";
        Refresh();
    }

    private static int GetFitFontSize(
        string text,
        string fontFamily,
        FontStyle fontStyle,
        double maximumSize,
        double minimumSize,
        double availableWidth,
        double availableHeight)
    {
        using var bitmap = new Bitmap(1, 1);
        using var graphics = Graphics.FromImage(bitmap);
        for (var size = maximumSize; size >= minimumSize; size -= 2d)
        {
            using var font = new Font(fontFamily, (float)size, fontStyle, GraphicsUnit.Pixel);
            var measured = graphics.MeasureString(text, font);
            if (measured.Width <= availableWidth && measured.Height <= availableHeight)
            {
                return (int)Math.Floor(size);
            }
        }

        return (int)Math.Floor(minimumSize);
    }

    private static void DrawCenteredText(Graphics graphics, string text, Font font, Brush brush, Rectangle bounds)
    {
        using var format = new StringFormat
        {
            Alignment = StringAlignment.Center,
            LineAlignment = StringAlignment.Center,
            FormatFlags = StringFormatFlags.NoWrap
        };
        graphics.DrawString(text, font, brush, bounds, format);
    }

    private void DrawSurface(Graphics graphics)
    {
        var layout = GetLayoutMetrics();
        graphics.Clear(Color.FromArgb(250, 250, 248));
        graphics.SmoothingMode = SmoothingMode.HighQuality;
        graphics.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;

        using var titleBrush = new SolidBrush(Color.FromArgb(28, 31, 35));
        using var metaBrush = new SolidBrush(Color.FromArgb(78, 83, 89));
        using var darkBrush = new SolidBrush(Color.FromArgb(24, 24, 27));
        using var lightPanelBrush = new SolidBrush(Color.FromArgb(240, 241, 243));
        using var statusBrush = new SolidBrush(Color.FromArgb(252, 245, 219));
        using var statusBorderPen = new Pen(Color.FromArgb(214, 195, 122), 1.5f);

        foreach (var marker in layout.CornerMarkers)
        {
            graphics.FillRectangle(Brushes.Black, marker.Rect);
            var insetRect = Rectangle.Inflate(marker.Rect, -marker.InsetPixels, -marker.InsetPixels);
            graphics.FillRectangle(Brushes.White, insetRect);
        }

        graphics.FillRectangle(lightPanelBrush, layout.StripRect);
        var cellWidth = layout.StripRect.Width / (double)latestBitStream.Length;
        for (var index = 0; index < latestBitStream.Length; index += 1)
        {
            var left = layout.StripRect.Left + (int)Math.Floor(index * cellWidth);
            var right = layout.StripRect.Left + (int)Math.Ceiling((index + 1) * cellWidth);
            var rectangle = new Rectangle(left, layout.StripRect.Top, Math.Max(1, right - left), layout.StripRect.Height);
            graphics.FillRectangle(latestBitStream[index] == '1' ? Brushes.Black : Brushes.White, rectangle);
        }

        var titleFontSize = GetFitFontSize("MPRR SELF-TEST SURFACE", "Segoe UI", FontStyle.Bold, 44d, 26d, layout.TitleRect.Width, layout.TitleRect.Height);
        var timeFontSize = GetFitFontSize("88:88:88.88", "Consolas", FontStyle.Bold, 148d, 72d, layout.StopwatchRect.Width * 0.96d, layout.StopwatchRect.Height * 0.92d);
        var labelFontSize = Math.Max(16, (int)Math.Round(timeFontSize / 6.8d, 0));
        var targetFontSize = Math.Max(18, (int)Math.Round(timeFontSize / 6.2d, 0));
        var triggerFontSize = Math.Max(16, (int)Math.Round(timeFontSize / 7.2d, 0));
        var statusFontSize = Math.Max(15, (int)Math.Round(timeFontSize / 8.5d, 0));
        var footerFontSize = Math.Max(12, (int)Math.Round(timeFontSize / 10.5d, 0));

        using var titleFont = new Font("Segoe UI", titleFontSize, FontStyle.Bold, GraphicsUnit.Pixel);
        using var timeFont = new Font("Consolas", timeFontSize, FontStyle.Bold, GraphicsUnit.Pixel);
        using var labelFont = new Font("Segoe UI", labelFontSize, FontStyle.Bold, GraphicsUnit.Pixel);
        using var targetFont = new Font("Segoe UI", targetFontSize, FontStyle.Bold, GraphicsUnit.Pixel);
        using var triggerFont = new Font("Segoe UI", triggerFontSize, FontStyle.Bold, GraphicsUnit.Pixel);
        using var statusFont = new Font("Segoe UI", statusFontSize, FontStyle.Regular, GraphicsUnit.Pixel);
        using var footerFont = new Font("Segoe UI", footerFontSize, FontStyle.Regular, GraphicsUnit.Pixel);

        DrawCenteredText(graphics, "MPRR SELF-TEST SURFACE", titleFont, titleBrush, layout.TitleRect);
        DrawCenteredText(graphics, latestTimeText, timeFont, darkBrush, layout.StopwatchRect);

        foreach (var label in layout.Labels)
        {
            using var fill = new SolidBrush(ColorTranslator.FromHtml(label.ColorHex));
            using var border = new Pen(Color.FromArgb(180, 180, 180), 1.5f);
            graphics.FillRectangle(fill, label.Rect);
            graphics.DrawRectangle(border, label.Rect);
            DrawCenteredText(graphics, label.Label, labelFont, titleBrush, label.Rect);
        }

        foreach (var target in layout.ClickTargets)
        {
            var highlighted = string.Equals(target.Id, highlightedClickTargetId, StringComparison.Ordinal);
            var fillColor = highlighted
                ? Lighten(ColorTranslator.FromHtml(target.ColorHex), 0.22d)
                : ColorTranslator.FromHtml(target.ColorHex);
            using var fill = new SolidBrush(fillColor);
            using var border = new Pen(Color.FromArgb(42, 45, 50), highlighted ? 4f : 2.5f);
            graphics.FillRectangle(fill, target.Rect);
            graphics.DrawRectangle(border, target.Rect);
            DrawCenteredText(graphics, target.Label, targetFont, Brushes.White, target.Rect);
        }

        foreach (var trigger in layout.Triggers)
        {
            var highlighted = string.Equals(trigger.Id, highlightedTriggerId, StringComparison.Ordinal);
            var fillColor = highlighted
                ? Lighten(ColorTranslator.FromHtml(trigger.ColorHex), 0.12d)
                : ColorTranslator.FromHtml(trigger.ColorHex);
            using var fill = new SolidBrush(fillColor);
            using var border = new Pen(Color.FromArgb(111, 98, 65), highlighted ? 4f : 2f);
            graphics.FillRectangle(fill, trigger.Rect);
            graphics.DrawRectangle(border, trigger.Rect);
            DrawCenteredText(graphics, trigger.Label, triggerFont, titleBrush, trigger.Rect);
        }

        graphics.FillRectangle(statusBrush, layout.StatusRect);
        graphics.DrawRectangle(statusBorderPen, layout.StatusRect);
        DrawCenteredText(graphics, latestStatusText, statusFont, titleBrush, layout.StatusRect);

        DrawCenteredText(
            graphics,
            "Click a target, press F1/F2/F3, or press Esc to close this governed self-test surface.",
            footerFont,
            metaBrush,
            layout.FooterRect);
    }

    private static Color Lighten(Color color, double amount)
    {
        var bounded = Math.Max(0d, Math.Min(1d, amount));
        var red = color.R + ((255 - color.R) * bounded);
        var green = color.G + ((255 - color.G) * bounded);
        var blue = color.B + ((255 - color.B) * bounded);
        return Color.FromArgb(color.A, (int)Math.Round(red, 0), (int)Math.Round(green, 0), (int)Math.Round(blue, 0));
    }

    private sealed record LayoutMetrics(
        int Width,
        int Height,
        CornerMarker[] CornerMarkers,
        Rectangle StripRect,
        Rectangle TitleRect,
        Rectangle StopwatchRect,
        SurfaceElement[] Labels,
        SurfaceElement[] ClickTargets,
        SurfaceElement[] Triggers,
        Rectangle StatusRect,
        Rectangle FooterRect);

    private sealed record CornerMarker(string Id, Rectangle Rect, int InsetPixels);

    private sealed record SurfaceElement(string Id, string Label, Rectangle Rect, string ColorHex, string? KeyBinding = null);
}
