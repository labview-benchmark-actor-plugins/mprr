using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Text;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Windows.Forms;

ApplicationConfiguration.Initialize();
NativeMethods.SetProcessDPIAware();
Application.Run(new CalibrationSurfaceForm());

internal static class NativeMethods
{
    [DllImport("user32.dll")]
    internal static extern bool SetProcessDPIAware();
}

internal sealed class CalibrationSurfaceForm : Form
{
    private static readonly string SurfaceMetadataPath = Path.Combine(
        ResolveViHistorySuiteWindowsRoot(),
        "review-capture-calibration-surface",
        "surface-metadata.json");
    private const string SurfaceId = "windows-host-primary-monitor-calibration-surface";
    private readonly Screen primaryScreen = Screen.PrimaryScreen ?? throw new InvalidOperationException("Primary screen is unavailable.");

    private static readonly CalibrationMarkerDefinition[] MarkerDefinitions =
    [
        new("top-left", "top-left", 0.00d, 0.00d, 0.09d, 0.10d, Color.FromArgb(220, 30, 30)),
        new("top-center", "top-center", 0.455d, 0.00d, 0.09d, 0.10d, Color.FromArgb(245, 130, 32)),
        new("top-right", "top-right", 0.91d, 0.00d, 0.09d, 0.10d, Color.FromArgb(24, 170, 52)),
        new("right-center", "right-center", 0.91d, 0.45d, 0.09d, 0.10d, Color.FromArgb(24, 188, 216)),
        new("bottom-right", "bottom-right", 0.91d, 0.90d, 0.09d, 0.10d, Color.FromArgb(236, 214, 31)),
        new("bottom-center", "bottom-center", 0.455d, 0.90d, 0.09d, 0.10d, Color.FromArgb(188, 64, 214)),
        new("bottom-left", "bottom-left", 0.00d, 0.90d, 0.09d, 0.10d, Color.FromArgb(45, 96, 227)),
        new("left-center", "left-center", 0.00d, 0.45d, 0.09d, 0.10d, Color.FromArgb(117, 48, 198))
    ];

    internal CalibrationSurfaceForm()
    {
        Text = "VIHS Review Capture Calibration";
        StartPosition = FormStartPosition.Manual;
        Bounds = primaryScreen.Bounds;
        BackColor = Color.White;
        FormBorderStyle = FormBorderStyle.None;
        TopMost = true;
        WindowState = FormWindowState.Normal;
        AutoScaleMode = AutoScaleMode.None;
        DoubleBuffered = true;
        KeyPreview = true;
        SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.UserPaint | ControlStyles.OptimizedDoubleBuffer, true);

        Shown += (_, _) =>
        {
            WriteSurfaceMetadata();
            Refresh();
        };

        Resize += (_, _) =>
        {
            WriteSurfaceMetadata();
            Refresh();
        };

        Paint += (_, eventArgs) => DrawCalibrationSurface(eventArgs.Graphics);
        KeyDown += (_, eventArgs) =>
        {
            if (eventArgs.KeyCode == Keys.Escape)
            {
                Close();
            }
        };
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
        Directory.CreateDirectory(Path.GetDirectoryName(SurfaceMetadataPath)!);
        var payload = new
        {
            schemaVersion = "review-capture-calibration-surface-v1",
            updatedAtUtc = DateTimeOffset.UtcNow.ToString("o"),
            surfaceId = SurfaceId,
            screenBounds = new
            {
                x = primaryScreen.Bounds.X,
                y = primaryScreen.Bounds.Y,
                width = primaryScreen.Bounds.Width,
                height = primaryScreen.Bounds.Height
            },
            maximumColorDistance = 60d,
            markers = MarkerDefinitions.Select(marker => new
            {
                id = marker.Id,
                role = marker.Role,
                relativeLeft = marker.RelativeLeft,
                relativeTop = marker.RelativeTop,
                relativeWidth = marker.RelativeWidth,
                relativeHeight = marker.RelativeHeight,
                expectedColorRgb = new
                {
                    r = marker.Color.R,
                    g = marker.Color.G,
                    b = marker.Color.B
                }
            }).ToArray()
        };

        File.WriteAllText(
            SurfaceMetadataPath,
            JsonSerializer.Serialize(payload, new JsonSerializerOptions { WriteIndented = true }) + Environment.NewLine);
    }

    private static Rectangle ResolveMarkerRectangle(Rectangle surfaceBounds, CalibrationMarkerDefinition marker)
    {
        var left = (int)Math.Round(surfaceBounds.Width * marker.RelativeLeft, MidpointRounding.AwayFromZero);
        var top = (int)Math.Round(surfaceBounds.Height * marker.RelativeTop, MidpointRounding.AwayFromZero);
        var width = Math.Max(12, (int)Math.Round(surfaceBounds.Width * marker.RelativeWidth, MidpointRounding.AwayFromZero));
        var height = Math.Max(12, (int)Math.Round(surfaceBounds.Height * marker.RelativeHeight, MidpointRounding.AwayFromZero));
        var clampedLeft = Math.Clamp(left, 0, Math.Max(0, surfaceBounds.Width - width));
        var clampedTop = Math.Clamp(top, 0, Math.Max(0, surfaceBounds.Height - height));
        return new Rectangle(clampedLeft, clampedTop, width, height);
    }

    private void DrawCalibrationSurface(Graphics graphics)
    {
        var bounds = new Rectangle(Point.Empty, primaryScreen.Bounds.Size);
        graphics.Clear(Color.White);
        graphics.SmoothingMode = SmoothingMode.HighQuality;
        graphics.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;

        using var borderPen = new Pen(Color.Black, Math.Max(6f, primaryScreen.Bounds.Width / 240f));
        graphics.DrawRectangle(borderPen, bounds);

        foreach (var marker in MarkerDefinitions)
        {
            var markerRect = ResolveMarkerRectangle(bounds, marker);
            using var markerBrush = new SolidBrush(marker.Color);
            graphics.FillRectangle(markerBrush, markerRect);
            using var markerBorderPen = new Pen(Color.Black, Math.Max(2f, borderPen.Width / 3f));
            graphics.DrawRectangle(markerBorderPen, markerRect);
        }

        var centerRect = new Rectangle(
            (int)Math.Round(bounds.Width * 0.18d, MidpointRounding.AwayFromZero),
            (int)Math.Round(bounds.Height * 0.26d, MidpointRounding.AwayFromZero),
            (int)Math.Round(bounds.Width * 0.64d, MidpointRounding.AwayFromZero),
            (int)Math.Round(bounds.Height * 0.38d, MidpointRounding.AwayFromZero));

        var titleFontSize = Math.Max(42, (int)Math.Round(bounds.Height * 0.085d, MidpointRounding.AwayFromZero));
        var detailFontSize = Math.Max(20, (int)Math.Round(bounds.Height * 0.032d, MidpointRounding.AwayFromZero));
        using var titleFont = new Font("Segoe UI", titleFontSize, FontStyle.Bold, GraphicsUnit.Pixel);
        using var detailFont = new Font("Segoe UI", detailFontSize, FontStyle.Regular, GraphicsUnit.Pixel);
        using var titleBrush = new SolidBrush(Color.FromArgb(24, 24, 27));
        using var detailBrush = new SolidBrush(Color.FromArgb(70, 70, 74));
        using var stringFormat = new StringFormat
        {
            Alignment = StringAlignment.Center,
            LineAlignment = StringAlignment.Center
        };

        graphics.DrawString("VIHS CAPTURE CALIBRATION", titleFont, titleBrush, centerRect, stringFormat);

        var detailRect = new Rectangle(centerRect.X, centerRect.Bottom + (int)Math.Round(bounds.Height * 0.04d, MidpointRounding.AwayFromZero), centerRect.Width, (int)Math.Round(bounds.Height * 0.10d, MidpointRounding.AwayFromZero));
        graphics.DrawString(
            "All eight edge fiducials and the full black border must remain visible.",
            detailFont,
            detailBrush,
            detailRect,
            stringFormat);
    }
}

internal sealed record CalibrationMarkerDefinition(
    string Id,
    string Role,
    double RelativeLeft,
    double RelativeTop,
    double RelativeWidth,
    double RelativeHeight,
    Color Color);
