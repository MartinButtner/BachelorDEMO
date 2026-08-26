using System.Text.Json.Serialization;
using MemoService.Application;
using MemoService.Domain;
using MemoService.Infrastructure;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);
builder.Services.ConfigureHttpJsonOptions(options => options.SerializerOptions.Converters.Add(new JsonStringEnumConverter()));
builder.Services.AddDbContext<MemoDb>(options => options.UseNpgsql(builder.Configuration.GetConnectionString("Memo") ?? "Host=postgres;Database=dental;Username=prototype;Password=prototype"));
builder.Services.AddScoped<IAudioStorage, LocalFileAudioStorage>();
builder.Services.AddScoped<MemoWorkflow>();
builder.Services.AddHttpClient();
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();
builder.Services.AddCors(options => options.AddDefaultPolicy(policy => policy.AllowAnyOrigin().AllowAnyHeader().AllowAnyMethod()));
var app = builder.Build();
app.UseCors(); app.UseSwagger(); app.UseSwaggerUI();
using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<MemoDb>();
    await db.Database.ExecuteSqlRawAsync("""
        CREATE SCHEMA IF NOT EXISTS memo;
        CREATE TABLE IF NOT EXISTS memo."Memos" (
            "Id" uuid NOT NULL PRIMARY KEY,
            "PatientId" text NOT NULL,
            "TreatmentType" text NOT NULL,
            "SourceType" text NOT NULL,
            "Status" text NOT NULL,
            "OriginalAudioPath" text NULL,
            "ProcessedAudioPath" text NULL,
            "TranscriptionId" uuid NULL,
            "JournalDraftId" uuid NULL,
            "CreatedAt" timestamp with time zone NOT NULL,
            "UpdatedAt" timestamp with time zone NOT NULL,
            "ErrorMessage" text NULL
        );
        CREATE INDEX IF NOT EXISTS "IX_Memos_CreatedAt" ON memo."Memos" ("CreatedAt");
        """);
}
app.MapGet("/health", () => Results.Ok(new { status = "healthy" }));
app.MapPost("/api/memos", async (HttpRequest request, MemoDb db, IAudioStorage storage, IServiceScopeFactory scopeFactory, CancellationToken ct) =>
{
    var form = await request.ReadFormAsync(ct); var audio = form.Files.GetFile("audio");
    if (audio is null || audio.Length == 0) return Results.BadRequest(new { error = "An audio file is required" });
    var memo = new Memo(form["patientId"]!, form["treatmentType"].FirstOrDefault() ?? "Filling", form["sourceType"].FirstOrDefault() ?? "Upload", "pending");
    await using var input = audio.OpenReadStream(); memo.SetOriginalAudio(await storage.SaveAsync(memo.Id, input, audio.FileName, ct));
    db.Memos.Add(memo); await db.SaveChangesAsync(ct);
    _ = Task.Run(async () => { using var scope = scopeFactory.CreateScope(); await scope.ServiceProvider.GetRequiredService<MemoWorkflow>().ProcessAsync(memo.Id, CancellationToken.None); });
    return Results.Accepted($"/api/memos/{memo.Id}", new { memoId = memo.Id, status = memo.Status.ToString() });
});
app.MapGet("/api/memos/{id:guid}", async (Guid id, MemoDb db) => await db.Memos.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id) is { } memo ? Results.Ok(memo) : Results.NotFound());
app.MapPost("/api/memos/{id:guid}/approved", async (Guid id, MemoDb db) => { var memo = await db.Memos.FindAsync(id); if (memo is null) return Results.NotFound(); memo.MoveTo(MemoStatus.Approved); await db.SaveChangesAsync(); return Results.Ok(new { memoId = id, status = memo.Status.ToString() }); });
app.Run();
