using Microsoft.AspNetCore.Mvc;
using TranscriptionService.Contracts;
using TranscriptionService.Services;

namespace TranscriptionService.Controllers;

[ApiController]
[Route("api/transcriptions")]
public sealed class TranscriptionsController(
    ITranscriptionProvider provider,
    IJournalStructuringProvider journalProvider,
    ILogger<TranscriptionsController> logger,
    IStatusExaminationProvider? examinationProvider = null) : ControllerBase
{
    private const long MaxFileBytes = 10 * 1024 * 1024;
    private static readonly HashSet<string> AllowedExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".wav", ".mp3", ".m4a", ".webm", ".ogg", ".mp4"
    };

    [HttpPost]
    [Consumes("multipart/form-data")]
    [ProducesResponseType<TranscriptionResponse>(StatusCodes.Status200OK)]
    public async Task<ActionResult<TranscriptionResponse>> Create(
        [FromForm] IFormFile? file,
        CancellationToken cancellationToken,
        [FromForm] string? journalType = null)
    {
        if (journalType is not null && journalType != "statusExamination")
            return Problem(statusCode: 400, title: "Ukendt journaltype.");
        if (file is null || file.Length == 0)
            return Problem(statusCode: 400, title: "Lydfil mangler.",
                detail: "Send en ikke-tom lydfil i formularfeltet 'file'.");

        if (file.Length > MaxFileBytes)
            return Problem(statusCode: 413, title: "Filen er for stor.",
                detail: "Vælg en lydfil på højst 10 MB.");

        // Never use the supplied filename as a filesystem path.
        var fileName = Path.GetFileName(file.FileName.Replace('\\', '/'));
        if (!AllowedExtensions.Contains(Path.GetExtension(fileName)))
            return Problem(statusCode: 415, title: "Filtypen understøttes ikke.",
                detail: "Brug WAV, MP3, M4A, WebM, OGG eller MP4-lyd.");

        await using var stream = file.OpenReadStream();
        var text = await provider.TranscribeAsync(stream, fileName, cancellationToken);
        try
        {
            if (journalType == "statusExamination")
            {
                if (examinationProvider is null) throw new JournalStructuringException("Statusundersøgelse er ikke konfigureret.");
                var examination = await examinationProvider.StructureExaminationAsync(text, cancellationToken);
                return Ok(new TranscriptionResponse(text, null, Examination: examination));
            }
            var journal = await journalProvider.StructureAsync(text, cancellationToken);
            return Ok(new TranscriptionResponse(text, journal));
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            throw;
        }
        catch (JournalStructuringException error)
        {
            return Ok(new TranscriptionResponse(text, null, error.Message));
        }
        catch (Exception error)
        {
            logger.LogError(error, "Journal structuring failed after successful transcription.");
            return Ok(new TranscriptionResponse(text, null,
                "Journalstruktureringen fejlede. Transskriptionen er bevaret; udfyld felterne manuelt."));
        }
    }
}

public sealed record TranscriptionResponse(
    string Transcription, DentalJournalEntry? Journal, string? JournalError = null, StatusExamination? Examination = null)
{
    // Keep iteration 1 clients working while the frontend uses the new response.
    public string Text => Transcription;
}
