namespace TranscriptionService.Services;

public sealed class OllamaOptions
{
    public string BaseUrl { get; set; } = "";
    public string Model { get; set; } = "";
    public int TimeoutSeconds { get; set; } = 90;
}
