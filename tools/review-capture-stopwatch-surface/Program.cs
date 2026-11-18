using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Text;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Windows.Forms;

ApplicationConfiguration.Initialize();
NativeMethods.SetProcessDPIAware();
Application.Run(new StopwatchSurfaceForm());

internal static class NativeMethods
{
    [DllImport("user32.dll")]
    internal static extern bool SetProcessDPIAware();

    [DllImport("winmm.dll", EntryPoint = "timeBeginPeriod")]
    internal static extern uint TimeBeginPeriod(uint milliseconds);

    [DllImport("winmm.dll", EntryPoint = "timeEndPeriod")]
    internal static extern uint TimeEndPeriod(uint milliseconds);
}

internal sealed class StopwatchSurfaceForm : Form
{
    private static readonly string SurfaceMetadataPath = Path.Combine(
        ResolveViHistorySuiteWindowsRoot(),
        "review-capture-stopwatch-surface",
        "surface-metadata.json");
    private readonly Stopwatch stopwatch = Stopwatch.StartNew();
    private readonly System.Windows.Forms.Timer timer = new() { Interval = 1 };
    private readonly Screen primaryScreen = Screen.PrimaryScreen ?? throw new InvalidOperationException("Primary screen is unavailable.");
    private int latestCentiseconds = -1;
    private string latestTimeText = "00:00:00.00";
    private string latestBitStream = "1010010100000000000000000000000000000000";
    private double layoutScale = 1.0d;

    internal StopwatchSurfaceForm()
    {
        Text = "VIHS Review Capture Stopwatch";
        StartPosition = FormStartPosition.Manual;
        Bounds = primaryScreen.Bounds;
        BackColor = Color.White;
        FormBorderStyle = FormBorderStyle.None;
        KeyPreview = true;
        TopMost = true;
        WindowState = FormWindowState.Normal;
        AutoScaleMode = AutoScaleMode.None;
        DoubleBuffered = true;
        SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.UserPaint | ControlStyles.OptimizedDoubleBuffer, true);

        timer.Tick += (_, _) =>
        {
            if (UpdateStopwatchState())
            {
                Refresh();
            }
        };

        Shown += (_, _) =>
        {
            UpdateLayoutScale();
            NativeMethods.TimeBeginPeriod(1);
            UpdateStopwatchState();
            Refresh();
            WriteSurfaceMetadata();
            timer.Start();
        };

        Resize += (_, _) =>
        {
            UpdateLayoutScale();
            UpdateStopwatchState();
            Refresh();
            WriteSurfaceMetadata();
        };

        Paint += (_, eventArgs) => DrawStopwatchSurface(eventArgs.Graphics);
        KeyDown += (_, eventArgs) =>
        {
            if (eventArgs.KeyCode == Keys.Escape)
            {
                Close();
            }
        };
        FormClosed += (_, _) =>
        {
            timer.Stop();
            timer.Dispose();
            NativeMethods.TimeEndPeriod(1);
        };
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

    private LayoutMetrics GetLayoutMetrics()
    {
        var width = Math.Max(640, (int)Math.Floor(primaryScreen.Bounds.Width / layoutScale));
        var height = Math.Max(480, (int)Math.Floor(primaryScreen.Bounds.Height / layoutScale));
        var horizontalPadding = (int)Math.Round(width * 0.07d, 0);
        var stripTop = (int)Math.Round(height * 0.07d, 0);
        var stripHeight = (int)Math.Round(height * 0.09d, 0);
        var stripRect = new Rectangle(
            horizontalPadding,
            stripTop,
            Math.Max(320, width - (horizontalPadding * 2)),
            Math.Max(24, stripHeight));
        var timeTop = stripRect.Bottom + (int)Math.Round(height * 0.14d, 0);
        var timeRect = new Rectangle(
            horizontalPadding,
            timeTop,
            Math.Max(320, width - (horizontalPadding * 2)),
            (int)Math.Round(height * 0.24d, 0));
        var unitsRect = new Rectangle(
            horizontalPadding,
            timeRect.Bottom + (int)Math.Round(height * 0.04d, 0),
            timeRect.Width,
            (int)Math.Round(height * 0.07d, 0));
        var hintRect = new Rectangle(
            horizontalPadding,
            height - (int)Math.Round(height * 0.09d, 0),
            timeRect.Width,
            (int)Math.Round(height * 0.05d, 0));

        return new LayoutMetrics(width, height, stripRect, timeRect, unitsRect, hintRect);
    }

    private static string ResolveViHistorySuiteWindowsRoot()
    {
        var overrideRoot = Environment.GetEnvironmentVariable("MPRR_VHS_WINDOWS_ROOT");
        return string.IsNullOrWhiteSpace(overrideRoot)
            ? Path.Combine(Path.GetTempPath(), "vi-history-suite")
            : overrideRoot.Trim();
    }

    private void WriteSurfaceMetadata()
    {
        var layout = GetLayoutMetrics();
        Directory.CreateDirectory(Path.GetDirectoryName(SurfaceMetadataPath)!);
        var payload = new
        {
            updatedAtUtc = DateTimeOffset.UtcNow.ToString("o"),
            screenBounds = new
            {
                width = primaryScreen.Bounds.Width,
                height = primaryScreen.Bounds.Height,
                x = primaryScreen.Bounds.X,
                y = primaryScreen.Bounds.Y
            },
            layoutScale,
            logicalSurface = new
            {
                width = layout.Width,
                height = layout.Height
            },
            stripRect = new
            {
                x = layout.StripRect.X,
                y = layout.StripRect.Y,
                width = layout.StripRect.Width,
                height = layout.StripRect.Height
            }
        };
        File.WriteAllText(
            SurfaceMetadataPath,
            JsonSerializer.Serialize(payload, new JsonSerializerOptions { WriteIndented = true }) + Environment.NewLine);
    }

    private void UpdateLayoutScale()
    {
        using var graphics = CreateGraphics();
        var clipBounds = graphics.VisibleClipBounds;
        var clipWidth = Math.Max(1.0d, clipBounds.Width);
        var clipHeight = Math.Max(1.0d, clipBounds.Height);
        var widthScale = clipWidth / primaryScreen.Bounds.Width;
        var heightScale = clipHeight / primaryScreen.Bounds.Height;
        layoutScale = Math.Max(1.0d, Math.Round(Math.Max(widthScale, heightScale), 4));
    }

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

    private void DrawStopwatchSurface(Graphics graphics)
    {
        var layout = GetLayoutMetrics();
        graphics.Clear(Color.White);
        graphics.SmoothingMode = SmoothingMode.HighQuality;
        graphics.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;

        const string sampleTime = "88:88:88.88";
        var timeFontSize = GetFitFontSize(
            sampleTime,
            "Arial",
            FontStyle.Bold,
            156d,
            72d,
            layout.TimeRect.Width * 0.98d,
            layout.TimeRect.Height * 0.95d);
        var unitsFontSize = Math.Max(18, (int)Math.Round(timeFontSize / 4.4d, 0));
        var hintFontSize = Math.Max(12, (int)Math.Round(timeFontSize / 9.5d, 0));

        using var timeFont = new Font("Arial", timeFontSize, FontStyle.Bold, GraphicsUnit.Pixel);
        using var unitsFont = new Font("Segoe UI", unitsFontSize, FontStyle.Regular, GraphicsUnit.Pixel);
        using var hintFont = new Font("Segoe UI", hintFontSize, FontStyle.Regular, GraphicsUnit.Pixel);
        using var timeBrush = new SolidBrush(Color.FromArgb(24, 24, 27));
        using var metaBrush = new SolidBrush(Color.FromArgb(48, 48, 48));
        using var hintBrush = new SolidBrush(Color.FromArgb(96, 96, 96));
        using var stripBackgroundBrush = new SolidBrush(Color.FromArgb(224, 224, 224));

        graphics.FillRectangle(stripBackgroundBrush, layout.StripRect);
        var cellWidth = layout.StripRect.Width / (double)latestBitStream.Length;
        for (var index = 0; index < latestBitStream.Length; index += 1)
        {
            var left = layout.StripRect.Left + (int)Math.Floor(index * cellWidth);
            var right = layout.StripRect.Left + (int)Math.Ceiling((index + 1) * cellWidth);
            var rectangle = new Rectangle(
                left,
                layout.StripRect.Top,
                Math.Max(1, right - left),
                layout.StripRect.Height);
            graphics.FillRectangle(latestBitStream[index] == '1' ? Brushes.Black : Brushes.White, rectangle);
        }

        DrawCenteredText(graphics, latestTimeText, timeFont, timeBrush, layout.TimeRect);
        DrawCenteredText(graphics, "hr          min          sec", unitsFont, metaBrush, layout.UnitsRect);
        DrawCenteredText(graphics, "Esc closes this governed stopwatch surface.", hintFont, hintBrush, layout.HintRect);
    }

    private sealed record LayoutMetrics(
        int Width,
        int Height,
        Rectangle StripRect,
        Rectangle TimeRect,
        Rectangle UnitsRect,
        Rectangle HintRect);
}
