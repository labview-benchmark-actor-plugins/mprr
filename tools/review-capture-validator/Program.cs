using System.Drawing;
using System.Text.Json;
using System.Text.Json.Serialization;

var options = CliOptions.Parse(args);
if (options.HelpRequested)
{
    Console.WriteLine(CliOptions.GetUsage());
    return;
}

try
{
    var validator = new ReviewCaptureValidator();
    var result = options.SuitePath is not null
        ? validator.ValidateSuite(options.SuitePath)
        : options.CalibrationMetadataPath is not null
            ? validator.ValidateCalibration(
                options.CalibrationMetadataPath,
                options.CalibrationImagePath ?? throw new InvalidOperationException("Calibration image path is required."))
            : validator.ValidateRun(options.ManifestPath ?? throw new InvalidOperationException("Manifest path is required."));

    if (options.Json)
    {
        Console.WriteLine(JsonSerializer.Serialize(result, ReviewCaptureValidator.JsonOptions));
    }
    else
    {
        Console.WriteLine(result.SummaryLine);
    }
}
catch (Exception error)
{
    Console.Error.WriteLine(error.Message);
    Environment.ExitCode = 1;
}

internal sealed record CliOptions
{
    public bool HelpRequested { get; init; }
    public bool Json { get; init; }
    public string? ManifestPath { get; init; }
    public string? SuitePath { get; init; }
    public string? CalibrationMetadataPath { get; init; }
    public string? CalibrationImagePath { get; init; }

    public static string GetUsage()
    {
        return string.Join(
            Environment.NewLine,
            "Usage: dotnet ReviewCaptureValidator.dll (--manifest <path> | --suite <path> | --calibration-metadata <path> --calibration-image <path>) [--json] [--help]",
            "",
            "Validate one review-capture benchmark run manifest, one benchmark suite manifest, or one calibration image against calibration metadata.",
            "",
            "Rules retained in this slice:",
            "  - the authoritative first benchmark surface is windows-host-stopwatch-primary-monitor",
            "  - each benchmark run must keep a sample duration of at least 2 x target-fps seconds",
            "  - all benchmark runs in one suite must use the same validation sink id",
            "  - calibration validation keeps clipped-edge diagnosis inside the same containerized sink",
            "  - frame image references must exist so image-first retention can be trusted"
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
                return Path.GetFullPath(args[index]);
            }

            switch (current)
            {
                case "--help":
                case "-h":
                    parsed = parsed with { HelpRequested = true };
                    break;
                case "--json":
                    parsed = parsed with { Json = true };
                    break;
                case "--manifest":
                    parsed = parsed with { ManifestPath = RequireValue("--manifest") };
                    break;
                case "--suite":
                    parsed = parsed with { SuitePath = RequireValue("--suite") };
                    break;
                case "--calibration-metadata":
                    parsed = parsed with { CalibrationMetadataPath = RequireValue("--calibration-metadata") };
                    break;
                case "--calibration-image":
                    parsed = parsed with { CalibrationImagePath = RequireValue("--calibration-image") };
                    break;
                default:
                    throw new ArgumentException($"Unknown argument: {current}{Environment.NewLine}{Environment.NewLine}{GetUsage()}");
            }
        }

        if (parsed.HelpRequested)
        {
            return parsed;
        }

        var selectedModes = 0;
        selectedModes += parsed.ManifestPath is not null ? 1 : 0;
        selectedModes += parsed.SuitePath is not null ? 1 : 0;
        selectedModes += parsed.CalibrationMetadataPath is not null || parsed.CalibrationImagePath is not null ? 1 : 0;

        if (selectedModes != 1)
        {
            throw new ArgumentException($"Pass exactly one validation mode.{Environment.NewLine}{Environment.NewLine}{GetUsage()}");
        }

        if ((parsed.CalibrationMetadataPath is null) != (parsed.CalibrationImagePath is null))
        {
            throw new ArgumentException(
                $"Calibration validation requires both --calibration-metadata and --calibration-image.{Environment.NewLine}{Environment.NewLine}{GetUsage()}");
        }

        return parsed;
    }
}

internal sealed class ReviewCaptureValidator
{
    internal const string RunSchemaVersion = "review-capture-benchmark-run-v1";
    internal const string SuiteSchemaVersion = "review-capture-benchmark-suite-v1";
    internal const string FirstAuthoritativeSurface = "windows-host-stopwatch-primary-monitor";

    internal static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNameCaseInsensitive = true,
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        WriteIndented = true
    };

    private static readonly string[] HandshakeOrder =
    {
        "intent-valid",
        "path-ready",
        "result-valid",
        "commit-acknowledged"
    };

    private static readonly JsonSerializerOptions CompactJsonOptions = new()
    {
        PropertyNameCaseInsensitive = true
    };

    public ValidationOutput ValidateRun(string manifestPath, string? expectedValidationSinkId = null)
    {
        var absolutePath = Path.GetFullPath(manifestPath);
        var manifest = LoadJson<RunManifest>(absolutePath);
        if (!string.Equals(manifest.SchemaVersion, RunSchemaVersion, StringComparison.Ordinal))
        {
            throw new InvalidOperationException(
                $"Run manifest {absolutePath} uses schemaVersion {manifest.SchemaVersion ?? "<missing>"}; expected {RunSchemaVersion}.");
        }

        if (string.IsNullOrWhiteSpace(manifest.RunId))
        {
            throw new InvalidOperationException($"Run manifest {absolutePath} is missing runId.");
        }

        if (string.IsNullOrWhiteSpace(manifest.SurfaceId))
        {
            throw new InvalidOperationException($"Run manifest {absolutePath} is missing surfaceId.");
        }

        if (string.IsNullOrWhiteSpace(manifest.ValidationSinkId))
        {
            throw new InvalidOperationException($"Run manifest {absolutePath} is missing validationSinkId.");
        }

        if (expectedValidationSinkId is not null &&
            !string.Equals(expectedValidationSinkId, manifest.ValidationSinkId, StringComparison.Ordinal))
        {
            throw new InvalidOperationException(
                $"Run manifest {absolutePath} uses validationSinkId {manifest.ValidationSinkId}, expected {expectedValidationSinkId}.");
        }

        if (manifest.TargetFps <= 0)
        {
            throw new InvalidOperationException($"Run manifest {absolutePath} must keep targetFps greater than zero.");
        }

        if (manifest.Frames is null || manifest.Frames.Count < 2)
        {
            throw new InvalidOperationException(
                $"Run manifest {absolutePath} must keep at least two frames to characterize timing.");
        }

        var manifestDirectory = Path.GetDirectoryName(absolutePath)
            ?? throw new InvalidOperationException($"Cannot resolve the directory for {absolutePath}.");

        ValidateFrames(manifest.Frames, manifestDirectory, absolutePath);
        ValidateHandshakeAnnotations(manifest.HandshakeAnnotations ?? []);

        var frameTimeline = ResolveFrameTimeline(manifest, manifestDirectory, absolutePath);
        var estimatedDuplicateFrames = EnsureNonDecreasingFrameTimeline(frameTimeline.Values, absolutePath);
        var intervals = frameTimeline.Values
            .Zip(frameTimeline.Values.Skip(1), (left, right) => right - left)
            .ToArray();

        var sampleDurationMilliseconds = frameTimeline.Values[^1] - frameTimeline.Values[0];

        if (sampleDurationMilliseconds <= 0)
        {
            throw new InvalidOperationException(
                $"Run manifest {absolutePath} must keep strictly increasing frame timing values.");
        }

        var requiredSampleDurationSeconds = manifest.TargetFps * 2d;
        var sampleDurationSeconds = sampleDurationMilliseconds / 1000d;
        var expectedIntervalMilliseconds = 1000d / manifest.TargetFps;
        var effectiveFps = intervals.Length / sampleDurationSeconds;
        var averageInterval = intervals.Average();
        var meanAbsoluteIntervalError = intervals.Average(delta => Math.Abs(delta - expectedIntervalMilliseconds));
        var maxAbsoluteIntervalError = intervals.Max(delta => Math.Abs(delta - expectedIntervalMilliseconds));
        var jitterStandardDeviation = ComputeStandardDeviation(intervals);
        var estimatedDroppedFrames = intervals.Sum(
            delta => Math.Max(0, (int)Math.Round(delta / expectedIntervalMilliseconds, MidpointRounding.AwayFromZero) - 1));

        var failures = new List<string>();
        if (sampleDurationSeconds < requiredSampleDurationSeconds)
        {
            failures.Add(
                $"sample duration {sampleDurationSeconds:F3}s is below the governed minimum {requiredSampleDurationSeconds:F3}s for {manifest.TargetFps:F3} fps");
        }

        ApplyErrorBounds(manifest.ErrorBounds, meanAbsoluteIntervalError, maxAbsoluteIntervalError, estimatedDroppedFrames, failures);

        var summary = new RunValidationSummary
        {
            ManifestPath = absolutePath,
            RunId = manifest.RunId,
            AttemptId = manifest.AttemptId,
            SurfaceId = manifest.SurfaceId,
            ValidationSinkId = manifest.ValidationSinkId,
            TargetFps = manifest.TargetFps,
            SampleStartedAtUtc = manifest.SampleStartedAtUtc,
            SampleDurationSeconds = sampleDurationSeconds,
            RequiredSampleDurationSeconds = requiredSampleDurationSeconds,
            FrameCount = manifest.Frames.Count,
            TimestampSource = frameTimeline.Source,
            EffectiveFps = effectiveFps,
            AverageFrameIntervalMilliseconds = averageInterval,
            MinimumFrameIntervalMilliseconds = intervals.Min(),
            MaximumFrameIntervalMilliseconds = intervals.Max(),
            MeanAbsoluteIntervalErrorMilliseconds = meanAbsoluteIntervalError,
            MaximumAbsoluteIntervalErrorMilliseconds = maxAbsoluteIntervalError,
            JitterStandardDeviationMilliseconds = jitterStandardDeviation,
            EstimatedDroppedFrames = estimatedDroppedFrames,
            EstimatedDuplicateFrames = estimatedDuplicateFrames,
            HandshakeCycleCount = (manifest.HandshakeAnnotations ?? []).Select(annotation => annotation.CycleId).Distinct(StringComparer.Ordinal).Count(),
            Passed = failures.Count == 0,
            Failures = failures
        };

        if (!summary.Passed)
        {
            throw new InvalidOperationException(
                $"Run validation failed for {absolutePath}: {string.Join("; ", summary.Failures)}");
        }

        return ValidationOutput.ForRun(summary);
    }

    public ValidationOutput ValidateSuite(string suitePath)
    {
        var absolutePath = Path.GetFullPath(suitePath);
        var suite = LoadJson<SuiteManifest>(absolutePath);
        if (!string.Equals(suite.SchemaVersion, SuiteSchemaVersion, StringComparison.Ordinal))
        {
            throw new InvalidOperationException(
                $"Suite manifest {absolutePath} uses schemaVersion {suite.SchemaVersion ?? "<missing>"}; expected {SuiteSchemaVersion}.");
        }

        if (string.IsNullOrWhiteSpace(suite.ValidationSinkId))
        {
            throw new InvalidOperationException($"Suite manifest {absolutePath} is missing validationSinkId.");
        }

        if (suite.Runs is null || suite.Runs.Count == 0)
        {
            throw new InvalidOperationException($"Suite manifest {absolutePath} must keep at least one run.");
        }

        var suiteDirectory = Path.GetDirectoryName(absolutePath)
            ?? throw new InvalidOperationException($"Cannot resolve the directory for {absolutePath}.");

        var runSummaries = suite.Runs
            .Select(reference =>
            {
                var runPath = Path.GetFullPath(Path.Combine(suiteDirectory, reference.ManifestPath ?? string.Empty));
                return ValidateRun(runPath, suite.ValidationSinkId).Run
                    ?? throw new InvalidOperationException($"Run validation did not return a summary for {runPath}.");
            })
            .ToArray();

        if (!string.Equals(runSummaries[0].SurfaceId, FirstAuthoritativeSurface, StringComparison.Ordinal))
        {
            throw new InvalidOperationException(
                $"Suite manifest {absolutePath} must begin with surface {FirstAuthoritativeSurface}, found {runSummaries[0].SurfaceId}.");
        }

        var governedRates = runSummaries
            .GroupBy(summary => summary.SurfaceId, StringComparer.Ordinal)
            .Select(group => new GovernedRateSelection
            {
                SurfaceId = group.Key,
                HighestPassingTargetFps = group.Max(summary => summary.TargetFps)
            })
            .OrderBy(entry => entry.SurfaceId, StringComparer.Ordinal)
            .ToArray();

        return ValidationOutput.ForSuite(new SuiteValidationSummary
        {
            SuitePath = absolutePath,
            SuiteId = suite.SuiteId,
            ValidationSinkId = suite.ValidationSinkId,
            FirstRunSurfaceId = runSummaries[0].SurfaceId,
            Runs = runSummaries,
            GovernedRateSelection = governedRates
        });
    }

    public ValidationOutput ValidateCalibration(string calibrationMetadataPath, string calibrationImagePath)
    {
        var absoluteMetadataPath = Path.GetFullPath(calibrationMetadataPath);
        var absoluteImagePath = Path.GetFullPath(calibrationImagePath);
        var metadata = LoadJson<CalibrationSurfaceMetadata>(absoluteMetadataPath);
        if (!string.Equals(metadata.SchemaVersion, "review-capture-calibration-surface-v1", StringComparison.Ordinal))
        {
            throw new InvalidOperationException(
                $"Calibration metadata {absoluteMetadataPath} uses schemaVersion {metadata.SchemaVersion ?? "<missing>"}; expected review-capture-calibration-surface-v1.");
        }

        if (!File.Exists(absoluteImagePath))
        {
            throw new InvalidOperationException($"Calibration image {absoluteImagePath} does not exist.");
        }

        if (metadata.ScreenBounds is null ||
            metadata.ScreenBounds.Width <= 0 ||
            metadata.ScreenBounds.Height <= 0)
        {
            throw new InvalidOperationException($"Calibration metadata {absoluteMetadataPath} is missing screenBounds.");
        }

        if (metadata.Markers.Count == 0)
        {
            throw new InvalidOperationException($"Calibration metadata {absoluteMetadataPath} is missing markers.");
        }

        var actualGeometry = ReadPngGeometry(absoluteImagePath);
        var expectedGeometry = new CalibrationGeometry
        {
            Width = metadata.ScreenBounds.Width,
            Height = metadata.ScreenBounds.Height
        };
        var geometryMatches = actualGeometry.Width == expectedGeometry.Width && actualGeometry.Height == expectedGeometry.Height;

        var markerObservations = metadata.Markers
            .Select(marker => ObserveCalibrationMarker(absoluteImagePath, actualGeometry, marker, metadata.MaximumColorDistance ?? 60d))
            .ToArray();
        var classification = ClassifyCalibration(markerObservations, geometryMatches);
        var passed = string.Equals(classification, "full-frame-authoritative", StringComparison.Ordinal);
        var failures = new List<string>();
        if (!geometryMatches)
        {
            failures.Add(
                $"geometry mismatch {actualGeometry.Width}x{actualGeometry.Height} != {expectedGeometry.Width}x{expectedGeometry.Height}");
        }
        if (!passed)
        {
            failures.Add($"calibration classified the image as {classification}");
        }

        var summary = new CalibrationValidationSummary
        {
            CalibrationMetadataPath = absoluteMetadataPath,
            CalibrationImagePath = absoluteImagePath,
            SurfaceId = metadata.SurfaceId ?? "windows-host-primary-monitor-calibration-surface",
            ExpectedGeometry = expectedGeometry,
            ActualGeometry = actualGeometry,
            Classification = classification,
            Passed = passed,
            MaximumColorDistance = metadata.MaximumColorDistance ?? 60d,
            MarkerObservations = markerObservations,
            Failures = failures
        };

        if (!summary.Passed)
        {
            throw new InvalidOperationException(
                $"Calibration validation failed for {absoluteImagePath}: {string.Join("; ", summary.Failures)}");
        }

        return ValidationOutput.ForCalibration(summary);
    }

    private static ResolvedFrameTimeline ResolveFrameTimeline(
        RunManifest manifest,
        string manifestDirectory,
        string manifestPath)
    {
        if (string.Equals(manifest.TimestampSource, "container-binary-strip-v1", StringComparison.Ordinal))
        {
            var absoluteReadings = manifest.Frames
                .Select(frame =>
                {
                    var resolvedImagePath = Path.GetFullPath(
                        Path.Combine(manifestDirectory, frame.ImagePath ?? string.Empty));
                    return ExtractStopwatchReadingWithBinaryStrip(resolvedImagePath, manifest.StopwatchTranslator);
                })
                .ToArray();

            return new ResolvedFrameTimeline
            {
                Source = "container-binary-strip-v1",
                Values = absoluteReadings.Select(reading => reading.Milliseconds - absoluteReadings[0].Milliseconds).ToArray()
            };
        }

        if (string.Equals(manifest.TimestampSource, "container-tesseract-ocr", StringComparison.Ordinal))
        {
            var absoluteReadings = manifest.Frames
                .Select(frame =>
                {
                    var resolvedImagePath = Path.GetFullPath(
                        Path.Combine(manifestDirectory, frame.ImagePath ?? string.Empty));
                    return ExtractStopwatchReadingWithTesseract(resolvedImagePath, manifest.StopwatchTranslator);
                })
                .ToArray();

            return new ResolvedFrameTimeline
            {
                Source = "container-tesseract-ocr",
                Values = absoluteReadings.Select(reading => reading.Milliseconds - absoluteReadings[0].Milliseconds).ToArray()
            };
        }

        if (manifest.Frames.Any(frame => frame.RelativeMilliseconds is null))
        {
            throw new InvalidOperationException(
                $"Run manifest {manifestPath} must keep relativeMilliseconds on every frame when timestampSource is not container-tesseract-ocr or container-binary-strip-v1.");
        }

        return new ResolvedFrameTimeline
        {
            Source = "manifest-relative-milliseconds",
            Values = manifest.Frames.Select(frame => frame.RelativeMilliseconds ?? 0d).ToArray()
        };
    }

    private static void ApplyErrorBounds(
        ErrorBounds? errorBounds,
        double meanAbsoluteIntervalError,
        double maxAbsoluteIntervalError,
        int estimatedDroppedFrames,
        List<string> failures)
    {
        if (errorBounds is null)
        {
            return;
        }

        if (errorBounds.MaximumMeanAbsoluteIntervalErrorMilliseconds is not null &&
            meanAbsoluteIntervalError > errorBounds.MaximumMeanAbsoluteIntervalErrorMilliseconds.Value)
        {
            failures.Add(
                $"mean absolute interval error {meanAbsoluteIntervalError:F3}ms exceeds {errorBounds.MaximumMeanAbsoluteIntervalErrorMilliseconds.Value:F3}ms");
        }

        if (errorBounds.MaximumAbsoluteIntervalErrorMilliseconds is not null &&
            maxAbsoluteIntervalError > errorBounds.MaximumAbsoluteIntervalErrorMilliseconds.Value)
        {
            failures.Add(
                $"maximum absolute interval error {maxAbsoluteIntervalError:F3}ms exceeds {errorBounds.MaximumAbsoluteIntervalErrorMilliseconds.Value:F3}ms");
        }

        if (errorBounds.MaximumEstimatedDroppedFrames is not null &&
            estimatedDroppedFrames > errorBounds.MaximumEstimatedDroppedFrames.Value)
        {
            failures.Add(
                $"estimated dropped frames {estimatedDroppedFrames} exceeds {errorBounds.MaximumEstimatedDroppedFrames.Value}");
        }
    }

    private static void ValidateFrames(IReadOnlyList<FrameRecord> frames, string manifestDirectory, string manifestPath)
    {
        for (var index = 0; index < frames.Count; index += 1)
        {
            var frame = frames[index];
            if (frame.Index != index)
            {
                throw new InvalidOperationException(
                    $"Run manifest {manifestPath} must keep contiguous zero-based frame indexes; expected {index}, found {frame.Index}.");
            }

            if (index > 0 &&
                frame.RelativeMilliseconds is not null &&
                frames[index - 1].RelativeMilliseconds is not null &&
                frame.RelativeMilliseconds <= frames[index - 1].RelativeMilliseconds)
            {
                throw new InvalidOperationException(
                    $"Run manifest {manifestPath} must keep strictly increasing relativeMilliseconds values.");
            }

            if (string.IsNullOrWhiteSpace(frame.ImagePath))
            {
                throw new InvalidOperationException(
                    $"Run manifest {manifestPath} frame {index} is missing imagePath.");
            }

            var resolvedImagePath = Path.GetFullPath(Path.Combine(manifestDirectory, frame.ImagePath));
            if (!File.Exists(resolvedImagePath))
            {
                throw new InvalidOperationException(
                    $"Run manifest {manifestPath} references missing frame image {resolvedImagePath}.");
            }
        }
    }

    private static StopwatchReading ExtractStopwatchReadingWithBinaryStrip(
        string imagePath,
        StopwatchTranslator? translator)
    {
        var resolvedTranslator = translator ?? throw new InvalidOperationException(
            $"binary-strip-v1 extraction requires a stopwatchTranslator for {imagePath}.");
        if (!string.Equals(resolvedTranslator.Mode, "binary-strip-v1", StringComparison.Ordinal) &&
            !string.Equals(resolvedTranslator.Mode, "binary-strip-v1-auto", StringComparison.Ordinal))
        {
            throw new InvalidOperationException(
                $"binary-strip-v1 extraction requires stopwatchTranslator.mode to be binary-strip-v1 or binary-strip-v1-auto for {imagePath}.");
        }

        var preprocessingDirectory = Path.Combine(
            Path.GetTempPath(),
            "vihs-review-capture-validator",
            Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(preprocessingDirectory);
        var pgmPath = Path.Combine(preprocessingDirectory, "stopwatch-binary-strip.pgm");

        try
        {
            PreprocessStopwatchImageForBinaryStrip(imagePath, pgmPath, resolvedTranslator);
            var image = LoadPortableGrayMap(pgmPath);
            if (string.Equals(resolvedTranslator.Mode, "binary-strip-v1-auto", StringComparison.Ordinal))
            {
                image = CropPortableGrayMap(image, DetectNonWhiteBounds(image, 250));
            }
            const string syncBits = "10100101";
            const int payloadBitCount = 24;
            const int checksumBitCount = 8;
            const int totalBitCount = 8 + payloadBitCount + checksumBitCount;

            if (image.Width < totalBitCount || image.Height < 4)
            {
                throw new InvalidOperationException(
                    $"binary-strip-v1 preprocessing for {imagePath} produced an image that is too small ({image.Width}x{image.Height}).");
            }

            var bitWidth = image.Width / (double)totalBitCount;
            var top = Math.Max(0, (int)Math.Floor(image.Height * 0.05d));
            var bottom = Math.Max(top + 1, Math.Min(image.Height, (int)Math.Ceiling(image.Height * 0.45d)));
            var bits = new char[totalBitCount];
            for (var bitIndex = 0; bitIndex < totalBitCount; bitIndex += 1)
            {
                var left = Math.Max(0, (int)Math.Floor((bitIndex + 0.15d) * bitWidth));
                var right = Math.Max(left + 1, Math.Min(image.Width, (int)Math.Ceiling((bitIndex + 0.85d) * bitWidth)));
                var averageIntensity = ComputeAverageIntensity(image, left, top, right, bottom);
                bits[bitIndex] = averageIntensity < 128d ? '1' : '0';
            }

            var bitStream = new string(bits);
            if (!bitStream.StartsWith(syncBits, StringComparison.Ordinal))
            {
                throw new InvalidOperationException(
                    $"binary-strip-v1 sync bits for {imagePath} were {bitStream[..8]}, expected {syncBits}.");
            }

            var payloadBits = bitStream.Substring(syncBits.Length, payloadBitCount);
            var checksumBits = bitStream.Substring(syncBits.Length + payloadBitCount, checksumBitCount);
            var centiseconds = Convert.ToInt32(payloadBits, 2);
            var observedChecksum = Convert.ToInt32(checksumBits, 2);
            var expectedChecksum =
                ((centiseconds >> 16) & 0xFF) ^
                ((centiseconds >> 8) & 0xFF) ^
                (centiseconds & 0xFF);

            if (observedChecksum != expectedChecksum)
            {
                throw new InvalidOperationException(
                    $"binary-strip-v1 checksum for {imagePath} was {observedChecksum}, expected {expectedChecksum}.");
            }

            return new StopwatchReading
            {
                NormalizedValue = bitStream,
                Milliseconds = centiseconds * 10d
            };
        }
        finally
        {
            if (Directory.Exists(preprocessingDirectory))
            {
                Directory.Delete(preprocessingDirectory, recursive: true);
            }
        }
    }

    private static StopwatchReading ExtractStopwatchReadingWithTesseract(
        string imagePath,
        StopwatchTranslator? translator)
    {
        var tesseractInputPath = imagePath;
        string? preprocessingDirectory = null;
        if (RequiresStopwatchPreprocessing(translator))
        {
            preprocessingDirectory = Path.Combine(
                Path.GetTempPath(),
                "vihs-review-capture-validator",
                Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(preprocessingDirectory);
            tesseractInputPath = Path.Combine(preprocessingDirectory, "stopwatch-preprocessed.png");
            PreprocessStopwatchImageForTesseract(imagePath, tesseractInputPath, translator!);
        }

        try
        {
        var psm = translator?.TesseractPageSegmentationMode ?? 7;
        var process = new System.Diagnostics.Process();
        process.StartInfo.FileName = "tesseract";
        process.StartInfo.ArgumentList.Add(tesseractInputPath);
        process.StartInfo.ArgumentList.Add("stdout");
        process.StartInfo.ArgumentList.Add("--psm");
        process.StartInfo.ArgumentList.Add(psm.ToString(System.Globalization.CultureInfo.InvariantCulture));
        process.StartInfo.ArgumentList.Add("-c");
        process.StartInfo.ArgumentList.Add("tessedit_char_whitelist=0123456789:.");
        process.StartInfo.RedirectStandardOutput = true;
        process.StartInfo.RedirectStandardError = true;
        process.StartInfo.UseShellExecute = false;
        process.Start();
        var stdout = process.StandardOutput.ReadToEnd();
        var stderr = process.StandardError.ReadToEnd();
        process.WaitForExit();

        if (process.ExitCode != 0)
        {
            throw new InvalidOperationException(
                $"tesseract failed for {imagePath}: {stderr.Trim()}");
        }

        var normalized = new string(stdout.Where(character => char.IsDigit(character) || character is ':' or '.').ToArray());
        if (string.IsNullOrWhiteSpace(normalized))
        {
            throw new InvalidOperationException(
                $"tesseract did not extract a stopwatch value from {imagePath}.");
        }

        if (translator?.RequireFractionalSeconds == true && !HasFractionalSeconds(normalized))
        {
            throw new InvalidOperationException(
                $"tesseract did not extract fractional seconds from {imagePath}; normalized value was {normalized}.");
        }

        return new StopwatchReading
        {
            NormalizedValue = normalized,
            Milliseconds = ParseStopwatchToMilliseconds(normalized)
        };
        }
        finally
        {
            if (preprocessingDirectory is not null && Directory.Exists(preprocessingDirectory))
            {
                Directory.Delete(preprocessingDirectory, recursive: true);
            }
        }
    }

    private static double ParseStopwatchToMilliseconds(string value)
    {
        var parts = value.Split(':', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        if (parts.Length == 0)
        {
            throw new InvalidOperationException($"Could not parse stopwatch value {value}.");
        }

        double secondsComponent;
        double minutesComponent = 0d;
        double hoursComponent = 0d;

        if (parts.Length == 1)
        {
            secondsComponent = double.Parse(parts[0], System.Globalization.CultureInfo.InvariantCulture);
        }
        else if (parts.Length == 2)
        {
            minutesComponent = double.Parse(parts[0], System.Globalization.CultureInfo.InvariantCulture);
            secondsComponent = double.Parse(parts[1], System.Globalization.CultureInfo.InvariantCulture);
        }
        else if (parts.Length == 3)
        {
            hoursComponent = double.Parse(parts[0], System.Globalization.CultureInfo.InvariantCulture);
            minutesComponent = double.Parse(parts[1], System.Globalization.CultureInfo.InvariantCulture);
            secondsComponent = double.Parse(parts[2], System.Globalization.CultureInfo.InvariantCulture);
        }
        else
        {
            throw new InvalidOperationException($"Unsupported stopwatch value {value}.");
        }

        return (((hoursComponent * 60d) + minutesComponent) * 60d + secondsComponent) * 1000d;
    }

    private static bool HasFractionalSeconds(string value)
    {
        var lastColon = value.LastIndexOf(':');
        var secondsComponent = lastColon >= 0 ? value[(lastColon + 1)..] : value;
        var dotIndex = secondsComponent.IndexOf('.');
        return dotIndex >= 0 && dotIndex < secondsComponent.Length - 1;
    }

    private static bool RequiresStopwatchPreprocessing(StopwatchTranslator? translator)
    {
        return translator is not null &&
            (translator.RelativeCropLeft is not null ||
             translator.RelativeCropTop is not null ||
             translator.RelativeCropWidth is not null ||
             translator.RelativeCropHeight is not null ||
             translator.ScaleMultiplier is not null ||
             translator.Grayscale == true);
    }

    private static List<string> BuildStopwatchPreprocessingFilters(StopwatchTranslator translator)
    {
        var filters = new List<string>();
        if (translator.RelativeCropLeft is not null ||
            translator.RelativeCropTop is not null ||
            translator.RelativeCropWidth is not null ||
            translator.RelativeCropHeight is not null)
        {
            if (translator.RelativeCropLeft is null ||
                translator.RelativeCropTop is null ||
                translator.RelativeCropWidth is null ||
                translator.RelativeCropHeight is null)
            {
                throw new InvalidOperationException(
                    "stopwatchTranslator crop preprocessing requires relativeCropLeft, relativeCropTop, relativeCropWidth, and relativeCropHeight together.");
            }

            ValidateRelativeCropValue(nameof(translator.RelativeCropLeft), translator.RelativeCropLeft.Value);
            ValidateRelativeCropValue(nameof(translator.RelativeCropTop), translator.RelativeCropTop.Value);
            ValidateRelativeCropValue(nameof(translator.RelativeCropWidth), translator.RelativeCropWidth.Value);
            ValidateRelativeCropValue(nameof(translator.RelativeCropHeight), translator.RelativeCropHeight.Value);

            if (translator.RelativeCropLeft.Value + translator.RelativeCropWidth.Value > 1d ||
                translator.RelativeCropTop.Value + translator.RelativeCropHeight.Value > 1d)
            {
                throw new InvalidOperationException(
                    "stopwatchTranslator crop preprocessing must stay within the image bounds.");
            }

            filters.Add(
                string.Format(
                    System.Globalization.CultureInfo.InvariantCulture,
                    "crop=iw*{0}:ih*{1}:iw*{2}:ih*{3}",
                    translator.RelativeCropWidth.Value,
                    translator.RelativeCropHeight.Value,
                    translator.RelativeCropLeft.Value,
                    translator.RelativeCropTop.Value));
        }

        if (translator.ScaleMultiplier is not null)
        {
            if (translator.ScaleMultiplier.Value <= 0d)
            {
                throw new InvalidOperationException("stopwatchTranslator scaleMultiplier must be greater than zero.");
            }

            filters.Add(
                string.Format(
                    System.Globalization.CultureInfo.InvariantCulture,
                    "scale=iw*{0}:ih*{0}:flags=lanczos",
                    translator.ScaleMultiplier.Value));
        }

        if (translator.Grayscale == true)
        {
            filters.Add("format=gray");
        }

        return filters;
    }

    private static void PreprocessStopwatchImageForTesseract(
        string inputImagePath,
        string outputImagePath,
        StopwatchTranslator translator)
    {
        var filters = BuildStopwatchPreprocessingFilters(translator);

        if (filters.Count == 0)
        {
            File.Copy(inputImagePath, outputImagePath, overwrite: true);
            return;
        }

        var process = new System.Diagnostics.Process();
        process.StartInfo.FileName = "ffmpeg";
        process.StartInfo.ArgumentList.Add("-y");
        process.StartInfo.ArgumentList.Add("-i");
        process.StartInfo.ArgumentList.Add(inputImagePath);
        process.StartInfo.ArgumentList.Add("-vf");
        process.StartInfo.ArgumentList.Add(string.Join(",", filters));
        process.StartInfo.ArgumentList.Add("-frames:v");
        process.StartInfo.ArgumentList.Add("1");
        process.StartInfo.ArgumentList.Add(outputImagePath);
        process.StartInfo.RedirectStandardError = true;
        process.StartInfo.RedirectStandardOutput = true;
        process.StartInfo.UseShellExecute = false;
        process.Start();
        var stdout = process.StandardOutput.ReadToEnd();
        var stderr = process.StandardError.ReadToEnd();
        process.WaitForExit();

        if (process.ExitCode != 0 || !File.Exists(outputImagePath))
        {
            throw new InvalidOperationException(
                $"ffmpeg preprocessing failed for {inputImagePath}: {(stderr + stdout).Trim()}");
        }
    }

    private static void PreprocessStopwatchImageForBinaryStrip(
        string inputImagePath,
        string outputImagePath,
        StopwatchTranslator translator)
    {
        var filters = BuildStopwatchPreprocessingFilters(translator);
        if (filters.All(filter => !string.Equals(filter, "format=gray", StringComparison.Ordinal)))
        {
            filters.Add("format=gray");
        }

        var process = new System.Diagnostics.Process();
        process.StartInfo.FileName = "ffmpeg";
        process.StartInfo.ArgumentList.Add("-y");
        process.StartInfo.ArgumentList.Add("-i");
        process.StartInfo.ArgumentList.Add(inputImagePath);
        process.StartInfo.ArgumentList.Add("-vf");
        process.StartInfo.ArgumentList.Add(string.Join(",", filters));
        process.StartInfo.ArgumentList.Add("-frames:v");
        process.StartInfo.ArgumentList.Add("1");
        process.StartInfo.ArgumentList.Add(outputImagePath);
        process.StartInfo.RedirectStandardError = true;
        process.StartInfo.RedirectStandardOutput = true;
        process.StartInfo.UseShellExecute = false;
        process.Start();
        var stdout = process.StandardOutput.ReadToEnd();
        var stderr = process.StandardError.ReadToEnd();
        process.WaitForExit();

        if (process.ExitCode != 0 || !File.Exists(outputImagePath))
        {
            throw new InvalidOperationException(
                $"ffmpeg binary-strip preprocessing failed for {inputImagePath}: {(stderr + stdout).Trim()}");
        }
    }

    private static PortableGrayMap LoadPortableGrayMap(string pgmPath)
    {
        var bytes = File.ReadAllBytes(pgmPath);
        var index = 0;

        string ReadToken()
        {
            while (index < bytes.Length)
            {
                if (bytes[index] == '#')
                {
                    while (index < bytes.Length && bytes[index] != '\n')
                    {
                        index += 1;
                    }
                }

                if (index < bytes.Length && char.IsWhiteSpace((char)bytes[index]))
                {
                    index += 1;
                    continue;
                }

                break;
            }

            var start = index;
            while (index < bytes.Length && !char.IsWhiteSpace((char)bytes[index]))
            {
                index += 1;
            }

            return System.Text.Encoding.ASCII.GetString(bytes, start, index - start);
        }

        var magic = ReadToken();
        if (!string.Equals(magic, "P5", StringComparison.Ordinal))
        {
            throw new InvalidOperationException($"Expected P5 portable gray map at {pgmPath}, found {magic}.");
        }

        var width = int.Parse(ReadToken(), System.Globalization.CultureInfo.InvariantCulture);
        var height = int.Parse(ReadToken(), System.Globalization.CultureInfo.InvariantCulture);
        var maxValue = int.Parse(ReadToken(), System.Globalization.CultureInfo.InvariantCulture);
        if (maxValue != 255)
        {
            throw new InvalidOperationException($"Portable gray map {pgmPath} uses max value {maxValue}, expected 255.");
        }

        while (index < bytes.Length && char.IsWhiteSpace((char)bytes[index]))
        {
            index += 1;
        }

        var expectedLength = width * height;
        if (bytes.Length - index < expectedLength)
        {
            throw new InvalidOperationException(
                $"Portable gray map {pgmPath} is truncated: expected {expectedLength} pixels, found {bytes.Length - index}.");
        }

        var pixels = new byte[expectedLength];
        Buffer.BlockCopy(bytes, index, pixels, 0, expectedLength);
        return new PortableGrayMap
        {
            Width = width,
            Height = height,
            Pixels = pixels
        };
    }

    private static PortableGrayMap CropPortableGrayMap(PortableGrayMap image, Rectangle bounds)
    {
        var boundedLeft = Math.Clamp(bounds.Left, 0, image.Width - 1);
        var boundedTop = Math.Clamp(bounds.Top, 0, image.Height - 1);
        var boundedRight = Math.Clamp(bounds.Right, boundedLeft + 1, image.Width);
        var boundedBottom = Math.Clamp(bounds.Bottom, boundedTop + 1, image.Height);
        var croppedWidth = boundedRight - boundedLeft;
        var croppedHeight = boundedBottom - boundedTop;
        var croppedPixels = new byte[croppedWidth * croppedHeight];

        for (var y = 0; y < croppedHeight; y += 1)
        {
            var sourceOffset = (boundedTop + y) * image.Width + boundedLeft;
            var destinationOffset = y * croppedWidth;
            Buffer.BlockCopy(image.Pixels, sourceOffset, croppedPixels, destinationOffset, croppedWidth);
        }

        return new PortableGrayMap
        {
            Width = croppedWidth,
            Height = croppedHeight,
            Pixels = croppedPixels
        };
    }

    private static Rectangle DetectNonWhiteBounds(PortableGrayMap image, byte threshold)
    {
        var minX = image.Width;
        var minY = image.Height;
        var maxX = -1;
        var maxY = -1;

        for (var y = 0; y < image.Height; y += 1)
        {
            var rowOffset = y * image.Width;
            for (var x = 0; x < image.Width; x += 1)
            {
                if (image.Pixels[rowOffset + x] >= threshold)
                {
                    continue;
                }

                if (x < minX)
                {
                    minX = x;
                }

                if (y < minY)
                {
                    minY = y;
                }

                if (x > maxX)
                {
                    maxX = x;
                }

                if (y > maxY)
                {
                    maxY = y;
                }
            }
        }

        if (maxX < minX || maxY < minY)
        {
            throw new InvalidOperationException("binary-strip-v1-auto could not find a non-white strip region in the preprocessed frame.");
        }

        return Rectangle.FromLTRB(minX, minY, maxX + 1, maxY + 1);
    }

    private static double ComputeAverageIntensity(
        PortableGrayMap image,
        int left,
        int top,
        int rightExclusive,
        int bottomExclusive)
    {
        var boundedLeft = Math.Clamp(left, 0, image.Width - 1);
        var boundedTop = Math.Clamp(top, 0, image.Height - 1);
        var boundedRight = Math.Clamp(rightExclusive, boundedLeft + 1, image.Width);
        var boundedBottom = Math.Clamp(bottomExclusive, boundedTop + 1, image.Height);
        long total = 0;
        long samples = 0;
        for (var y = boundedTop; y < boundedBottom; y += 1)
        {
            var rowOffset = y * image.Width;
            for (var x = boundedLeft; x < boundedRight; x += 1)
            {
                total += image.Pixels[rowOffset + x];
                samples += 1;
            }
        }

        return samples == 0 ? 255d : total / (double)samples;
    }

    private static void ValidateRelativeCropValue(string propertyName, double value)
    {
        if (value <= 0d || value > 1d)
        {
            throw new InvalidOperationException($"{propertyName} must be greater than zero and at most one.");
        }
    }

    private static int EnsureNonDecreasingFrameTimeline(IReadOnlyList<double> values, string manifestPath)
    {
        var duplicateFrameCount = 0;
        for (var index = 1; index < values.Count; index += 1)
        {
            if (values[index] < values[index - 1])
            {
                throw new InvalidOperationException(
                    $"Run manifest {manifestPath} must keep non-decreasing frame timing values; frame {index - 1}={values[index - 1]:F3}ms, frame {index}={values[index]:F3}ms.");
            }

            if (values[index] == values[index - 1])
            {
                duplicateFrameCount += 1;
            }
        }

        return duplicateFrameCount;
    }

    private static void ValidateHandshakeAnnotations(IReadOnlyList<HandshakeAnnotation> annotations)
    {
        if (annotations.Count == 0)
        {
            return;
        }

        var expectedEdges = new HashSet<string>(HandshakeOrder, StringComparer.Ordinal);
        foreach (var group in annotations.GroupBy(annotation => annotation.CycleId, StringComparer.Ordinal))
        {
            var ordered = group.OrderBy(annotation => annotation.RelativeMilliseconds).ToArray();
            var seenEdges = new HashSet<string>(StringComparer.Ordinal);
            for (var index = 0; index < ordered.Length; index += 1)
            {
                var annotation = ordered[index];
                if (!expectedEdges.Contains(annotation.Edge))
                {
                    throw new InvalidOperationException(
                        $"Handshake cycle {group.Key} uses unknown edge {annotation.Edge}.");
                }

                if (!seenEdges.Add(annotation.Edge))
                {
                    throw new InvalidOperationException(
                        $"Handshake cycle {group.Key} repeats edge {annotation.Edge}.");
                }

                if (!string.Equals(annotation.Edge, HandshakeOrder[index], StringComparison.Ordinal))
                {
                    throw new InvalidOperationException(
                        $"Handshake cycle {group.Key} edge order is invalid; expected {HandshakeOrder[index]}, found {annotation.Edge}.");
                }
            }

            if (seenEdges.Count != HandshakeOrder.Length)
            {
                throw new InvalidOperationException(
                    $"Handshake cycle {group.Key} must retain all four edges: {string.Join(", ", HandshakeOrder)}.");
            }
        }
    }

    private static double ComputeStandardDeviation(IReadOnlyList<double> values)
    {
        if (values.Count == 0)
        {
            return 0d;
        }

        var average = values.Average();
        var variance = values.Average(value => Math.Pow(value - average, 2d));
        return Math.Sqrt(variance);
    }

    private static T LoadJson<T>(string path)
    {
        var payload = File.ReadAllText(path);
        var parsed = JsonSerializer.Deserialize<T>(payload, JsonOptions);
        return parsed ?? throw new InvalidOperationException($"Could not deserialize {path} into {typeof(T).Name}.");
    }

    private static CalibrationMarkerObservation ObserveCalibrationMarker(
        string imagePath,
        CalibrationGeometry actualGeometry,
        CalibrationMarker marker,
        double maximumColorDistance)
    {
        var sampleRegion = ResolveCalibrationSampleRegion(actualGeometry, marker);
        var sampledColor = SampleAverageColorWithFfmpeg(imagePath, sampleRegion);
        var expectedColor = marker.ExpectedColorRgb
            ?? throw new InvalidOperationException($"Calibration marker {marker.Id ?? "<unknown>"} is missing expectedColorRgb.");
        var distance = ComputeColorDistance(expectedColor, sampledColor);
        return new CalibrationMarkerObservation
        {
            Id = marker.Id ?? string.Empty,
            Role = marker.Role ?? string.Empty,
            Region = sampleRegion,
            ExpectedColorRgb = expectedColor,
            SampledColorRgb = sampledColor,
            ColorDistance = distance,
            Matched = distance <= maximumColorDistance
        };
    }

    private static CalibrationSampleRegion ResolveCalibrationSampleRegion(CalibrationGeometry geometry, CalibrationMarker marker)
    {
        if (marker.RelativeLeft is null ||
            marker.RelativeTop is null ||
            marker.RelativeWidth is null ||
            marker.RelativeHeight is null)
        {
            throw new InvalidOperationException($"Calibration marker {marker.Id ?? "<unknown>"} is missing one or more relative bounds.");
        }

        var left = Math.Clamp((int)Math.Round(geometry.Width * marker.RelativeLeft.Value, MidpointRounding.AwayFromZero), 0, Math.Max(0, geometry.Width - 1));
        var top = Math.Clamp((int)Math.Round(geometry.Height * marker.RelativeTop.Value, MidpointRounding.AwayFromZero), 0, Math.Max(0, geometry.Height - 1));
        var width = Math.Max(1, (int)Math.Round(geometry.Width * marker.RelativeWidth.Value, MidpointRounding.AwayFromZero));
        var height = Math.Max(1, (int)Math.Round(geometry.Height * marker.RelativeHeight.Value, MidpointRounding.AwayFromZero));
        width = Math.Min(width, geometry.Width - left);
        height = Math.Min(height, geometry.Height - top);

        return new CalibrationSampleRegion
        {
            Left = left,
            Top = top,
            Width = width,
            Height = height
        };
    }

    private static CalibrationColor SampleAverageColorWithFfmpeg(string imagePath, CalibrationSampleRegion sampleRegion)
    {
        var process = new System.Diagnostics.Process();
        process.StartInfo.FileName = "ffmpeg";
        process.StartInfo.ArgumentList.Add("-v");
        process.StartInfo.ArgumentList.Add("error");
        process.StartInfo.ArgumentList.Add("-i");
        process.StartInfo.ArgumentList.Add(imagePath);
        process.StartInfo.ArgumentList.Add("-vf");
        process.StartInfo.ArgumentList.Add(
            string.Format(
                System.Globalization.CultureInfo.InvariantCulture,
                "crop={0}:{1}:{2}:{3},scale=1:1:flags=area,format=rgb24",
                sampleRegion.Width,
                sampleRegion.Height,
                sampleRegion.Left,
                sampleRegion.Top));
        process.StartInfo.ArgumentList.Add("-frames:v");
        process.StartInfo.ArgumentList.Add("1");
        process.StartInfo.ArgumentList.Add("-f");
        process.StartInfo.ArgumentList.Add("rawvideo");
        process.StartInfo.ArgumentList.Add("-pix_fmt");
        process.StartInfo.ArgumentList.Add("rgb24");
        process.StartInfo.ArgumentList.Add("-");
        process.StartInfo.RedirectStandardOutput = true;
        process.StartInfo.RedirectStandardError = true;
        process.StartInfo.UseShellExecute = false;
        process.Start();

        using var outputStream = new MemoryStream();
        process.StandardOutput.BaseStream.CopyTo(outputStream);
        var stderr = process.StandardError.ReadToEnd();
        process.WaitForExit();

        var bytes = outputStream.ToArray();
        if (process.ExitCode != 0 || bytes.Length < 3)
        {
            throw new InvalidOperationException(
                $"ffmpeg calibration sampling failed for {imagePath}: {stderr.Trim()}");
        }

        return new CalibrationColor
        {
            R = bytes[0],
            G = bytes[1],
            B = bytes[2]
        };
    }

    private static double ComputeColorDistance(CalibrationColor expected, CalibrationColor sampled)
    {
        var redDelta = expected.R - sampled.R;
        var greenDelta = expected.G - sampled.G;
        var blueDelta = expected.B - sampled.B;
        return Math.Sqrt((redDelta * redDelta) + (greenDelta * greenDelta) + (blueDelta * blueDelta));
    }

    private static CalibrationGeometry ReadPngGeometry(string imagePath)
    {
        var bytes = File.ReadAllBytes(imagePath);
        if (bytes.Length < 24)
        {
            throw new InvalidOperationException($"PNG payload {imagePath} is too small to read geometry.");
        }

        ReadOnlySpan<byte> expectedSignature = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];
        if (!bytes.AsSpan(0, expectedSignature.Length).SequenceEqual(expectedSignature))
        {
            throw new InvalidOperationException($"Calibration image {imagePath} must be a PNG.");
        }

        return new CalibrationGeometry
        {
            Width = ReadInt32BigEndian(bytes, 16),
            Height = ReadInt32BigEndian(bytes, 20)
        };
    }

    private static int ReadInt32BigEndian(byte[] bytes, int index)
    {
        return
            (bytes[index] << 24) |
            (bytes[index + 1] << 16) |
            (bytes[index + 2] << 8) |
            bytes[index + 3];
    }

    private static string ClassifyCalibration(IReadOnlyList<CalibrationMarkerObservation> observations, bool geometryMatches)
    {
        if (!geometryMatches)
        {
            return "dimension-mismatch";
        }

        if (observations.All(observation => observation.Matched))
        {
            return "full-frame-authoritative";
        }

        bool Matched(string role) =>
            observations.FirstOrDefault(observation => string.Equals(observation.Role, role, StringComparison.Ordinal))?.Matched == true;

        var leftMissing = !Matched("top-left") && !Matched("left-center") && !Matched("bottom-left");
        var rightMissing = !Matched("top-right") && !Matched("right-center") && !Matched("bottom-right");
        var topMissing = !Matched("top-left") && !Matched("top-center") && !Matched("top-right");
        var bottomMissing = !Matched("bottom-left") && !Matched("bottom-center") && !Matched("bottom-right");

        if (rightMissing && !leftMissing)
        {
            return "clipped-right";
        }

        if (leftMissing && !rightMissing)
        {
            return "clipped-left";
        }

        if (topMissing && !bottomMissing)
        {
            return "clipped-top";
        }

        if (bottomMissing && !topMissing)
        {
            return "clipped-bottom";
        }

        if ((leftMissing && rightMissing) || (topMissing && bottomMissing))
        {
            return "scaled-or-aspect-mismatch";
        }

        return "translated-or-distorted";
    }
}

internal sealed class ValidationOutput
{
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public RunValidationSummary? Run { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public SuiteValidationSummary? Suite { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public CalibrationValidationSummary? Calibration { get; init; }

    [JsonIgnore]
    public string SummaryLine =>
        Run is not null
            ? $"[review-capture-validator] {Run.RunId} passed at {Run.TargetFps:F3} fps on {Run.SurfaceId}."
            : Calibration is not null
                ? $"[review-capture-validator] {Calibration.CalibrationImagePath} classified as {Calibration.Classification}."
            : $"[review-capture-validator] {Suite?.SuiteId ?? "<unknown-suite>"} passed with {Suite?.Runs.Count ?? 0} runs.";

    public static ValidationOutput ForRun(RunValidationSummary summary) => new() { Run = summary };

    public static ValidationOutput ForSuite(SuiteValidationSummary summary) => new() { Suite = summary };

    public static ValidationOutput ForCalibration(CalibrationValidationSummary summary) => new() { Calibration = summary };
}

internal sealed class SuiteValidationSummary
{
    public required string SuitePath { get; init; }
    public string? SuiteId { get; init; }
    public required string ValidationSinkId { get; init; }
    public required string FirstRunSurfaceId { get; init; }
    public required IReadOnlyList<RunValidationSummary> Runs { get; init; }
    public required IReadOnlyList<GovernedRateSelection> GovernedRateSelection { get; init; }
}

internal sealed class GovernedRateSelection
{
    public required string SurfaceId { get; init; }
    public required double HighestPassingTargetFps { get; init; }
}

internal sealed class RunValidationSummary
{
    public required string ManifestPath { get; init; }
    public required string RunId { get; init; }
    public string? AttemptId { get; init; }
    public required string SurfaceId { get; init; }
    public required string ValidationSinkId { get; init; }
    public required double TargetFps { get; init; }
    public required DateTimeOffset SampleStartedAtUtc { get; init; }
    public required double SampleDurationSeconds { get; init; }
    public required double RequiredSampleDurationSeconds { get; init; }
    public required int FrameCount { get; init; }
    public required string TimestampSource { get; init; }
    public required double EffectiveFps { get; init; }
    public required double AverageFrameIntervalMilliseconds { get; init; }
    public required double MinimumFrameIntervalMilliseconds { get; init; }
    public required double MaximumFrameIntervalMilliseconds { get; init; }
    public required double MeanAbsoluteIntervalErrorMilliseconds { get; init; }
    public required double MaximumAbsoluteIntervalErrorMilliseconds { get; init; }
    public required double JitterStandardDeviationMilliseconds { get; init; }
    public required int EstimatedDroppedFrames { get; init; }
    public required int EstimatedDuplicateFrames { get; init; }
    public required int HandshakeCycleCount { get; init; }
    public required bool Passed { get; init; }
    public required IReadOnlyList<string> Failures { get; init; }
}

internal sealed class CalibrationValidationSummary
{
    public required string CalibrationMetadataPath { get; init; }
    public required string CalibrationImagePath { get; init; }
    public required string SurfaceId { get; init; }
    public required CalibrationGeometry ExpectedGeometry { get; init; }
    public required CalibrationGeometry ActualGeometry { get; init; }
    public required string Classification { get; init; }
    public required double MaximumColorDistance { get; init; }
    public required bool Passed { get; init; }
    public required IReadOnlyList<CalibrationMarkerObservation> MarkerObservations { get; init; }
    public required IReadOnlyList<string> Failures { get; init; }
}

internal sealed class SuiteManifest
{
    public string? SchemaVersion { get; init; }
    public string? SuiteId { get; init; }
    public string? ValidationSinkId { get; init; }
    public List<RunReference> Runs { get; init; } = [];
}

internal sealed class RunReference
{
    public string? ManifestPath { get; init; }
}

internal sealed class RunManifest
{
    public string? SchemaVersion { get; init; }
    public string? RunId { get; init; }
    public string? AttemptId { get; init; }
    public string? SurfaceId { get; init; }
    public string? ValidationSinkId { get; init; }
    public string? TimestampSource { get; init; }
    public double TargetFps { get; init; }
    public DateTimeOffset SampleStartedAtUtc { get; init; }
    public List<FrameRecord> Frames { get; init; } = [];
    public List<HandshakeAnnotation>? HandshakeAnnotations { get; init; }
    public ErrorBounds? ErrorBounds { get; init; }
    public StopwatchTranslator? StopwatchTranslator { get; init; }
}

internal sealed class CalibrationSurfaceMetadata
{
    public string? SchemaVersion { get; init; }
    public string? SurfaceId { get; init; }
    public CalibrationScreenBounds? ScreenBounds { get; init; }
    public double? MaximumColorDistance { get; init; }
    public List<CalibrationMarker> Markers { get; init; } = [];
}

internal sealed class CalibrationScreenBounds
{
    public int X { get; init; }
    public int Y { get; init; }
    public int Width { get; init; }
    public int Height { get; init; }
}

internal sealed class CalibrationMarker
{
    public string? Id { get; init; }
    public string? Role { get; init; }
    public double? RelativeLeft { get; init; }
    public double? RelativeTop { get; init; }
    public double? RelativeWidth { get; init; }
    public double? RelativeHeight { get; init; }
    public CalibrationColor? ExpectedColorRgb { get; init; }
}

internal sealed class CalibrationSampleRegion
{
    public int Left { get; init; }
    public int Top { get; init; }
    public int Width { get; init; }
    public int Height { get; init; }
}

internal sealed class CalibrationColor
{
    public int R { get; init; }
    public int G { get; init; }
    public int B { get; init; }
}

internal sealed class CalibrationMarkerObservation
{
    public required string Id { get; init; }
    public required string Role { get; init; }
    public required CalibrationSampleRegion Region { get; init; }
    public required CalibrationColor ExpectedColorRgb { get; init; }
    public required CalibrationColor SampledColorRgb { get; init; }
    public required double ColorDistance { get; init; }
    public required bool Matched { get; init; }
}

internal sealed class CalibrationGeometry
{
    public required int Width { get; init; }
    public required int Height { get; init; }
}

internal sealed class FrameRecord
{
    public int Index { get; init; }
    public double? RelativeMilliseconds { get; init; }
    public string? ImagePath { get; init; }
    public string? Sha256 { get; init; }
}

internal sealed class HandshakeAnnotation
{
    public string CycleId { get; init; } = string.Empty;
    public string Edge { get; init; } = string.Empty;
    public double RelativeMilliseconds { get; init; }
}

internal sealed class ErrorBounds
{
    public double? MaximumMeanAbsoluteIntervalErrorMilliseconds { get; init; }
    public double? MaximumAbsoluteIntervalErrorMilliseconds { get; init; }
    public int? MaximumEstimatedDroppedFrames { get; init; }
}

internal sealed class PortableGrayMap
{
    public required int Width { get; init; }
    public required int Height { get; init; }
    public required byte[] Pixels { get; init; }
}

internal sealed class StopwatchTranslator
{
    public string? Mode { get; init; }
    public int? TesseractPageSegmentationMode { get; init; }
    public double? RelativeCropLeft { get; init; }
    public double? RelativeCropTop { get; init; }
    public double? RelativeCropWidth { get; init; }
    public double? RelativeCropHeight { get; init; }
    public double? ScaleMultiplier { get; init; }
    public bool? Grayscale { get; init; }
    public bool? RequireFractionalSeconds { get; init; }
}

internal sealed class ResolvedFrameTimeline
{
    public required string Source { get; init; }
    public required IReadOnlyList<double> Values { get; init; }
}

internal sealed class StopwatchReading
{
    public required string NormalizedValue { get; init; }
    public required double Milliseconds { get; init; }
}
