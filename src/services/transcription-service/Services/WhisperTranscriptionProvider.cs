using System.Diagnostics;
using System.Text;
using Whisper.net;

namespace TranscriptionService.Services;

public sealed class WhisperTranscriptionProvider : ITranscriptionProvider, IDisposable
{
    private const int SampleRate = 16000;
    private const int MaxSeconds = 120;
    private readonly string modelPath;
    private readonly string ffmpegPath;
    private readonly string language;
    private readonly SemaphoreSlim gate = new(1, 1);
    private WhisperFactory? factory;

    public WhisperTranscriptionProvider(IConfiguration configuration, IHostEnvironment environment)
    {
        modelPath = Path.GetFullPath(configuration["Whisper:ModelPath"] ?? "models/ggml-small.bin",
            environment.ContentRootPath);
        ffmpegPath = configuration["Whisper:FfmpegPath"] ?? "ffmpeg";
        language = configuration["Whisper:Language"] ?? "da";
    }

    public async Task<string> TranscribeAsync(Stream audioStream, string fileName,
        CancellationToken cancellationToken = default)
    {
        await gate.WaitAsync(cancellationToken);
        try
        {
            if (!File.Exists(modelPath))
                throw new BadHttpRequestException(
                    "Whisper-modellen mangler. Følg modelopsætningen i README.md, og genstart backend.", 503);

            var samples = await DecodeAsync(audioStream, cancellationToken);
            // Avoid hallucinated transcripts for digital silence or near-silent input.
            if (samples.Length < SampleRate / 4 || !samples.Any(sample => Math.Abs(sample) > 0.001f))
                throw new BadHttpRequestException("Der blev ikke fundet lyd. Prøv en tydeligere optagelse.", 422);

            factory ??= WhisperFactory.FromPath(modelPath);
            await using var processor = factory.CreateBuilder()
                .WithLanguage(language)
                // Vocabulary context helps spelling; the transcript still comes from the audio.
                .WithPrompt("Dansk tandlægediktat. Statusundersøgelse, anamnese, symptomer, smerter, slimhinder, mundhygiejne, gingiva, parodontium, blødning, pocher, caries, distalt, mesialt, okklusalt, kompositfyldning. Haderups nomenklatur: plus og minus.")
                .WithThreads(Math.Clamp(Environment.ProcessorCount / 2, 1, 8))
                .Build();
            var text = new StringBuilder();
            await foreach (var segment in processor.ProcessAsync(samples, cancellationToken))
            {
                if (string.IsNullOrWhiteSpace(segment.Text)) continue;
                if (text.Length > 0) text.Append(' ');
                text.Append(segment.Text.Trim());
            }
            if (text.Length == 0)
                throw new BadHttpRequestException("Ingen tale kunne genkendes. Prøv en tydeligere optagelse.", 422);
            return text.ToString();
        }
        finally { gate.Release(); }
    }

    private async Task<float[]> DecodeAsync(Stream audioStream, CancellationToken cancellationToken)
    {
        // A seekable input also supports M4A/MP4 files with metadata at the end.
        var directory = Directory.CreateTempSubdirectory("memo-transcription-");
        try
        {
            var inputPath = Path.Combine(directory.FullName, "input.audio");
            await using (var input = File.Create(inputPath))
                await audioStream.CopyToAsync(input, cancellationToken);

            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            timeout.CancelAfter(TimeSpan.FromSeconds(30));
            using var process = new Process
            {
                StartInfo = new ProcessStartInfo(ffmpegPath)
                {
                    RedirectStandardOutput = true,
                    RedirectStandardError = true,
                    UseShellExecute = false,
                    CreateNoWindow = true
                }
            };
            // Only local file/pipe protocols; never follow network URLs embedded in an upload.
            foreach (var argument in new[] {
                "-nostdin", "-hide_banner", "-loglevel", "error", "-protocol_whitelist", "file,pipe",
                "-i", inputPath, "-map", "0:a:0", "-vn", "-t", (MaxSeconds + 1).ToString(),
                "-ac", "1", "-ar", SampleRate.ToString(), "-f", "f32le", "pipe:1"
            }) process.StartInfo.ArgumentList.Add(argument);

            try { process.Start(); }
            catch (System.ComponentModel.Win32Exception)
            {
                throw new BadHttpRequestException(
                    "FFmpeg blev ikke fundet. Installér FFmpeg, eller indstil Whisper:FfmpegPath i backend/appsettings.json.", 503);
            }

            try
            {
                // Drain both pipes concurrently so FFmpeg cannot deadlock.
                var errors = process.StandardError.ReadToEndAsync(timeout.Token);
                using var pcm = new MemoryStream();
                await process.StandardOutput.BaseStream.CopyToAsync(pcm, timeout.Token);
                await process.WaitForExitAsync(timeout.Token);
                await errors;
                if (process.ExitCode != 0 || pcm.Length == 0)
                    throw new BadHttpRequestException("Lydfilen kunne ikke læses. Vælg en gyldig lydfil.", 422);
                if (pcm.Length > MaxSeconds * SampleRate * sizeof(float))
                    throw new BadHttpRequestException("Lydmemoet må højst vare 2 minutter.", 422);
                var samples = new float[pcm.Length / sizeof(float)];
                Buffer.BlockCopy(pcm.GetBuffer(), 0, samples, 0, checked((int)pcm.Length));
                return samples;
            }
            catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
            {
                throw new BadHttpRequestException("Lydfilen tog for lang tid at læse. Prøv en kortere optagelse.", 422);
            }
            finally
            {
                if (!process.HasExited)
                {
                    process.Kill(entireProcessTree: true);
                    await process.WaitForExitAsync(CancellationToken.None);
                }
            }
        }
        finally { directory.Delete(recursive: true); }
    }

    public void Dispose()
    {
        factory?.Dispose();
        gate.Dispose();
    }
}
