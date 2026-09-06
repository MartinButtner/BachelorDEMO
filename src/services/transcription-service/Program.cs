using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Http.Features;
using TranscriptionService.Services;

var builder = WebApplication.CreateBuilder(args);

// Keep the entire bounded multipart upload in memory, including form buffering.
const int requestLimit = 11 * 1024 * 1024;
builder.WebHost.ConfigureKestrel(options => options.Limits.MaxRequestBodySize = requestLimit);
builder.Services.Configure<FormOptions>(options =>
{
    options.MultipartBodyLengthLimit = requestLimit;
    options.MemoryBufferThreshold = requestLimit;
});
builder.Services.AddControllers();
builder.Services.AddProblemDetails();
builder.Services.AddCors(options => options.AddDefaultPolicy(policy => policy
    .WithOrigins("http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:3000", "http://127.0.0.1:3000")
    .AllowAnyHeader()
    .WithMethods("POST")));

// One local model shared by the service; inference is serialized inside the provider.
builder.Services.AddSingleton<ITranscriptionProvider, WhisperTranscriptionProvider>();
builder.Services.Configure<OllamaOptions>(builder.Configuration.GetSection("Ollama"));
builder.Services.AddHttpClient<IJournalStructuringProvider, OllamaJournalStructuringProvider>(client =>
{
    // The provider owns a configurable timeout and distinguishes it from user cancellation.
    client.Timeout = Timeout.InfiniteTimeSpan;
});

builder.Services.AddHttpClient<IStatusExaminationProvider, OllamaJournalStructuringProvider>(client =>
    client.Timeout = Timeout.InfiniteTimeSpan);

// Preserve the legacy mock endpoint for existing Memo Service clients.
// The new UI uses the real Whisper/Ollama controller at /api/transcriptions.
builder.Services.AddScoped<TranscriptionService.Domain.ITranscriptionProvider,
    TranscriptionService.Infrastructure.MockOmilonTranscriptionProvider>();
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();

var app = builder.Build();
app.UseExceptionHandler(handler => handler.Run(async context =>
{
    var exception = context.Features.Get<IExceptionHandlerFeature>()?.Error;
    if (exception is OperationCanceledException && context.RequestAborted.IsCancellationRequested)
        return;

    var status = exception is BadHttpRequestException badRequest
        ? badRequest.StatusCode
        : StatusCodes.Status500InternalServerError;
    await Results.Problem(
        statusCode: status,
        title: status == 413 ? "Filen er for stor." : "Transskriptionen kunne ikke gennemføres.",
        detail: exception is BadHttpRequestException validationError
            ? validationError.Message
            : "Prøv igen om et øjeblik. Kontrollér backendens Whisper- og FFmpeg-konfiguration."
    ).ExecuteAsync(context);
}));
app.UseStatusCodePages();
app.UseCors();
app.UseSwagger();
app.UseSwaggerUI();
app.MapGet("/health", () => Results.Ok(new { status = "healthy" }));
app.MapPost("/internal/transcriptions", async (
    HttpRequest request, TranscriptionService.Domain.ITranscriptionProvider provider, CancellationToken ct) =>
{
    if (!Guid.TryParse(request.Headers["X-Memo-Id"], out var memoId))
        return Results.BadRequest(new { error = "X-Memo-Id must be a UUID" });
    var result = await provider.TranscribeAsync(new TranscriptionService.Domain.AudioInput(
        request.Body, "processed.wav", request.ContentType ?? "audio/wav", memoId), ct);
    return Results.Ok(result);
});
app.MapControllers();
app.Run();
