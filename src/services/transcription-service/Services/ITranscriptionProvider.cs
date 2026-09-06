namespace TranscriptionService.Services;

public interface ITranscriptionProvider
{
    Task<string> TranscribeAsync(Stream audioStream, string fileName, CancellationToken cancellationToken = default);
}
