using System.Net;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Options;
using TranscriptionService.Contracts;
using TranscriptionService.Services;

static class StatusExaminationChecks
{
    public static async Task Run(bool live)
    {
        static void Check(bool ok, string message) { if (!ok) throw new Exception(message); }
        foreach (var (reference, number) in new[] { ("plus seks",26), ("seks plus",16), ("minus seks",36), ("seks minus",46), ("+6",26), ("6+",16), ("−6",36), ("6−",46), ("26",26) })
        {
            Check(Haderup.ToFdi(reference) == number, $"Wrong quadrant: {reference}");
            Check(Haderup.FindTeeth($"Tand {reference} har caries.").SequenceEqual(new[]{number}), $"Reference not detected: {reference}");
        }
        foreach (var invalid in new[] { "seks", "6", "0+", "9+", "06+", "56", "19", "+-6", "6+-" })
            Check(Haderup.ToFdi(invalid) is null, $"Ambiguous/unsupported tooth accepted: {invalid}");
        foreach (var q in Enumerable.Range(1,4)) foreach (var n in Enumerable.Range(1,8))
            Check(Haderup.ToFdi(Haderup.FromFdi(q*10+n)) == q*10+n, "Haderup round trip failed");
        Console.WriteLine("PASS Haderup: all quadrants, spoken references, 32-tooth round trip and invalid references");

        var jsonOptions = new JsonSerializerOptions(JsonSerializerDefaults.Web);
        string Json(string? tooth, string source, string? status = "caries") => JsonSerializer.Serialize(new {
            medicalHistory = (string?)null, symptoms = (string?)null, mucosa = (string?)null,
            periodontal = (string?)null, oralHygiene = (string?)null, occlusion = (string?)null,
            assessment = (string?)null, plan = (string?)null,
            findings = new[] { new { tooth, surfaces = new[]{"distal"}, status, description = "Caries distalt", source } }
        }, jsonOptions);
        OllamaJournalStructuringProvider Provider(string json) => new(new HttpClient(new Handler(json)),
            Options.Create(new OllamaOptions { BaseUrl="http://localhost:11434", Model="qwen3:8b", TimeoutSeconds=120 }));
        foreach (var (tooth, source, input, expected) in new (string?,string,string,string?)[] {
            ("plus seks", "Tand plus seks har caries.", "Tand plus seks har caries.", "+6"),
            ("seks plus", "Tand seks plus har caries.", "Tand seks plus har caries.", "6+"),
            ("+6", "Tand 26 har caries.", "Tand 26 har caries.", "+6"),
            ("+6", "Tand 6 har caries.", "Tand 6 har caries.", null),
            ("+6", "Tand 6+ har caries.", "Tand 6+ har caries.", null),
            ("+6", "Tand +6 har caries.", "Der er ingen tandreferencer.", null),
            ("+6", "Tand +6 og 6+ har caries.", "Tand +6 og 6+ har caries.", null)
        })
        {
            var result = await Provider(Json(tooth,source)).StructureExaminationAsync(input);
            Check(result.Findings.Single().Tooth == expected, $"Incorrect verification: {input}");
        }
        Console.WriteLine("PASS tooth evidence: exact reference, FDI compatibility, ambiguity and fabricated evidence");
        var valid = Json("+6", "Tand +6 har caries.");
        foreach (var invalid in new[] { valid.Replace("\"distal\"", "\"wrong\""), valid.Replace("\"caries\"", "\"wrong\""),
            valid.Replace("\"findings\":", "\"other\":"), valid.Replace("\"source\":", "\"description\":"), "```json"+valid+"```", "null" })
        {
            try { await Provider(invalid).StructureExaminationAsync("Tand +6 har caries."); }
            catch (JournalStructuringException) { continue; }
            throw new Exception("Invalid status response was accepted");
        }
        Console.WriteLine("PASS rejects malformed status responses, invalid surfaces/status and duplicate fields");
        var punctuated = valid.Replace("\"mucosa\":null", "\"mucosa\":\"Slimhinder uden anmærkninger.\"");
        var punctuationResult = await Provider(punctuated).StructureExaminationAsync("Slimhinder uden anmærkninger, tand +6 har caries.");
        Check(punctuationResult.Mucosa is not null, "Punctuation difference discarded a real excerpt");
        var fabricatedNormal = valid.Replace("\"periodontal\":null", "\"periodontal\":\"Gingiva uden anmærkninger\"");
        var guarded = await Provider(fabricatedNormal).StructureExaminationAsync("Tand +6 har caries.");
        Check(guarded.Periodontal is null && guarded.Warnings.Count == 1, "Unmentioned normal finding was not cleared");
        foreach (var (source, status) in new[] {
            ("Tand +6 har ingen caries.", "caries"),
            ("Der er mistanke om caries på tand +6.", "caries"),
            ("Der planlægges krone på tand +6.", "crown")
        })
        {
            var result = await Provider(Json("+6", source, status)).StructureExaminationAsync(source);
            Check(result.Findings[0].Status is null && result.Findings[0].Description == source,
                "Negation/uncertainty/plan was lost in status or text");
        }
        Console.WriteLine("PASS rejects unmentioned normal findings and preserves negations/uncertainty/plans even if the model suggests an affirmative status");
        if (!live) return;
        using var client = new HttpClient { Timeout = Timeout.InfiniteTimeSpan };
        var provider = new OllamaJournalStructuringProvider(client, Options.Create(new OllamaOptions {
            BaseUrl="http://localhost:11434", Model="qwen3:8b", TimeoutSeconds=120 }));
        foreach (var input in new[] {
            "Statusundersøgelse. Patienten har ingen smerter. Slimhinder uden anmærkninger. Mundhygiejnen er god. Tand plus seks har caries distalt. Tand seks minus mangler. Plan: kompositfyldning på plus seks.",
            "Tand seks plus har en eksisterende krone. Tand minus seks har en okklusal fyldning. Tand plus seks har ingen caries. Der planlægges krone på tand fem plus.",
            "Tand seks har caries. Der er mistanke om caries på tand plus fem."
        })
        {
            var exam = await provider.StructureExaminationAsync(input);
            Console.WriteLine("LIVE INPUT: " + input);
            Console.WriteLine(JsonSerializer.Serialize(exam, jsonOptions));
            if (input.StartsWith("Status"))
            {
                Check(exam.Findings.Any(f => f.Tooth == "+6" && f.Status == "caries" && f.Surfaces.Contains("distal")), "Missing +6 distal caries");
                Check(exam.Findings.Any(f => f.Tooth == "6-" && f.Status == "missing"), "Missing 6- extraction status");
                Check(exam.Mucosa is not null && exam.OralHygiene is not null && exam.Symptoms is not null, "Missing dictated examination fields");
                Check(exam.MedicalHistory is null && exam.Periodontal is null && exam.Occlusion is null, "Invented unmentioned fields");
            }
            else if (input.StartsWith("Tand seks plus"))
            {
                Check(exam.Findings.Any(f => f.Tooth == "6+" && f.Status == "crown"), "Wrong quadrant for crown");
                Check(exam.Findings.Any(f => f.Tooth == "-6" && f.Status == "filling" && f.Surfaces.Contains("occlusal")), "Wrong quadrant/flade for filling");
                Check(exam.Findings.All(f => f.Tooth != "+6" || f.Status is null), "Negated caries became a status");
                Check(exam.Findings.All(f => f.Tooth != "5+" || f.Status is null), "Planned crown became an existing crown");
            }
            else
            {
                Check(exam.Findings.Any(f => f.Tooth is null), "Ambiguous tooth was guessed");
                Check(exam.Findings.All(f => f.Tooth != "+5" || f.Status is null), "Suspected caries became confirmed");
            }
            Console.WriteLine("PASS live status extraction");
        }
    }
    sealed class Handler(string json) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
            => Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(
                JsonSerializer.Serialize(new { done=true, message=new { content=json } }), Encoding.UTF8, "application/json") });
    }
}
