using System.Diagnostics;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;

var options = CliOptions.Parse(args);
if (options.HelpRequested)
{
    Console.WriteLine(CliOptions.GetUsage());
    return;
}

try
{
    var engine = new ReviewCaptureEngine();
    var summary = engine.Run(options);
    Console.WriteLine(JsonSerializer.Serialize(CaptureSummaryConsolePayload.From(summary), ReviewCaptureEngine.JsonOptions));
}
catch (Exception error)
{
    Console.Error.WriteLine(error.Message);
    Environment.ExitCode = 1;
}

internal sealed record CliOptions
{
    public bool HelpRequested { get; init; }
    public string? OutputDirectory { get; init; }
    public string? RunId { get; init; }
    public string? AttemptId { get; init; }
    public string? SurfaceId { get; init; }
    public string? ValidationSinkId { get; init; }
    public string? FfmpegPath { get; init; }
    public string? FfmpegArgsJson { get; init; }
    public double? TargetFps { get; init; }
    public double? DurationSeconds { get; init; }
    public string? StopFile { get; init; }
    public bool EmitDerivedVideo { get; init; }
    public string? RunSchemaVersion { get; init; }
    public string? ExpectedCaptureGeometryJson { get; init; }
    public string? SetupProfilePath { get; init; }
    public double? MaxRamMiB { get; init; }
    public int? TargetTailFrames { get; init; }
    public int? MinTailFrames { get; init; }

    public static string GetUsage()
    {
        return string.Join(
            Environment.NewLine,
            "Usage: dotnet ReviewCaptureEngine.dll --output-dir <path> --run-id <id> --attempt-id <id> --surface-id <id> --validation-sink-id <id> --ffmpeg-path <path> --target-fps <n> --ffmpeg-args-json <json-array> [--duration-seconds <n> | --stop-file <path>] [--max-ram-mib <n>] [--target-tail-frames <n>] [--min-tail-frames <n>] [--expected-capture-geometry-json <json-object>] [--setup-profile-path <path>] [--help]",
            "",
            "Capture one deterministic review-capture run, stage frames in RAM when available, sink them to deterministic disk names, and emit one frame ledger plus navigation indexes.",
            "",
            "Either --duration-seconds or --stop-file is required.",
            "",
            "The ffmpeg args JSON should contain only the source/input arguments, for example:",
            "  [\"-f\",\"lavfi\",\"-i\",\"testsrc=size=320x240:rate=30\"]"
        );
    }

    public static CliOptions Parse(string[] args)
    {
        var parsed = new CliOptions();

        for (var index = 0; index < args.Length; index += 1)
        {
            var current = args[index];

            string RequireValue(string flag)
            {
                if (index + 1 >= args.Length)
                {
                    throw new ArgumentException($"Missing value for {flag}.{Environment.NewLine}{Environment.NewLine}{GetUsage()}");
                }

                index += 1;
                return args[index];
            }

            switch (current)
            {
                case "--help":
                case "-h":
                    parsed = parsed with { HelpRequested = true };
                    break;
                case "--output-dir":
                    parsed = parsed with { OutputDirectory = Path.GetFullPath(RequireValue("--output-dir")) };
                    break;
                case "--run-id":
                    parsed = parsed with { RunId = RequireValue("--run-id") };
                    break;
                case "--attempt-id":
                    parsed = parsed with { AttemptId = RequireValue("--attempt-id") };
                    break;
                case "--surface-id":
                    parsed = parsed with { SurfaceId = RequireValue("--surface-id") };
                    break;
                case "--validation-sink-id":
                    parsed = parsed with { ValidationSinkId = RequireValue("--validation-sink-id") };
                    break;
                case "--ffmpeg-path":
                    parsed = parsed with { FfmpegPath = RequireValue("--ffmpeg-path") };
                    break;
                case "--ffmpeg-args-json":
                    parsed = parsed with { FfmpegArgsJson = RequireValue("--ffmpeg-args-json") };
                    break;
                case "--target-fps":
                    parsed = parsed with { TargetFps = double.Parse(RequireValue("--target-fps"), CultureInfo.InvariantCulture) };
                    break;
                case "--duration-seconds":
                    parsed = parsed with { DurationSeconds = double.Parse(RequireValue("--duration-seconds"), CultureInfo.InvariantCulture) };
                    break;
                case "--stop-file":
                    parsed = parsed with { StopFile = Path.GetFullPath(RequireValue("--stop-file")) };
                    break;
                case "--emit-derived-video":
                    parsed = parsed with { EmitDerivedVideo = ParseBooleanFlag(RequireValue("--emit-derived-video"), "--emit-derived-video") };
                    break;
                case "--run-schema-version":
                    parsed = parsed with { RunSchemaVersion = RequireValue("--run-schema-version") };
                    break;
                case "--expected-capture-geometry-json":
                    parsed = parsed with { ExpectedCaptureGeometryJson = RequireValue("--expected-capture-geometry-json") };
                    break;
                case "--setup-profile-path":
                    parsed = parsed with { SetupProfilePath = Path.GetFullPath(RequireValue("--setup-profile-path")) };
                    break;
                case "--max-ram-mib":
                    parsed = parsed with { MaxRamMiB = double.Parse(RequireValue("--max-ram-mib"), CultureInfo.InvariantCulture) };
                    break;
                case "--target-tail-frames":
                    parsed = parsed with { TargetTailFrames = int.Parse(RequireValue("--target-tail-frames"), CultureInfo.InvariantCulture) };
                    break;
                case "--min-tail-frames":
                    parsed = parsed with { MinTailFrames = int.Parse(RequireValue("--min-tail-frames"), CultureInfo.InvariantCulture) };
                    break;
                default:
                    throw new ArgumentException($"Unknown argument: {current}{Environment.NewLine}{Environment.NewLine}{GetUsage()}");
            }
        }

        if (parsed.HelpRequested)
        {
            return parsed;
        }

        var missing = new[]
        {
            (parsed.OutputDirectory, "--output-dir"),
            (parsed.RunId, "--run-id"),
            (parsed.AttemptId, "--attempt-id"),
            (parsed.SurfaceId, "--surface-id"),
            (parsed.ValidationSinkId, "--validation-sink-id"),
            (parsed.FfmpegPath, "--ffmpeg-path"),
            (parsed.FfmpegArgsJson, "--ffmpeg-args-json")
        }.Where(entry => string.IsNullOrWhiteSpace(entry.Item1)).Select(entry => entry.Item2).ToArray();

        if (parsed.DurationSeconds is null && string.IsNullOrWhiteSpace(parsed.StopFile))
        {
            throw new ArgumentException($"One of --duration-seconds or --stop-file is required.{Environment.NewLine}{Environment.NewLine}{GetUsage()}");
        }

        if (parsed.DurationSeconds is not null && !string.IsNullOrWhiteSpace(parsed.StopFile))
        {
            throw new ArgumentException($"--duration-seconds and --stop-file cannot be used together.{Environment.NewLine}{Environment.NewLine}{GetUsage()}");
        }

        if (missing.Length > 0 || parsed.TargetFps is null)
        {
            throw new ArgumentException(
                $"Missing required arguments: {string.Join(", ", missing.Concat(parsed.TargetFps is null ? ["--target-fps"] : []))}.{Environment.NewLine}{Environment.NewLine}{GetUsage()}");
        }

        if (!double.IsFinite(parsed.TargetFps.Value) || parsed.TargetFps.Value <= 0d)
        {
            throw new ArgumentException("--target-fps must be greater than zero.");
        }

        if (parsed.MaxRamMiB is not null && (!double.IsFinite(parsed.MaxRamMiB.Value) || parsed.MaxRamMiB.Value <= 0d))
        {
            throw new ArgumentException("--max-ram-mib must be greater than zero.");
        }

        if (parsed.TargetTailFrames is not null && parsed.TargetTailFrames.Value <= 0)
        {
            throw new ArgumentException("--target-tail-frames must be greater than zero.");
        }

        if (parsed.MinTailFrames is not null && parsed.MinTailFrames.Value <= 0)
        {
            throw new ArgumentException("--min-tail-frames must be greater than zero.");
        }

        var resolvedTargetTailFrames = parsed.TargetTailFrames ?? ComputeDefaultTailFrames(parsed.TargetFps.Value, 10d);
        var resolvedMinTailFrames = parsed.MinTailFrames ?? ComputeDefaultTailFrames(parsed.TargetFps.Value, 5d);
        if (resolvedMinTailFrames > resolvedTargetTailFrames)
        {
            throw new ArgumentException("--min-tail-frames cannot exceed --target-tail-frames.");
        }

        return parsed with
        {
            RunSchemaVersion = string.IsNullOrWhiteSpace(parsed.RunSchemaVersion)
                ? (string.IsNullOrWhiteSpace(parsed.StopFile) ? "review-capture-benchmark-run-v1" : "review-capture-attempt-run-v1")
                : parsed.RunSchemaVersion,
            MaxRamMiB = parsed.MaxRamMiB ?? 512d,
            TargetTailFrames = resolvedTargetTailFrames,
            MinTailFrames = resolvedMinTailFrames
        };
    }

    private static int ComputeDefaultTailFrames(double fps, double horizonSeconds)
    {
        return Math.Max(1, (int)Math.Ceiling(fps * horizonSeconds));
    }

    private static bool ParseBooleanFlag(string value, string flag)
    {
        if (bool.TryParse(value, out var parsed))
        {
            return parsed;
        }

        throw new ArgumentException($"Unsupported value for {flag}: {value}.");
    }
}

internal sealed class ReviewCaptureEngine
{
    internal static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        WriteIndented = true,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull
    };

    private static readonly JsonSerializerOptions JsonLineOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        WriteIndented = false,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull
    };

    private const int FrameIndexWidth = 12;
    private const int NominalTimeUsWidth = 12;
    private const int FrameChunkSize = 10000;
    private const long BytesPerMiB = 1024L * 1024L;
    private static readonly Regex ShowInfoRegex = new(@"n:\s*(\d+).*pts_time:([0-9.]+)", RegexOptions.Compiled);

    public CaptureSummary Run(CliOptions options)
    {
        var ffmpegRuntime = ResolveFfmpegRuntime(options.FfmpegPath!);
        if (!File.Exists(ffmpegRuntime.InvocationPath))
        {
            throw new InvalidOperationException($"ffmpeg path does not exist: {ffmpegRuntime.InvocationPath}");
        }

        var targetFps = options.TargetFps!.Value;
        var durationSeconds = options.DurationSeconds;
        var stopFilePath = options.StopFile;
        if (durationSeconds is not null && durationSeconds.Value < targetFps * 2d)
        {
            throw new InvalidOperationException(
                $"duration-seconds {durationSeconds.Value:F3} is below the governed minimum {targetFps * 2d:F3} for {targetFps:F3} fps.");
        }

        var ffmpegArgs = JsonSerializer.Deserialize<string[]>(options.FfmpegArgsJson!, JsonOptions);
        if (ffmpegArgs is null || ffmpegArgs.Length == 0)
        {
            throw new InvalidOperationException("ffmpeg-args-json must deserialize into a non-empty string array.");
        }

        var expectedCaptureGeometry = ParseExpectedCaptureGeometry(options.ExpectedCaptureGeometryJson);
        var bufferGovernor = new BufferGovernor
        {
            MaxRamMiB = options.MaxRamMiB!.Value,
            MaxRamBytes = Convert.ToInt64(Math.Floor(options.MaxRamMiB.Value * BytesPerMiB)),
            TargetTailFrames = options.TargetTailFrames!.Value,
            MinTailFrames = options.MinTailFrames!.Value
        };

        var outputDirectory = options.OutputDirectory!;
        var framesDirectory = Path.Combine(outputDirectory, "frames");
        PrepareCleanDirectory(framesDirectory);
        var staging = PrepareFrameStagingDirectory(options.RunId!, outputDirectory);
        var captureMode = string.IsNullOrWhiteSpace(stopFilePath) ? "bounded-duration" : "until-stop-file";
        var sampleStartedAtUtc = DateTimeOffset.UtcNow;

        var frameLedgerPath = Path.Combine(outputDirectory, "frame-ledger.jsonl");
        var attemptSummaryPath = Path.Combine(outputDirectory, "attempt-summary.json");
        var tailIndexPath = Path.Combine(outputDirectory, "tail-index.json");
        var transitionIndexPath = Path.Combine(outputDirectory, "transition-index.json");
        var stateIndexPath = Path.Combine(outputDirectory, "state-index.json");
        var setupProfile = LoadSetupProfileReference(options.SetupProfilePath, outputDirectory);

        Directory.CreateDirectory(outputDirectory);
        File.WriteAllText(frameLedgerPath, string.Empty);
        WriteEmptyDerivedIndex(transitionIndexPath, "review-capture-transition-index-v1", options);
        WriteEmptyDerivedIndex(stateIndexPath, "review-capture-state-index-v1", options);

        var sink = new FrameSink(
            outputDirectory,
            options,
            targetFps,
            captureMode,
            expectedCaptureGeometry,
            bufferGovernor,
            staging.Mode,
            framesDirectory,
            frameLedgerPath,
            attemptSummaryPath,
            tailIndexPath,
            transitionIndexPath,
            stateIndexPath,
            setupProfile);
        sink.WriteLiveArtifacts("capturing");

        var outputPattern = ffmpegRuntime.UseWindowsOutputPaths
            ? CombineWindowsPath(TranslateLinuxPathToWindows(staging.CaptureFramesDirectory), $"capture-%0{FrameIndexWidth}d.png")
            : Path.Combine(staging.CaptureFramesDirectory, $"capture-%0{FrameIndexWidth}d.png");
        var ffmpegInvocation = new List<string>(ffmpegArgs)
        {
            "-y"
        };
        if (durationSeconds is not null)
        {
            ffmpegInvocation.Add("-t");
            ffmpegInvocation.Add(durationSeconds.Value.ToString("0.###", CultureInfo.InvariantCulture));
        }
        ffmpegInvocation.Add("-vf");
        ffmpegInvocation.Add($"fps={targetFps.ToString("0.###", CultureInfo.InvariantCulture)},showinfo");
        ffmpegInvocation.Add("-start_number");
        ffmpegInvocation.Add("0");
        ffmpegInvocation.Add(outputPattern);

        using var process = new Process();
        process.StartInfo.FileName = ffmpegRuntime.InvocationPath;
        process.StartInfo.WorkingDirectory = ffmpegRuntime.UseWindowsOutputPaths ? "/mnt/c" : outputDirectory;
        process.StartInfo.RedirectStandardError = true;
        process.StartInfo.RedirectStandardOutput = true;
        process.StartInfo.RedirectStandardInput = true;
        process.StartInfo.UseShellExecute = false;
        foreach (var argument in ffmpegInvocation)
        {
            process.StartInfo.ArgumentList.Add(argument);
        }

        try
        {
            process.Start();
            var stdoutTask = process.StandardOutput.ReadToEndAsync();
            var stderrTask = process.StandardError.ReadToEndAsync();
            var sinkTask = Task.Run(() => DrainStagingFrames(process, staging, sink));

            if (!string.IsNullOrWhiteSpace(stopFilePath))
            {
                WaitForStopSignal(process, stopFilePath);
            }

            process.WaitForExit();
            stdoutTask.GetAwaiter().GetResult();
            var stderr = stderrTask.GetAwaiter().GetResult();
            sinkTask.GetAwaiter().GetResult();

            if (process.ExitCode != 0)
            {
                throw new InvalidOperationException(
                    $"ffmpeg exited with code {process.ExitCode} for run {options.RunId}.");
            }

            var observedFrames = ParseObservedFrames(stderr);
            var provisionalFrames = sink.SealedFrames;
            if (provisionalFrames.Count == 0)
            {
                throw new InvalidOperationException($"No frames were captured for run {options.RunId}.");
            }

            if (observedFrames.Count < provisionalFrames.Count)
            {
                throw new InvalidOperationException(
                    $"Captured frame count {provisionalFrames.Count} exceeds showinfo count {observedFrames.Count} for run {options.RunId}.");
            }

            if (!Enumerable.Range(0, provisionalFrames.Count).All(observedFrames.ContainsKey))
            {
                throw new InvalidOperationException(
                    $"Observed frame indexes are not contiguous from zero through {provisionalFrames.Count - 1} for run {options.RunId}.");
            }

            var frameRecords = BuildFrameRecords(sampleStartedAtUtc, provisionalFrames, observedFrames);
            WriteFrameLedger(frameLedgerPath, frameRecords);
            var frameLedgerDiagnostics = BuildFrameLedgerDiagnostics(frameRecords, expectedCaptureGeometry);
            var bufferTelemetry = sink.BuildBufferTelemetry();
            var overallAuthorityStatus = ComputeOverallAuthorityStatus(frameLedgerDiagnostics.AuthorityStatus, bufferTelemetry);
            frameLedgerDiagnostics.AuthorityStatus = overallAuthorityStatus;

            sink.WriteFinalArtifacts(frameRecords, overallAuthorityStatus, bufferTelemetry);

            var manifest = new RunManifest
            {
                SchemaVersion = options.RunSchemaVersion!,
                RunId = options.RunId!,
                AttemptId = options.AttemptId!,
                SurfaceId = options.SurfaceId!,
                ValidationSinkId = options.ValidationSinkId!,
                TimestampSource = "ffmpeg-showinfo-relative-milliseconds",
                CaptureMode = captureMode,
                TargetFps = targetFps,
                SampleStartedAtUtc = sampleStartedAtUtc,
                ExpectedCaptureGeometry = expectedCaptureGeometry,
                BufferTelemetry = bufferTelemetry,
                FrameLedgerDiagnostics = frameLedgerDiagnostics,
                SetupProfile = setupProfile,
                AttemptSummaryPath = Path.GetRelativePath(outputDirectory, attemptSummaryPath).Replace('\\', '/'),
                FrameLedgerPath = Path.GetRelativePath(outputDirectory, frameLedgerPath).Replace('\\', '/'),
                TailIndexPath = Path.GetRelativePath(outputDirectory, tailIndexPath).Replace('\\', '/'),
                TransitionIndexPath = Path.GetRelativePath(outputDirectory, transitionIndexPath).Replace('\\', '/'),
                StateIndexPath = Path.GetRelativePath(outputDirectory, stateIndexPath).Replace('\\', '/'),
                Frames = frameRecords
            };

            var manifestPath = Path.Combine(outputDirectory, "run-manifest.json");
            File.WriteAllText(manifestPath, JsonSerializer.Serialize(manifest, JsonOptions));

            string? derivedVideoPath = null;
            if (options.EmitDerivedVideo)
            {
                derivedVideoPath = EmitDerivedVideo(ffmpegRuntime, outputDirectory, frameRecords, targetFps);
            }

            return new CaptureSummary
            {
                OutputDirectory = outputDirectory,
                ManifestPath = manifestPath,
                AttemptSummaryPath = attemptSummaryPath,
                FrameLedgerPath = frameLedgerPath,
                TailIndexPath = tailIndexPath,
                SetupProfilePath = setupProfile?.Path,
                FrameCount = frameRecords.Count,
                FirstFramePath = frameRecords[0].ImagePath,
                LastRelativeMilliseconds = frameRecords[^1].RelativeMilliseconds,
                StagingMode = bufferTelemetry.StagingMode,
                AuthorityStatus = overallAuthorityStatus,
                AuthoritativeFrameCount = frameLedgerDiagnostics.AuthoritativeFrameCount,
                NonAuthoritativeFrameCount = frameLedgerDiagnostics.NonAuthoritativeFrameCount,
                DiagnosticOnlyFrameCount = frameLedgerDiagnostics.DiagnosticOnlyFrameCount,
                FirstNonAuthoritativeFrameIndex = frameLedgerDiagnostics.FirstNonAuthoritativeFrameIndex,
                FirstDiagnosticOnlyFrameIndex = frameLedgerDiagnostics.FirstDiagnosticOnlyFrameIndex,
                VideoPath = derivedVideoPath,
                CaptureMode = captureMode,
                BufferTelemetry = bufferTelemetry
            };
        }
        finally
        {
            if (staging.RequiresCleanup && Directory.Exists(staging.CaptureFramesDirectory))
            {
                QueueBestEffortDirectoryCleanup(staging.CaptureFramesDirectory);
            }
        }
    }

    private static void DrainStagingFrames(Process process, FrameStaging staging, FrameSink sink)
    {
        var nextIndex = 0;
        var observedProcessExit = false;

        while (true)
        {
            var sourcePath = Path.Combine(staging.CaptureFramesDirectory, GetCaptureFrameFileName(nextIndex));
            if (File.Exists(sourcePath))
            {
                WaitUntilPngReady(sourcePath);
                sink.ObservePending(staging.CaptureFramesDirectory);
                sink.RegisterSealedFrame(SealFrame(sourcePath, nextIndex, sink.ExpectedCaptureGeometry, sink.TargetFps, sink.FramesDirectory, staging.Mode));
                nextIndex += 1;
                continue;
            }

            sink.ObservePending(staging.CaptureFramesDirectory);
            if (process.HasExited)
            {
                if (!observedProcessExit)
                {
                    observedProcessExit = true;
                    Thread.Sleep(150);
                    continue;
                }

                if (!Directory.EnumerateFiles(staging.CaptureFramesDirectory, "capture-*.png").Any())
                {
                    sink.MarkSealed();
                    return;
                }
            }

            Thread.Sleep(25);
        }
    }

    private static ProvisionalFrame SealFrame(
        string sourcePath,
        int index,
        CaptureGeometry? expectedCaptureGeometry,
        double targetFps,
        string framesDirectory,
        string stagingMode)
    {
        var nominalTimeUs = ComputeNominalTimeUs(index, targetFps);
        var destinationPath = BuildFinalFramePath(framesDirectory, index, nominalTimeUs);
        Directory.CreateDirectory(Path.GetDirectoryName(destinationPath)!);
        var sourceFileInfo = new FileInfo(sourcePath);
        var captureCompletedAtUtc = sourceFileInfo.LastWriteTimeUtc == DateTime.MinValue
            ? DateTimeOffset.UtcNow
            : new DateTimeOffset(DateTime.SpecifyKind(sourceFileInfo.LastWriteTimeUtc, DateTimeKind.Utc));

        var frameGeometry = ReadPngGeometry(sourcePath);
        var authorityReasons = new List<string>();
        var authorityClassification = "authoritative";

        if (expectedCaptureGeometry is null)
        {
            authorityClassification = "diagnostic-only";
            authorityReasons.Add("expected-capture-geometry-unavailable");
        }
        else if (
            frameGeometry.WidthPixels != expectedCaptureGeometry.WidthPixels ||
            frameGeometry.HeightPixels != expectedCaptureGeometry.HeightPixels)
        {
            authorityClassification = "non-authoritative";
            authorityReasons.Add(
                $"geometry-mismatch:{expectedCaptureGeometry.WidthPixels}x{expectedCaptureGeometry.HeightPixels}!={frameGeometry.WidthPixels}x{frameGeometry.HeightPixels}");
        }
        else
        {
            authorityReasons.Add("geometry-matched-expected-capture-surface");
        }

        if (string.Equals(stagingMode, "ram-spool", StringComparison.Ordinal))
        {
            File.Copy(sourcePath, destinationPath, overwrite: true);
            File.Delete(sourcePath);
        }
        else
        {
            File.Move(sourcePath, destinationPath, overwrite: true);
        }

        var flushTimestampUtc = DateTimeOffset.UtcNow;
        return new ProvisionalFrame
        {
            FrameIndex = index,
            NominalTimeUs = nominalTimeUs,
            ImagePath = Path.GetRelativePath(Path.GetDirectoryName(framesDirectory)!, destinationPath).Replace('\\', '/'),
            AbsoluteImagePath = destinationPath,
            Sha256 = ComputeSha256(destinationPath),
            ByteCount = new FileInfo(destinationPath).Length,
            Geometry = frameGeometry,
            AuthorityClassification = authorityClassification,
            AuthorityReasons = authorityReasons,
            CaptureCompletedAtUtc = captureCompletedAtUtc,
            FlushTimestampUtc = flushTimestampUtc
        };
    }

    private static IReadOnlyList<FrameRecord> BuildFrameRecords(
        DateTimeOffset sampleStartedAtUtc,
        IReadOnlyList<ProvisionalFrame> provisionalFrames,
        IReadOnlyDictionary<int, double> observedFrames)
    {
        var records = new List<FrameRecord>(provisionalFrames.Count);
        foreach (var provisional in provisionalFrames.OrderBy(frame => frame.FrameIndex))
        {
            var relativeMilliseconds = observedFrames[provisional.FrameIndex];
            var captureTimestampUtc = sampleStartedAtUtc.AddMilliseconds(relativeMilliseconds);
            records.Add(new FrameRecord
            {
                Index = provisional.FrameIndex,
                FrameIndex = provisional.FrameIndex,
                NominalTimeUs = provisional.NominalTimeUs,
                NominalRelativeMilliseconds = provisional.NominalTimeUs / 1000d,
                RelativeMilliseconds = relativeMilliseconds,
                CaptureTimestampUtc = captureTimestampUtc,
                FlushTimestampUtc = provisional.FlushTimestampUtc,
                FlushLatencyMilliseconds = Math.Max(0d, (provisional.FlushTimestampUtc - captureTimestampUtc).TotalMilliseconds),
                ImagePath = provisional.ImagePath,
                Sha256 = provisional.Sha256,
                ByteCount = provisional.ByteCount,
                Geometry = provisional.Geometry,
                AuthorityClassification = provisional.AuthorityClassification,
                AuthorityReasons = provisional.AuthorityReasons
            });
        }

        return records;
    }

    private static SetupProfileReference? LoadSetupProfileReference(string? setupProfilePath, string outputDirectory)
    {
        if (string.IsNullOrWhiteSpace(setupProfilePath))
        {
            return null;
        }

        var resolvedPath = Path.GetFullPath(setupProfilePath);
        if (!File.Exists(resolvedPath))
        {
            throw new InvalidOperationException($"setup profile path does not exist: {resolvedPath}");
        }

        var relativePath = Path.GetRelativePath(outputDirectory, resolvedPath).Replace('\\', '/');
        if (relativePath.Equals("..", StringComparison.Ordinal) || relativePath.StartsWith("../", StringComparison.Ordinal))
        {
            throw new InvalidOperationException("setup-profile-path must resolve inside the review-capture output directory.");
        }

        using var document = JsonDocument.Parse(File.ReadAllText(resolvedPath, Encoding.UTF8));
        var root = document.RootElement;
        return new SetupProfileReference
        {
            Path = relativePath,
            Sha256 = ComputeSha256(resolvedPath),
            SchemaVersion = TryGetString(root, "schemaVersion"),
            HostPlatform = TryGetString(root, "hostPlatform"),
            CapturedAtUtc = TryGetDateTimeOffset(root, "capturedAtUtc"),
            ObservedDriveLetters = ExtractObservedDriveLetters(root)
        };
    }

    private static FrameLedgerDiagnostics BuildFrameLedgerDiagnostics(
        IReadOnlyList<FrameRecord> frameRecords,
        CaptureGeometry? expectedCaptureGeometry)
    {
        var authoritativeFrameCount = frameRecords.Count(frame => string.Equals(frame.AuthorityClassification, "authoritative", StringComparison.Ordinal));
        var nonAuthoritativeFrameCount = frameRecords.Count(frame => string.Equals(frame.AuthorityClassification, "non-authoritative", StringComparison.Ordinal));
        var diagnosticOnlyFrameCount = frameRecords.Count(frame => string.Equals(frame.AuthorityClassification, "diagnostic-only", StringComparison.Ordinal));
        var firstNonAuthoritativeFrameIndex = frameRecords
            .Where(frame => string.Equals(frame.AuthorityClassification, "non-authoritative", StringComparison.Ordinal))
            .Select(frame => (int?)frame.FrameIndex)
            .FirstOrDefault();
        var firstDiagnosticOnlyFrameIndex = frameRecords
            .Where(frame => string.Equals(frame.AuthorityClassification, "diagnostic-only", StringComparison.Ordinal))
            .Select(frame => (int?)frame.FrameIndex)
            .FirstOrDefault();

        var monotonicRelativeMilliseconds = true;
        for (var index = 1; index < frameRecords.Count; index += 1)
        {
            if (frameRecords[index].RelativeMilliseconds <= frameRecords[index - 1].RelativeMilliseconds)
            {
                monotonicRelativeMilliseconds = false;
                break;
            }
        }

        var authorityStatus = nonAuthoritativeFrameCount > 0
            ? "non-authoritative"
            : diagnosticOnlyFrameCount > 0
                ? "diagnostic-only"
                : "authoritative";

        return new FrameLedgerDiagnostics
        {
            AuthorityStatus = authorityStatus,
            ExpectedCaptureGeometryProvided = expectedCaptureGeometry is not null,
            AuthoritativeFrameCount = authoritativeFrameCount,
            NonAuthoritativeFrameCount = nonAuthoritativeFrameCount,
            DiagnosticOnlyFrameCount = diagnosticOnlyFrameCount,
            FirstNonAuthoritativeFrameIndex = firstNonAuthoritativeFrameIndex,
            FirstDiagnosticOnlyFrameIndex = firstDiagnosticOnlyFrameIndex,
            MonotonicRelativeMilliseconds = monotonicRelativeMilliseconds,
            DistinctObservedGeometries = frameRecords
                .Select(frame => $"{frame.Geometry.WidthPixels}x{frame.Geometry.HeightPixels}")
                .Distinct(StringComparer.Ordinal)
                .OrderBy(value => value, StringComparer.Ordinal)
                .ToArray()
        };
    }

    private static string ComputeOverallAuthorityStatus(string frameAuthorityStatus, BufferTelemetry bufferTelemetry)
    {
        if (bufferTelemetry.OverflowEventCount > 0 || bufferTelemetry.EffectiveCapacityFrames < bufferTelemetry.MinTailFrames)
        {
            return "non-authoritative";
        }

        return frameAuthorityStatus;
    }

    private static void WriteFrameLedger(string frameLedgerPath, IReadOnlyList<FrameRecord> frameRecords)
    {
        using var writer = new StreamWriter(frameLedgerPath, append: false, Encoding.UTF8);
        foreach (var frame in frameRecords)
        {
            writer.WriteLine(JsonSerializer.Serialize(frame, JsonLineOptions));
        }
    }

    private static void WriteEmptyDerivedIndex(string outputPath, string schemaVersion, CliOptions options)
    {
        WriteJson(outputPath, new DerivedIndex
        {
            SchemaVersion = schemaVersion,
            RunId = options.RunId!,
            AttemptId = options.AttemptId!,
            SurfaceId = options.SurfaceId!,
            UpdatedAtUtc = DateTimeOffset.UtcNow,
            Entries = []
        });
    }

    private static Dictionary<int, double> ParseObservedFrames(string stderr)
    {
        var observedFrames = new Dictionary<int, double>();
        foreach (var line in (stderr ?? string.Empty).Split('\n', StringSplitOptions.RemoveEmptyEntries))
        {
            var match = ShowInfoRegex.Match(line);
            if (!match.Success)
            {
                continue;
            }

            var index = int.Parse(match.Groups[1].Value, CultureInfo.InvariantCulture);
            var ptsTimeSeconds = double.Parse(match.Groups[2].Value, CultureInfo.InvariantCulture);
            observedFrames[index] = ptsTimeSeconds * 1000d;
        }

        return observedFrames;
    }

    private static CaptureGeometry? ParseExpectedCaptureGeometry(string? json)
    {
        if (string.IsNullOrWhiteSpace(json))
        {
            return null;
        }

        try
        {
            var geometry = JsonSerializer.Deserialize<CaptureGeometry>(json, JsonOptions);
            if (geometry is null)
            {
                throw new InvalidOperationException("expected-capture-geometry-json resolved to null.");
            }

            if (geometry.WidthPixels <= 0 || geometry.HeightPixels <= 0)
            {
                throw new InvalidOperationException("expected-capture-geometry-json must contain positive widthPixels and heightPixels.");
            }

            return geometry;
        }
        catch (JsonException error)
        {
            throw new InvalidOperationException(
                $"expected-capture-geometry-json must be valid JSON: {error.Message}");
        }
    }

    private static void WaitForStopSignal(Process process, string stopFilePath)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(stopFilePath)!);
        while (!process.HasExited)
        {
            if (File.Exists(stopFilePath))
            {
                try
                {
                    process.StandardInput.WriteLine("q");
                    process.StandardInput.Flush();
                }
                catch
                {
                    // Best effort graceful stop.
                }
                return;
            }

            Thread.Sleep(250);
        }
    }

    private static string EmitDerivedVideo(
        FfmpegRuntime ffmpegRuntime,
        string outputDirectory,
        IReadOnlyList<FrameRecord> frames,
        double targetFps)
    {
        var videoPath = Path.Combine(outputDirectory, "review-capture.mp4");
        var emitFramesDirectory = Path.Combine(outputDirectory, ".video-emit-input");
        PrepareCleanDirectory(emitFramesDirectory);

        try
        {
            for (var index = 0; index < frames.Count; index += 1)
            {
                var sourcePath = Path.Combine(outputDirectory, frames[index].ImagePath.Replace('/', Path.DirectorySeparatorChar));
                var destinationPath = Path.Combine(emitFramesDirectory, $"frame-{index:D12}.png");
                File.Copy(sourcePath, destinationPath, overwrite: true);
            }

            var inputPattern = ffmpegRuntime.UseWindowsOutputPaths
                ? CombineWindowsPath(TranslateLinuxPathToWindows(emitFramesDirectory), "frame-%012d.png")
                : Path.Combine(emitFramesDirectory, "frame-%012d.png");
            var invocation = new List<string>
            {
                "-y",
                "-framerate",
                targetFps.ToString("0.###", CultureInfo.InvariantCulture),
                "-i",
                inputPattern,
                "-c:v",
                "libx264",
                "-pix_fmt",
                "yuv420p",
                "-movflags",
                "+faststart",
                ffmpegRuntime.UseWindowsOutputPaths ? TranslateLinuxPathToWindows(videoPath) : videoPath
            };

            using var process = new Process();
            process.StartInfo.FileName = ffmpegRuntime.InvocationPath;
            process.StartInfo.WorkingDirectory = ffmpegRuntime.UseWindowsOutputPaths ? "/mnt/c" : outputDirectory;
            process.StartInfo.RedirectStandardError = true;
            process.StartInfo.RedirectStandardOutput = true;
            process.StartInfo.UseShellExecute = false;
            foreach (var argument in invocation)
            {
                process.StartInfo.ArgumentList.Add(argument);
            }

            process.Start();
            var stdout = process.StandardOutput.ReadToEnd();
            var stderr = process.StandardError.ReadToEnd();
            process.WaitForExit();
            if (process.ExitCode != 0)
            {
                throw new InvalidOperationException(
                    $"ffmpeg video emit failed with code {process.ExitCode}: {(stderr + stdout).Trim()}");
            }

            return videoPath;
        }
        finally
        {
            if (Directory.Exists(emitFramesDirectory))
            {
                QueueBestEffortDirectoryCleanup(emitFramesDirectory);
            }
        }
    }

    private static void QueueBestEffortDirectoryCleanup(string directoryPath)
    {
        _ = Task.Run(() =>
        {
            try
            {
                Directory.Delete(directoryPath, recursive: true);
            }
            catch
            {
                // Best effort cleanup.
            }
        });
    }

    private static void PrepareCleanDirectory(string directoryPath)
    {
        if (Directory.Exists(directoryPath))
        {
            Directory.Delete(directoryPath, recursive: true);
        }

        Directory.CreateDirectory(directoryPath);
    }

    private static FrameStaging PrepareFrameStagingDirectory(string runId, string outputDirectory)
    {
        if (OperatingSystem.IsLinux() && Directory.Exists("/dev/shm"))
        {
            var stagingDirectory = Path.Combine("/dev/shm", "vihs-review-capture-engine", SanitizePathSegment(runId), "capture");
            PrepareCleanDirectory(stagingDirectory);
            return new FrameStaging
            {
                CaptureFramesDirectory = stagingDirectory,
                RequiresCleanup = true,
                Mode = "ram-spool"
            };
        }

        var diskStagingDirectory = Path.Combine(outputDirectory, ".capture-staging");
        PrepareCleanDirectory(diskStagingDirectory);
        return new FrameStaging
        {
            CaptureFramesDirectory = diskStagingDirectory,
            RequiresCleanup = true,
            Mode = "disk-direct"
        };
    }

    private static void WaitUntilPngReady(string filePath)
    {
        var deadline = DateTime.UtcNow.AddSeconds(5);
        while (true)
        {
            try
            {
                ReadPngGeometry(filePath);
                return;
            }
            catch when (DateTime.UtcNow < deadline)
            {
                Thread.Sleep(20);
            }
        }
    }

    private static string GetCaptureFrameFileName(int index)
    {
        return $"capture-{index.ToString($"D{FrameIndexWidth}", CultureInfo.InvariantCulture)}.png";
    }

    private static string BuildFinalFramePath(string framesDirectory, int index, long nominalTimeUs)
    {
        var lowerBound = (index / FrameChunkSize) * FrameChunkSize;
        var upperBound = lowerBound + FrameChunkSize - 1;
        var chunkDirectory = Path.Combine(
            framesDirectory,
            $"{lowerBound.ToString($"D{FrameIndexWidth}", CultureInfo.InvariantCulture)}-{upperBound.ToString($"D{FrameIndexWidth}", CultureInfo.InvariantCulture)}");
        var fileName =
            $"frame-{index.ToString($"D{FrameIndexWidth}", CultureInfo.InvariantCulture)}-t{nominalTimeUs.ToString($"D{NominalTimeUsWidth}", CultureInfo.InvariantCulture)}us.png";
        return Path.Combine(chunkDirectory, fileName);
    }

    private static long ComputeNominalTimeUs(int frameIndex, double targetFps)
    {
        var nominalMicroseconds = (decimal)frameIndex * 1_000_000m / (decimal)targetFps;
        return (long)Math.Round(nominalMicroseconds, MidpointRounding.AwayFromZero);
    }

    private static void WriteJson(string filePath, object value)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(filePath)!);
        File.WriteAllText(filePath, JsonSerializer.Serialize(value, JsonOptions));
    }

    private static string SanitizePathSegment(string value)
    {
        var invalidCharacters = Path.GetInvalidFileNameChars();
        var sanitized = new string(value.Select(character => invalidCharacters.Contains(character) ? '_' : character).ToArray());
        return string.IsNullOrWhiteSpace(sanitized) ? "capture-run" : sanitized;
    }

    private static FfmpegRuntime ResolveFfmpegRuntime(string providedPath)
    {
        if (OperatingSystem.IsLinux() && IsWindowsStylePath(providedPath))
        {
            return new FfmpegRuntime
            {
                InvocationPath = TranslateWindowsPathToLinux(providedPath),
                UseWindowsOutputPaths = true
            };
        }

        var absolutePath = Path.GetFullPath(providedPath);
        return new FfmpegRuntime
        {
            InvocationPath = absolutePath,
            UseWindowsOutputPaths = OperatingSystem.IsLinux() && absolutePath.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)
        };
    }

    private static bool IsWindowsStylePath(string value)
    {
        return Regex.IsMatch(value, @"^[A-Za-z]:\\");
    }

    private static string TranslateWindowsPathToLinux(string windowsPath)
    {
        using var process = new Process();
        process.StartInfo.FileName = "wslpath";
        process.StartInfo.ArgumentList.Add("-u");
        process.StartInfo.ArgumentList.Add(windowsPath);
        process.StartInfo.RedirectStandardOutput = true;
        process.StartInfo.RedirectStandardError = true;
        process.StartInfo.UseShellExecute = false;
        process.Start();
        var stdout = process.StandardOutput.ReadToEnd().Trim();
        var stderr = process.StandardError.ReadToEnd().Trim();
        process.WaitForExit();

        if (process.ExitCode != 0 || string.IsNullOrWhiteSpace(stdout))
        {
            throw new InvalidOperationException(
                $"wslpath -u failed for {windowsPath}: {stderr}");
        }

        return stdout;
    }

    private static string TranslateLinuxPathToWindows(string linuxPath)
    {
        using var process = new Process();
        process.StartInfo.FileName = "wslpath";
        process.StartInfo.ArgumentList.Add("-w");
        process.StartInfo.ArgumentList.Add(linuxPath);
        process.StartInfo.RedirectStandardOutput = true;
        process.StartInfo.RedirectStandardError = true;
        process.StartInfo.UseShellExecute = false;
        process.Start();
        var stdout = process.StandardOutput.ReadToEnd().Trim();
        var stderr = process.StandardError.ReadToEnd().Trim();
        process.WaitForExit();

        if (process.ExitCode != 0 || string.IsNullOrWhiteSpace(stdout))
        {
            throw new InvalidOperationException(
                $"wslpath -w failed for {linuxPath}: {stderr}");
        }

        return stdout;
    }

    private static string CombineWindowsPath(string left, string right)
    {
        return $"{left.TrimEnd('\\')}\\{right.TrimStart('\\')}";
    }

    private static string? TryGetString(JsonElement element, string propertyName)
    {
        if (!element.TryGetProperty(propertyName, out var property) || property.ValueKind != JsonValueKind.String)
        {
            return null;
        }

        return property.GetString();
    }

    private static DateTimeOffset? TryGetDateTimeOffset(JsonElement element, string propertyName)
    {
        var value = TryGetString(element, propertyName);
        if (string.IsNullOrWhiteSpace(value) || !DateTimeOffset.TryParse(value, CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out var parsed))
        {
            return null;
        }

        return parsed;
    }

    private static IReadOnlyList<string> ExtractObservedDriveLetters(JsonElement root)
    {
        if (!root.TryGetProperty("storageVolumes", out var storageVolumes) || storageVolumes.ValueKind != JsonValueKind.Array)
        {
            return [];
        }

        return storageVolumes
            .EnumerateArray()
            .Select(volume => TryGetString(volume, "driveLetter"))
            .Where(value => !string.IsNullOrWhiteSpace(value))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .OrderBy(value => value, StringComparer.OrdinalIgnoreCase)
            .Cast<string>()
            .ToArray();
    }

    private static string ComputeSha256(string filePath)
    {
        using var stream = File.OpenRead(filePath);
        var hash = SHA256.HashData(stream);
        return Convert.ToHexString(hash).ToLowerInvariant();
    }

    private static CaptureGeometry ReadPngGeometry(string filePath)
    {
        using var stream = File.OpenRead(filePath);
        Span<byte> header = stackalloc byte[24];
        var bytesRead = stream.Read(header);
        if (bytesRead < header.Length)
        {
            throw new InvalidOperationException($"PNG frame {filePath} is truncated before geometry could be read.");
        }

        byte[] pngSignature = [137, 80, 78, 71, 13, 10, 26, 10];
        for (var index = 0; index < pngSignature.Length; index += 1)
        {
            if (header[index] != pngSignature[index])
            {
                throw new InvalidOperationException($"Frame {filePath} is not a PNG image.");
            }
        }

        if (header[12] != (byte)'I' || header[13] != (byte)'H' || header[14] != (byte)'D' || header[15] != (byte)'R')
        {
            throw new InvalidOperationException($"Frame {filePath} is missing the PNG IHDR chunk.");
        }

        var width = ReadBigEndianInt32(header[16], header[17], header[18], header[19]);
        var height = ReadBigEndianInt32(header[20], header[21], header[22], header[23]);
        if (width <= 0 || height <= 0)
        {
            throw new InvalidOperationException($"Frame {filePath} has invalid PNG geometry {width}x{height}.");
        }

        return new CaptureGeometry
        {
            WidthPixels = width,
            HeightPixels = height
        };
    }

    private static int ReadBigEndianInt32(byte b0, byte b1, byte b2, byte b3)
    {
        return (b0 << 24) | (b1 << 16) | (b2 << 8) | b3;
    }
}

internal sealed class FrameSink
{
    private readonly string outputDirectory;
    private readonly CliOptions options;
    private readonly string captureMode;
    private readonly string stagingMode;
    private readonly BufferGovernor bufferGovernor;
    private readonly string attemptSummaryPath;
    private readonly string tailIndexPath;
    private readonly string transitionIndexPath;
    private readonly string stateIndexPath;
    private readonly SetupProfileReference? setupProfile;
    private readonly Queue<TailFrameReference> liveTail = new();
    private readonly List<ProvisionalFrame> sealedFrames = [];
    private readonly HashSet<string> backlogEventKeys = new(StringComparer.Ordinal);
    private readonly List<BufferEvent> backlogEvents = [];
    private readonly HashSet<string> overflowEventKeys = new(StringComparer.Ordinal);
    private readonly List<BufferEvent> overflowEvents = [];
    private long maximumObservedPendingBytes;
    private int maximumObservedPendingFrames;
    private long governingFrameByteCount;
    private long observedFrameByteCountTotal;
    private long maximumObservedFrameByteCount;
    private double observedFlushLatencyMillisecondsTotal;
    private double maximumObservedFlushLatencyMilliseconds;
    private DateTimeOffset? sealCompletedAtUtc;

    public FrameSink(
        string outputDirectory,
        CliOptions options,
        double targetFps,
        string captureMode,
        CaptureGeometry? expectedCaptureGeometry,
        BufferGovernor bufferGovernor,
        string stagingMode,
        string framesDirectory,
        string frameLedgerPath,
        string attemptSummaryPath,
        string tailIndexPath,
        string transitionIndexPath,
        string stateIndexPath,
        SetupProfileReference? setupProfile)
    {
        this.outputDirectory = outputDirectory;
        this.options = options;
        TargetFps = targetFps;
        this.captureMode = captureMode;
        this.stagingMode = stagingMode;
        ExpectedCaptureGeometry = expectedCaptureGeometry;
        this.bufferGovernor = bufferGovernor;
        FramesDirectory = framesDirectory;
        FrameLedgerPath = frameLedgerPath;
        this.attemptSummaryPath = attemptSummaryPath;
        this.tailIndexPath = tailIndexPath;
        this.transitionIndexPath = transitionIndexPath;
        this.stateIndexPath = stateIndexPath;
        this.setupProfile = setupProfile;
        SealStartedAtUtc = DateTimeOffset.UtcNow;
    }

    public double TargetFps { get; }
    public CaptureGeometry? ExpectedCaptureGeometry { get; }
    public string FramesDirectory { get; }
    public string FrameLedgerPath { get; }
    public DateTimeOffset SealStartedAtUtc { get; }
    public IReadOnlyList<ProvisionalFrame> SealedFrames => sealedFrames;

    public void ObservePending(string captureFramesDirectory)
    {
        if (!Directory.Exists(captureFramesDirectory))
        {
            return;
        }

        var pendingFiles = Directory.GetFiles(captureFramesDirectory, "capture-*.png");
        if (pendingFiles.Length == 0)
        {
            return;
        }

        var pendingBytes = pendingFiles.Sum(filePath => new FileInfo(filePath).Length);
        maximumObservedPendingFrames = Math.Max(maximumObservedPendingFrames, pendingFiles.Length);
        maximumObservedPendingBytes = Math.Max(maximumObservedPendingBytes, pendingBytes);
        if (pendingFiles.Length > bufferGovernor.TargetTailFrames)
        {
            AddBacklogEvent(
                "pending-frames-exceeded-target-tail",
                $"pending-frames-{pendingFiles.Length}-exceeded-target-tail-{bufferGovernor.TargetTailFrames}");
        }

        var backlogThresholdBytes = (long)Math.Floor(bufferGovernor.MaxRamBytes * 0.8d);
        if (pendingBytes >= backlogThresholdBytes)
        {
            AddBacklogEvent(
                "pending-bytes-near-ram-ceiling",
                $"pending-bytes-{pendingBytes}-near-ram-ceiling-{backlogThresholdBytes}");
        }

        if (pendingBytes > bufferGovernor.MaxRamBytes)
        {
            AddOverflowEvent(
                "ram-budget-exceeded",
                $"pending-bytes-{pendingBytes}-exceeded-max-ram-bytes-{bufferGovernor.MaxRamBytes}");
        }

        var effectiveCapacityFrames = ComputeEffectiveCapacityFrames();
        if (effectiveCapacityFrames > 0 && pendingFiles.Length > effectiveCapacityFrames)
        {
            AddOverflowEvent(
                "backlog-frames-exceeded-effective-capacity",
                $"pending-frames-{pendingFiles.Length}-exceeded-effective-capacity-{effectiveCapacityFrames}");
        }
    }

    public void RegisterSealedFrame(ProvisionalFrame frame)
    {
        sealedFrames.Add(frame);
        governingFrameByteCount = Math.Max(governingFrameByteCount, frame.ByteCount);
        observedFrameByteCountTotal += frame.ByteCount;
        maximumObservedFrameByteCount = Math.Max(maximumObservedFrameByteCount, frame.ByteCount);
        var flushLatencyMilliseconds = Math.Max(0d, (frame.FlushTimestampUtc - frame.CaptureCompletedAtUtc).TotalMilliseconds);
        observedFlushLatencyMillisecondsTotal += flushLatencyMilliseconds;
        maximumObservedFlushLatencyMilliseconds = Math.Max(maximumObservedFlushLatencyMilliseconds, flushLatencyMilliseconds);

        liveTail.Enqueue(new TailFrameReference
        {
            FrameIndex = frame.FrameIndex,
            NominalTimeUs = frame.NominalTimeUs,
            ImagePath = frame.ImagePath,
            AuthorityClassification = frame.AuthorityClassification
        });
        while (liveTail.Count > bufferGovernor.TargetTailFrames)
        {
            liveTail.Dequeue();
        }

        if (ComputeEffectiveCapacityFrames() < bufferGovernor.MinTailFrames)
        {
            AddOverflowEvent(
                "effective-capacity-below-min-tail-floor",
                $"effective-capacity-{ComputeEffectiveCapacityFrames()}-below-min-tail-{bufferGovernor.MinTailFrames}");
        }

        WriteLiveArtifacts("capturing");
    }

    public void MarkSealed()
    {
        sealCompletedAtUtc = DateTimeOffset.UtcNow;
        WriteLiveArtifacts("sealed-awaiting-ledger-finalization");
    }

    public BufferTelemetry BuildBufferTelemetry()
    {
        var sealedFrameByteCount = sealedFrames.Sum(frame => frame.ByteCount);
        return new BufferTelemetry
        {
            StagingMode = stagingMode,
            MaxRamMiB = bufferGovernor.MaxRamMiB,
            MaxRamBytes = bufferGovernor.MaxRamBytes,
            TargetTailFrames = bufferGovernor.TargetTailFrames,
            MinTailFrames = bufferGovernor.MinTailFrames,
            EffectiveCapacityFrames = ComputeEffectiveCapacityFrames(),
            TargetTailNominalHorizonUs = ComputeNominalTailHorizonUs(bufferGovernor.TargetTailFrames),
            MinTailNominalHorizonUs = ComputeNominalTailHorizonUs(bufferGovernor.MinTailFrames),
            EffectiveCapacityNominalHorizonUs = ComputeNominalTailHorizonUs(Math.Max(0, ComputeEffectiveCapacityFrames())),
            GoverningFrameByteCount = governingFrameByteCount,
            AverageObservedFrameByteCount = sealedFrames.Count == 0 ? 0d : observedFrameByteCountTotal / (double)sealedFrames.Count,
            MaximumObservedFrameByteCount = maximumObservedFrameByteCount,
            SealStartedAtUtc = SealStartedAtUtc,
            SealCompletedAtUtc = sealCompletedAtUtc ?? DateTimeOffset.UtcNow,
            SealedFrameCount = sealedFrames.Count,
            SealedFrameByteCount = sealedFrameByteCount,
            DiskFlushFrameCount = sealedFrames.Count,
            DiskFlushByteCount = sealedFrameByteCount,
            MaximumObservedPendingFrames = maximumObservedPendingFrames,
            MaximumObservedPendingBytes = maximumObservedPendingBytes,
            BacklogEventCount = backlogEvents.Count,
            BacklogEvents = backlogEvents.ToArray(),
            AverageObservedFlushLatencyMilliseconds = sealedFrames.Count == 0 ? 0d : observedFlushLatencyMillisecondsTotal / sealedFrames.Count,
            MaximumObservedFlushLatencyMilliseconds = maximumObservedFlushLatencyMilliseconds,
            TailFloorSatisfied = ComputeEffectiveCapacityFrames() >= bufferGovernor.MinTailFrames,
            OverflowEventCount = overflowEvents.Count,
            OverflowEvents = overflowEvents.ToArray(),
            SealedFramePaths = sealedFrames.Select(frame => frame.AbsoluteImagePath).ToArray()
        };
    }

    public void WriteFinalArtifacts(
        IReadOnlyList<FrameRecord> frameRecords,
        string authorityStatus,
        BufferTelemetry bufferTelemetry)
    {
        WriteJson(
            attemptSummaryPath,
            new AttemptSummary
            {
                SchemaVersion = "review-capture-attempt-summary-v1",
                RunId = options.RunId!,
                AttemptId = options.AttemptId!,
                SurfaceId = options.SurfaceId!,
                ValidationSinkId = options.ValidationSinkId!,
                CaptureState = "sealed",
                CaptureMode = captureMode,
                TargetFps = TargetFps,
                FrameCount = frameRecords.Count,
                FirstFrameIndex = frameRecords[0].FrameIndex,
                LastFrameIndex = frameRecords[^1].FrameIndex,
                FirstNominalTimeUs = frameRecords[0].NominalTimeUs,
                LastNominalTimeUs = frameRecords[^1].NominalTimeUs,
                FirstCaptureTimestampUtc = frameRecords[0].CaptureTimestampUtc,
                LastCaptureTimestampUtc = frameRecords[^1].CaptureTimestampUtc,
                LastFlushTimestampUtc = frameRecords[^1].FlushTimestampUtc,
                AuthorityStatus = authorityStatus,
                SetupProfile = setupProfile,
                FrameLedgerPath = Path.GetRelativePath(outputDirectory, FrameLedgerPath).Replace('\\', '/'),
                TailIndexPath = Path.GetRelativePath(outputDirectory, tailIndexPath).Replace('\\', '/'),
                TransitionIndexPath = Path.GetRelativePath(outputDirectory, transitionIndexPath).Replace('\\', '/'),
                StateIndexPath = Path.GetRelativePath(outputDirectory, stateIndexPath).Replace('\\', '/'),
                BufferTelemetry = bufferTelemetry,
                UpdatedAtUtc = DateTimeOffset.UtcNow
            });

        WriteJson(
            tailIndexPath,
            new TailIndex
            {
                SchemaVersion = "review-capture-tail-index-v1",
                RunId = options.RunId!,
                AttemptId = options.AttemptId!,
                SurfaceId = options.SurfaceId!,
                TargetFps = TargetFps,
                TargetTailFrames = bufferGovernor.TargetTailFrames,
                MinTailFrames = bufferGovernor.MinTailFrames,
                FrameCount = Math.Min(bufferGovernor.TargetTailFrames, frameRecords.Count),
                NominalHorizonUs = ComputeNominalTailHorizonUs(Math.Min(bufferGovernor.TargetTailFrames, frameRecords.Count)),
                FirstFrameIndex = frameRecords[Math.Max(0, frameRecords.Count - Math.Min(bufferGovernor.TargetTailFrames, frameRecords.Count))].FrameIndex,
                LastFrameIndex = frameRecords[^1].FrameIndex,
                Frames = frameRecords
                    .Skip(Math.Max(0, frameRecords.Count - bufferGovernor.TargetTailFrames))
                    .Select(frame => new TailFrameReference
                    {
                        FrameIndex = frame.FrameIndex,
                        NominalTimeUs = frame.NominalTimeUs,
                        ImagePath = frame.ImagePath,
                        AuthorityClassification = frame.AuthorityClassification
                    })
                    .ToArray(),
                UpdatedAtUtc = DateTimeOffset.UtcNow
            });
    }

    public void WriteLiveArtifacts(string captureState)
    {
        var authorityStatus = ComputeLiveAuthorityStatus();
        var lastFrame = sealedFrames.Count > 0 ? sealedFrames[^1] : null;
        var firstFrame = sealedFrames.Count > 0 ? sealedFrames[0] : null;
        var bufferTelemetry = BuildBufferTelemetry();

        WriteJson(
            attemptSummaryPath,
            new AttemptSummary
            {
                SchemaVersion = "review-capture-attempt-summary-v1",
                RunId = options.RunId!,
                AttemptId = options.AttemptId!,
                SurfaceId = options.SurfaceId!,
                ValidationSinkId = options.ValidationSinkId!,
                CaptureState = captureState,
                CaptureMode = captureMode,
                TargetFps = TargetFps,
                FrameCount = sealedFrames.Count,
                FirstFrameIndex = firstFrame?.FrameIndex,
                LastFrameIndex = lastFrame?.FrameIndex,
                FirstNominalTimeUs = firstFrame?.NominalTimeUs,
                LastNominalTimeUs = lastFrame?.NominalTimeUs,
                LastFlushTimestampUtc = lastFrame?.FlushTimestampUtc,
                AuthorityStatus = authorityStatus,
                SetupProfile = setupProfile,
                FrameLedgerPath = Path.GetRelativePath(outputDirectory, FrameLedgerPath).Replace('\\', '/'),
                TailIndexPath = Path.GetRelativePath(outputDirectory, tailIndexPath).Replace('\\', '/'),
                TransitionIndexPath = Path.GetRelativePath(outputDirectory, transitionIndexPath).Replace('\\', '/'),
                StateIndexPath = Path.GetRelativePath(outputDirectory, stateIndexPath).Replace('\\', '/'),
                BufferTelemetry = bufferTelemetry,
                UpdatedAtUtc = DateTimeOffset.UtcNow
            });

        WriteJson(
            tailIndexPath,
            new TailIndex
            {
                SchemaVersion = "review-capture-tail-index-v1",
                RunId = options.RunId!,
                AttemptId = options.AttemptId!,
                SurfaceId = options.SurfaceId!,
                TargetFps = TargetFps,
                TargetTailFrames = bufferGovernor.TargetTailFrames,
                MinTailFrames = bufferGovernor.MinTailFrames,
                FrameCount = liveTail.Count,
                NominalHorizonUs = ComputeNominalTailHorizonUs(liveTail.Count),
                FirstFrameIndex = liveTail.Count > 0 ? liveTail.Peek().FrameIndex : null,
                LastFrameIndex = liveTail.Count > 0 ? liveTail.Last().FrameIndex : null,
                Frames = liveTail.ToArray(),
                UpdatedAtUtc = DateTimeOffset.UtcNow
            });
    }

    private int ComputeEffectiveCapacityFrames()
    {
        if (governingFrameByteCount <= 0)
        {
            return 0;
        }

        return (int)Math.Floor(bufferGovernor.MaxRamBytes / (double)governingFrameByteCount);
    }

    private void AddOverflowEvent(string kind, string detail)
    {
        var key = $"{kind}:{detail}";
        if (!overflowEventKeys.Add(key))
        {
            return;
        }

        overflowEvents.Add(new BufferEvent
        {
            Kind = kind,
            Detail = detail,
            ObservedAtUtc = DateTimeOffset.UtcNow
        });
    }

    private void AddBacklogEvent(string kind, string detail)
    {
        var key = $"{kind}:{detail}";
        if (!backlogEventKeys.Add(key))
        {
            return;
        }

        backlogEvents.Add(new BufferEvent
        {
            Kind = kind,
            Detail = detail,
            ObservedAtUtc = DateTimeOffset.UtcNow
        });
    }

    private string ComputeLiveAuthorityStatus()
    {
        if (overflowEvents.Count > 0)
        {
            return "non-authoritative";
        }

        if (sealedFrames.Any(frame => string.Equals(frame.AuthorityClassification, "non-authoritative", StringComparison.Ordinal)))
        {
            return "non-authoritative";
        }

        if (sealedFrames.Any(frame => string.Equals(frame.AuthorityClassification, "diagnostic-only", StringComparison.Ordinal)))
        {
            return "diagnostic-only";
        }

        return sealedFrames.Count == 0 ? "unknown" : "authoritative";
    }

    private long ComputeNominalTailHorizonUs(int frameCount)
    {
        var nominalMicroseconds = (decimal)frameCount * 1_000_000m / (decimal)TargetFps;
        return (long)Math.Round(nominalMicroseconds, MidpointRounding.AwayFromZero);
    }

    private static void WriteJson(string filePath, object value)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(filePath)!);
        File.WriteAllText(filePath, JsonSerializer.Serialize(value, ReviewCaptureEngine.JsonOptions));
    }
}

internal sealed class CaptureSummary
{
    public required string OutputDirectory { get; init; }
    public required string ManifestPath { get; init; }
    public required string AttemptSummaryPath { get; init; }
    public required string FrameLedgerPath { get; init; }
    public required string TailIndexPath { get; init; }
    public string? SetupProfilePath { get; init; }
    public required int FrameCount { get; init; }
    public required string FirstFramePath { get; init; }
    public required double LastRelativeMilliseconds { get; init; }
    public required string StagingMode { get; init; }
    public required string AuthorityStatus { get; init; }
    public required int AuthoritativeFrameCount { get; init; }
    public required int NonAuthoritativeFrameCount { get; init; }
    public required int DiagnosticOnlyFrameCount { get; init; }
    public int? FirstNonAuthoritativeFrameIndex { get; init; }
    public int? FirstDiagnosticOnlyFrameIndex { get; init; }
    public string? VideoPath { get; init; }
    public required string CaptureMode { get; init; }
    public required BufferTelemetry BufferTelemetry { get; init; }
}

internal sealed class CaptureSummaryConsolePayload
{
    public required string OutputDirectory { get; init; }
    public required string ManifestPath { get; init; }
    public required string AttemptSummaryPath { get; init; }
    public required string FrameLedgerPath { get; init; }
    public required string TailIndexPath { get; init; }
    public string? SetupProfilePath { get; init; }
    public required int FrameCount { get; init; }
    public required string FirstFramePath { get; init; }
    public required double LastRelativeMilliseconds { get; init; }
    public required string StagingMode { get; init; }
    public required string AuthorityStatus { get; init; }
    public required int AuthoritativeFrameCount { get; init; }
    public required int NonAuthoritativeFrameCount { get; init; }
    public required int DiagnosticOnlyFrameCount { get; init; }
    public int? FirstNonAuthoritativeFrameIndex { get; init; }
    public int? FirstDiagnosticOnlyFrameIndex { get; init; }
    public string? VideoPath { get; init; }
    public required string CaptureMode { get; init; }
    public required CaptureSummaryBufferTelemetry BufferTelemetry { get; init; }

    public static CaptureSummaryConsolePayload From(CaptureSummary summary)
    {
        return new CaptureSummaryConsolePayload
        {
            OutputDirectory = summary.OutputDirectory,
            ManifestPath = summary.ManifestPath,
            AttemptSummaryPath = summary.AttemptSummaryPath,
            FrameLedgerPath = summary.FrameLedgerPath,
            TailIndexPath = summary.TailIndexPath,
            SetupProfilePath = summary.SetupProfilePath,
            FrameCount = summary.FrameCount,
            FirstFramePath = summary.FirstFramePath,
            LastRelativeMilliseconds = summary.LastRelativeMilliseconds,
            StagingMode = summary.StagingMode,
            AuthorityStatus = summary.AuthorityStatus,
            AuthoritativeFrameCount = summary.AuthoritativeFrameCount,
            NonAuthoritativeFrameCount = summary.NonAuthoritativeFrameCount,
            DiagnosticOnlyFrameCount = summary.DiagnosticOnlyFrameCount,
            FirstNonAuthoritativeFrameIndex = summary.FirstNonAuthoritativeFrameIndex,
            FirstDiagnosticOnlyFrameIndex = summary.FirstDiagnosticOnlyFrameIndex,
            VideoPath = summary.VideoPath,
            CaptureMode = summary.CaptureMode,
            BufferTelemetry = CaptureSummaryBufferTelemetry.From(summary.BufferTelemetry)
        };
    }
}

internal sealed class CaptureSummaryBufferTelemetry
{
    public required string StagingMode { get; init; }
    public required double MaxRamMiB { get; init; }
    public required long MaxRamBytes { get; init; }
    public required int TargetTailFrames { get; init; }
    public required int MinTailFrames { get; init; }
    public required int EffectiveCapacityFrames { get; init; }
    public required long TargetTailNominalHorizonUs { get; init; }
    public required long MinTailNominalHorizonUs { get; init; }
    public required long EffectiveCapacityNominalHorizonUs { get; init; }
    public required long GoverningFrameByteCount { get; init; }
    public required double AverageObservedFrameByteCount { get; init; }
    public required long MaximumObservedFrameByteCount { get; init; }
    public required DateTimeOffset SealStartedAtUtc { get; init; }
    public required DateTimeOffset SealCompletedAtUtc { get; init; }
    public required int SealedFrameCount { get; init; }
    public required long SealedFrameByteCount { get; init; }
    public required int DiskFlushFrameCount { get; init; }
    public required long DiskFlushByteCount { get; init; }
    public required int MaximumObservedPendingFrames { get; init; }
    public required long MaximumObservedPendingBytes { get; init; }
    public required int BacklogEventCount { get; init; }
    public required double AverageObservedFlushLatencyMilliseconds { get; init; }
    public required double MaximumObservedFlushLatencyMilliseconds { get; init; }
    public required bool TailFloorSatisfied { get; init; }
    public required int OverflowEventCount { get; init; }

    public static CaptureSummaryBufferTelemetry From(BufferTelemetry telemetry)
    {
        return new CaptureSummaryBufferTelemetry
        {
            StagingMode = telemetry.StagingMode,
            MaxRamMiB = telemetry.MaxRamMiB,
            MaxRamBytes = telemetry.MaxRamBytes,
            TargetTailFrames = telemetry.TargetTailFrames,
            MinTailFrames = telemetry.MinTailFrames,
            EffectiveCapacityFrames = telemetry.EffectiveCapacityFrames,
            TargetTailNominalHorizonUs = telemetry.TargetTailNominalHorizonUs,
            MinTailNominalHorizonUs = telemetry.MinTailNominalHorizonUs,
            EffectiveCapacityNominalHorizonUs = telemetry.EffectiveCapacityNominalHorizonUs,
            GoverningFrameByteCount = telemetry.GoverningFrameByteCount,
            AverageObservedFrameByteCount = telemetry.AverageObservedFrameByteCount,
            MaximumObservedFrameByteCount = telemetry.MaximumObservedFrameByteCount,
            SealStartedAtUtc = telemetry.SealStartedAtUtc,
            SealCompletedAtUtc = telemetry.SealCompletedAtUtc,
            SealedFrameCount = telemetry.SealedFrameCount,
            SealedFrameByteCount = telemetry.SealedFrameByteCount,
            DiskFlushFrameCount = telemetry.DiskFlushFrameCount,
            DiskFlushByteCount = telemetry.DiskFlushByteCount,
            MaximumObservedPendingFrames = telemetry.MaximumObservedPendingFrames,
            MaximumObservedPendingBytes = telemetry.MaximumObservedPendingBytes,
            BacklogEventCount = telemetry.BacklogEventCount,
            AverageObservedFlushLatencyMilliseconds = telemetry.AverageObservedFlushLatencyMilliseconds,
            MaximumObservedFlushLatencyMilliseconds = telemetry.MaximumObservedFlushLatencyMilliseconds,
            TailFloorSatisfied = telemetry.TailFloorSatisfied,
            OverflowEventCount = telemetry.OverflowEventCount
        };
    }
}

internal sealed class RunManifest
{
    public required string SchemaVersion { get; init; }
    public required string RunId { get; init; }
    public required string AttemptId { get; init; }
    public required string SurfaceId { get; init; }
    public required string ValidationSinkId { get; init; }
    public required string TimestampSource { get; init; }
    public required string CaptureMode { get; init; }
    public required double TargetFps { get; init; }
    public required DateTimeOffset SampleStartedAtUtc { get; init; }
    public CaptureGeometry? ExpectedCaptureGeometry { get; init; }
    public required BufferTelemetry BufferTelemetry { get; init; }
    public required FrameLedgerDiagnostics FrameLedgerDiagnostics { get; init; }
    public SetupProfileReference? SetupProfile { get; init; }
    public required string AttemptSummaryPath { get; init; }
    public required string FrameLedgerPath { get; init; }
    public required string TailIndexPath { get; init; }
    public required string TransitionIndexPath { get; init; }
    public required string StateIndexPath { get; init; }
    public required IReadOnlyList<FrameRecord> Frames { get; init; }
}

internal sealed class ProvisionalFrame
{
    public required int FrameIndex { get; init; }
    public required long NominalTimeUs { get; init; }
    public required string ImagePath { get; init; }
    [JsonIgnore]
    public required string AbsoluteImagePath { get; init; }
    public required string Sha256 { get; init; }
    public required long ByteCount { get; init; }
    public required CaptureGeometry Geometry { get; init; }
    public required string AuthorityClassification { get; init; }
    public required IReadOnlyList<string> AuthorityReasons { get; init; }
    public required DateTimeOffset CaptureCompletedAtUtc { get; init; }
    public required DateTimeOffset FlushTimestampUtc { get; init; }
}

internal sealed class FrameRecord
{
    public required int Index { get; init; }
    public required int FrameIndex { get; init; }
    public required long NominalTimeUs { get; init; }
    public required double NominalRelativeMilliseconds { get; init; }
    public required double RelativeMilliseconds { get; init; }
    public required DateTimeOffset CaptureTimestampUtc { get; init; }
    public required DateTimeOffset FlushTimestampUtc { get; init; }
    public required double FlushLatencyMilliseconds { get; init; }
    public required string ImagePath { get; init; }
    public required string Sha256 { get; init; }
    public required long ByteCount { get; init; }
    public required CaptureGeometry Geometry { get; init; }
    public required string AuthorityClassification { get; init; }
    public required IReadOnlyList<string> AuthorityReasons { get; init; }
}

internal sealed class CaptureGeometry
{
    public required int WidthPixels { get; init; }
    public required int HeightPixels { get; init; }
}

internal sealed class FrameLedgerDiagnostics
{
    public required string AuthorityStatus { get; set; }
    public required bool ExpectedCaptureGeometryProvided { get; init; }
    public required int AuthoritativeFrameCount { get; init; }
    public required int NonAuthoritativeFrameCount { get; init; }
    public required int DiagnosticOnlyFrameCount { get; init; }
    public int? FirstNonAuthoritativeFrameIndex { get; init; }
    public int? FirstDiagnosticOnlyFrameIndex { get; init; }
    public required bool MonotonicRelativeMilliseconds { get; init; }
    public required IReadOnlyList<string> DistinctObservedGeometries { get; init; }
}

internal sealed class BufferGovernor
{
    public required double MaxRamMiB { get; init; }
    public required long MaxRamBytes { get; init; }
    public required int TargetTailFrames { get; init; }
    public required int MinTailFrames { get; init; }
}

internal sealed class BufferTelemetry
{
    public required string StagingMode { get; init; }
    public required double MaxRamMiB { get; init; }
    public required long MaxRamBytes { get; init; }
    public required int TargetTailFrames { get; init; }
    public required int MinTailFrames { get; init; }
    public required int EffectiveCapacityFrames { get; init; }
    public required long TargetTailNominalHorizonUs { get; init; }
    public required long MinTailNominalHorizonUs { get; init; }
    public required long EffectiveCapacityNominalHorizonUs { get; init; }
    public required long GoverningFrameByteCount { get; init; }
    public required double AverageObservedFrameByteCount { get; init; }
    public required long MaximumObservedFrameByteCount { get; init; }
    public required DateTimeOffset SealStartedAtUtc { get; init; }
    public required DateTimeOffset SealCompletedAtUtc { get; init; }
    public required int SealedFrameCount { get; init; }
    public required long SealedFrameByteCount { get; init; }
    public required int DiskFlushFrameCount { get; init; }
    public required long DiskFlushByteCount { get; init; }
    public required int MaximumObservedPendingFrames { get; init; }
    public required long MaximumObservedPendingBytes { get; init; }
    public required int BacklogEventCount { get; init; }
    public required IReadOnlyList<BufferEvent> BacklogEvents { get; init; }
    public required double AverageObservedFlushLatencyMilliseconds { get; init; }
    public required double MaximumObservedFlushLatencyMilliseconds { get; init; }
    public required bool TailFloorSatisfied { get; init; }
    public required int OverflowEventCount { get; init; }
    public required IReadOnlyList<BufferEvent> OverflowEvents { get; init; }
    [JsonIgnore]
    public IReadOnlyList<string> SealedFramePaths { get; init; } = [];
}

internal sealed class BufferEvent
{
    public required string Kind { get; init; }
    public required string Detail { get; init; }
    public required DateTimeOffset ObservedAtUtc { get; init; }
}

internal sealed class SetupProfileReference
{
    public required string Path { get; init; }
    public required string Sha256 { get; init; }
    public string? SchemaVersion { get; init; }
    public string? HostPlatform { get; init; }
    public DateTimeOffset? CapturedAtUtc { get; init; }
    public required IReadOnlyList<string> ObservedDriveLetters { get; init; }
}

internal sealed class AttemptSummary
{
    public required string SchemaVersion { get; init; }
    public required string RunId { get; init; }
    public required string AttemptId { get; init; }
    public required string SurfaceId { get; init; }
    public required string ValidationSinkId { get; init; }
    public required string CaptureState { get; init; }
    public required string CaptureMode { get; init; }
    public required double TargetFps { get; init; }
    public required int FrameCount { get; init; }
    public int? FirstFrameIndex { get; init; }
    public int? LastFrameIndex { get; init; }
    public long? FirstNominalTimeUs { get; init; }
    public long? LastNominalTimeUs { get; init; }
    public DateTimeOffset? FirstCaptureTimestampUtc { get; init; }
    public DateTimeOffset? LastCaptureTimestampUtc { get; init; }
    public DateTimeOffset? LastFlushTimestampUtc { get; init; }
    public required string AuthorityStatus { get; init; }
    public SetupProfileReference? SetupProfile { get; init; }
    public required string FrameLedgerPath { get; init; }
    public required string TailIndexPath { get; init; }
    public required string TransitionIndexPath { get; init; }
    public required string StateIndexPath { get; init; }
    public required BufferTelemetry BufferTelemetry { get; init; }
    public required DateTimeOffset UpdatedAtUtc { get; init; }
}

internal sealed class TailIndex
{
    public required string SchemaVersion { get; init; }
    public required string RunId { get; init; }
    public required string AttemptId { get; init; }
    public required string SurfaceId { get; init; }
    public required double TargetFps { get; init; }
    public required int TargetTailFrames { get; init; }
    public required int MinTailFrames { get; init; }
    public required int FrameCount { get; init; }
    public required long NominalHorizonUs { get; init; }
    public int? FirstFrameIndex { get; init; }
    public int? LastFrameIndex { get; init; }
    public required IReadOnlyList<TailFrameReference> Frames { get; init; }
    public required DateTimeOffset UpdatedAtUtc { get; init; }
}

internal sealed class TailFrameReference
{
    public required int FrameIndex { get; init; }
    public required long NominalTimeUs { get; init; }
    public required string ImagePath { get; init; }
    public required string AuthorityClassification { get; init; }
}

internal sealed class DerivedIndex
{
    public required string SchemaVersion { get; init; }
    public required string RunId { get; init; }
    public required string AttemptId { get; init; }
    public required string SurfaceId { get; init; }
    public required DateTimeOffset UpdatedAtUtc { get; init; }
    public required IReadOnlyList<object> Entries { get; init; }
}

internal sealed class FfmpegRuntime
{
    public required string InvocationPath { get; init; }
    public required bool UseWindowsOutputPaths { get; init; }
}

internal sealed class FrameStaging
{
    public required string CaptureFramesDirectory { get; init; }
    public required bool RequiresCleanup { get; init; }
    public required string Mode { get; init; }
}
