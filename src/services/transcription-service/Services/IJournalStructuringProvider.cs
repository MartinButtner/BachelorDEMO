using TranscriptionService.Contracts;

namespace TranscriptionService.Services;

public interface IJournalStructuringProvider
{
    Task<DentalJournalEntry> StructureAsync(
        string transcription,
        CancellationToken cancellationToken = default);
}
