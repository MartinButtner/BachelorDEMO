using System.Text.Json;
using Microsoft.EntityFrameworkCore;

static class StatusExaminationEndpoints
{
    public static void MapStatusExaminations(this WebApplication app)
    {
        app.MapPost("/api/patients/{id}/status-examinations", async (
            string id, ApprovedExamination input, JournalDb db, HttpRequest request, CancellationToken ct) =>
        {
            if (!Valid(input)) return Results.BadRequest(new { error = "Ugyldig statusundersøgelse. Kontrollér felter, tænder og flader." });
            if (!await db.Patients.AnyAsync(p => p.Id == id, ct)) return Results.NotFound(new { error = "Patienten findes ikke." });
            // Stable draft ID: a retry after a lost response must not create another journal note.
            var existing = await db.JournalNotes.AsNoTracking().FirstOrDefaultAsync(n => n.Id == input.DraftId, ct);
            if (existing is not null)
                return existing.PatientId == id ? Results.Ok(existing) : Results.Conflict(new { error = "Forslaget tilhører en anden patient." });

            var now = DateTimeOffset.UtcNow;
            var note = new JournalNote
            {
                Id = input.DraftId, PatientId = id, EncounterDate = now, CreatedAt = now,
                LockedAt = now.AddDays(7), Status = "completed", ServiceCode = "",
                ProviderInitials = input.Note.ProviderInitials, Subjective = input.Note.Subjective,
                Objective = input.Note.Objective, Assessment = input.Note.Assessment, Plan = input.Note.Plan
            };
            db.JournalNotes.Add(note);
            foreach (var patch in input.Teeth)
            {
                var tooth = await db.Teeth.FindAsync([id, patch.Number], ct);
                var previous = tooth?.Status ?? (patch.Number switch
                { 26 => "filling", 16 => "crown", 46 => "caries", 36 => "root", _ => "healthy" });
                if (tooth is null)
                {
                    tooth = new ToothState { PatientId = id, Number = patch.Number };
                    db.Teeth.Add(tooth);
                }
                var surfaces = JsonSerializer.Deserialize<Dictionary<string, string>>(tooth.SurfacesJson) ?? [];
                foreach (var (surface, status) in patch.Surfaces) surfaces[surface] = status;
                tooth.Status = patch.Status;
                tooth.SurfacesJson = JsonSerializer.Serialize(surfaces);
                db.ToothChanges.Add(new ToothChange
                {
                    Id = Guid.NewGuid().ToString(), PatientId = id, Number = patch.Number,
                    Notation = (patch.Number / 10) switch { 1 => $"{patch.Number % 10}+", 2 => $"+{patch.Number % 10}", 3 => $"-{patch.Number % 10}", _ => $"{patch.Number % 10}-" },
                    PreviousStatus = previous, NewStatus = patch.Status, SurfacesJson = tooth.SurfacesJson,
                    ChangedAt = now, ChangedBy = request.Headers["X-Clinic-User"].FirstOrDefault() ?? input.Note.ProviderInitials
                });
            }
            db.AccessEvents.Add(new AccessEvent
            {
                Id = Guid.NewGuid().ToString(), PatientId = id, OccurredAt = now,
                UserName = request.Headers["X-Clinic-User"].FirstOrDefault() ?? input.Note.ProviderInitials,
                Role = request.Headers["X-Clinic-Role"].FirstOrDefault() ?? "dentist",
                Action = "approved status examination and tooth findings"
            });
            // EF saves the note, all tooth changes and audit entry in one database transaction.
            // No audio or raw transcript is persisted here, and no billing line is generated.
            await db.SaveChangesAsync(ct);
            return Results.Ok(note);
        });
    }

    internal static bool Valid(ApprovedExamination? input)
    {
        string[] statuses = ["healthy", "caries", "filling", "crown", "root", "missing", "implant"];
        string[] surfaces = ["mesial", "distal", "occlusal", "buccal", "lingual"];
        if (input?.Note is null || !Guid.TryParseExact(input.DraftId, "D", out _)
            || input.Teeth is null || input.Teeth.Length > 32
            || input.Teeth.Any(t => t is null) || input.Teeth.Select(t => t.Number).Distinct().Count() != input.Teeth.Length)
            return false;
        string[] fields = [input.Note.Subjective, input.Note.Objective, input.Note.Assessment, input.Note.Plan];
        return fields.All(f => f is not null && f.Length <= 20000)
            && fields.Any(f => !string.IsNullOrWhiteSpace(f))
            && !string.IsNullOrWhiteSpace(input.Note.ProviderInitials) && input.Note.ProviderInitials.Length <= 10
            && string.IsNullOrEmpty(input.Note.ServiceCode)
            && input.Teeth.All(t => t.Number / 10 is >= 1 and <= 4 && t.Number % 10 is >= 1 and <= 8
                && statuses.Contains(t.Status) && t.Surfaces is not null
                && t.Surfaces.All(s => surfaces.Contains(s.Key) && statuses.Contains(s.Value)));
    }
}

record ApprovedExamination(string DraftId, JournalNoteInput Note, ApprovedTooth[] Teeth);
record ApprovedTooth(int Number, string Status, Dictionary<string, string> Surfaces);
