using Microsoft.EntityFrameworkCore;
var builder = WebApplication.CreateBuilder(args);
builder.Services.AddEndpointsApiExplorer(); builder.Services.AddSwaggerGen();
builder.Services.AddDbContext<JournalDb>(o => o.UseNpgsql(builder.Configuration.GetConnectionString("Journal") ?? "Host=postgres;Database=dental;Username=prototype;Password=prototype"));
builder.Services.AddCors(o => o.AddDefaultPolicy(p => p.AllowAnyOrigin().AllowAnyHeader().AllowAnyMethod()));
var app = builder.Build(); app.UseCors(); app.UseSwagger(); app.UseSwaggerUI();
using (var scope = app.Services.CreateScope()) { var db = scope.ServiceProvider.GetRequiredService<JournalDb>(); await db.Database.EnsureCreatedAsync(); if (!await db.Patients.AnyAsync()) { db.Patients.AddRange(new Patient { Id="p-001", FakeIdentifier="DEMO-001", DisplayName="Anna Jensen" }, new Patient { Id="p-002", FakeIdentifier="DEMO-002", DisplayName="Mikkel Nielsen" }, new Patient { Id="p-003", FakeIdentifier="DEMO-003", DisplayName="Sofie Larsen" }); await db.SaveChangesAsync(); } }
app.MapGet("/health", () => Results.Ok(new { status = "healthy" }));
app.MapGet("/api/patients", async (JournalDb db) => await db.Patients.AsNoTracking().ToListAsync());
app.MapGet("/api/patients/{id}/entries", async (string id, JournalDb db) => await db.Entries.AsNoTracking().Where(x => x.PatientId == id).OrderByDescending(x => x.ApprovedAt).ToListAsync());
app.MapPost("/internal/journal-drafts", async (DraftRequest input, JournalDb db) => {
    var fields = input.TreatmentType switch { "Examination" => new Dictionary<string,string> { ["Findings"] = "Ingen akutte fund", ["Diagnosis"] = "Rutineundersøgelse", ["TreatmentPlan"] = "Kontrol om 12 måneder", ["Notes"] = "" }, "RootCanal" => new Dictionary<string,string> { ["ToothNumber"] = "26", ["Canals"] = "3", ["WorkingLength"] = "20 mm", ["Medication"] = "Calciumhydroxid", ["Obturation"] = "Planlagt", ["Notes"] = "" }, _ => new Dictionary<string,string> { ["ToothNumber"] = "26", ["Surface"] = "distal", ["Diagnosis"] = "caries", ["Material"] = "komposit", ["Treatment"] = "fyldning", ["Anaesthesia"] = "Ja", ["Notes"] = "" } };
    var draft = new Draft { Id = Guid.NewGuid().ToString(), PatientId = input.PatientId, MemoId = input.MemoId, TreatmentType = input.TreatmentType, OriginalTranscript = input.Transcript, FieldsJson = System.Text.Json.JsonSerializer.Serialize(fields), CreatedAt = DateTimeOffset.UtcNow };
    db.Drafts.Add(draft); await db.SaveChangesAsync(); return Results.Ok(new { draftId = draft.Id, patientId = draft.PatientId, draft.TreatmentType, draft.OriginalTranscript, fields });
});
app.MapGet("/api/journal-drafts/{id}", async (string id, JournalDb db) => { var d = await db.Drafts.FindAsync(id); return d is null ? Results.NotFound() : Results.Ok(new { draftId=d.Id, memoId=d.MemoId, d.PatientId, d.TreatmentType, d.OriginalTranscript, fields=System.Text.Json.JsonSerializer.Deserialize<Dictionary<string,string>>(d.FieldsJson) }); });
app.MapPost("/api/journal-drafts/{id}/approve", async (string id, ApprovalRequest input, JournalDb db) => { var d = await db.Drafts.FindAsync(id); if (d is null) return Results.NotFound(); var entry = new Entry { Id=Guid.NewGuid().ToString(), PatientId=d.PatientId, SourceDraftId=d.Id, TreatmentType=d.TreatmentType, ValuesJson=System.Text.Json.JsonSerializer.Serialize(input.Fields), ApprovedAt=DateTimeOffset.UtcNow }; db.Entries.Add(entry); await db.SaveChangesAsync(); return Results.Ok(new { entryId=entry.Id }); });
app.Run();
record DraftRequest(string PatientId, string MemoId, string TreatmentType, string Transcript);
record ApprovalRequest(Dictionary<string,string> Fields);
class Patient { public string Id {get;set;} = ""; public string FakeIdentifier {get;set;} = ""; public string DisplayName {get;set;} = ""; }
class Draft { public string Id {get;set;}=""; public string PatientId {get;set;}=""; public string MemoId {get;set;}=""; public string TreatmentType {get;set;}=""; public string OriginalTranscript {get;set;}=""; public DateTimeOffset CreatedAt {get;set;} public string FieldsJson {get;set;}=""; }
class Entry { public string Id {get;set;}=""; public string PatientId {get;set;}=""; public string SourceDraftId {get;set;}=""; public string TreatmentType {get;set;}=""; public string ValuesJson {get;set;}=""; public DateTimeOffset ApprovedAt {get;set;} }
class JournalDb(DbContextOptions<JournalDb> options) : DbContext(options) { public DbSet<Patient> Patients => Set<Patient>(); public DbSet<Draft> Drafts => Set<Draft>(); public DbSet<Entry> Entries => Set<Entry>(); protected override void OnModelCreating(ModelBuilder model) { model.HasDefaultSchema("clinical"); model.Entity<Patient>().HasKey(x=>x.Id); model.Entity<Draft>().HasKey(x=>x.Id); model.Entity<Entry>().HasKey(x=>x.Id); } }
