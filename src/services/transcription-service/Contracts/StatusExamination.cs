using System.Text.Json.Serialization;

namespace TranscriptionService.Contracts;

public sealed class StatusExamination
{
    [JsonRequired] public string? MedicalHistory { get; set; }
    [JsonRequired] public string? Symptoms { get; set; }
    [JsonRequired] public string? Mucosa { get; set; }
    [JsonRequired] public string? Periodontal { get; set; }
    [JsonRequired] public string? OralHygiene { get; set; }
    [JsonRequired] public string? Occlusion { get; set; }
    [JsonRequired] public string? Assessment { get; set; }
    [JsonRequired] public string? Plan { get; set; }
    public List<string> Warnings { get; set; } = [];
    [JsonRequired] public List<ToothFinding> Findings { get; set; } = [];
}

public sealed class ToothFinding
{
    [JsonRequired] public string? Tooth { get; set; }
    [JsonRequired] public string[] Surfaces { get; set; } = [];
    [JsonRequired] public string? Status { get; set; }
    [JsonRequired] public string Description { get; set; } = "";
    [JsonRequired] public string Source { get; set; } = "";
    public string? Warning { get; set; }
}
