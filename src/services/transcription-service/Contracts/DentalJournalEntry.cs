using System.Text.Json.Serialization;

namespace TranscriptionService.Contracts;

public sealed class DentalJournalEntry
{
    [JsonRequired]
    public int? ToothNumber { get; init; }

    [JsonRequired]
    public string? Diagnosis { get; init; }

    [JsonRequired]
    public string? Surface { get; init; }

    [JsonRequired]
    public string? Treatment { get; init; }
}
