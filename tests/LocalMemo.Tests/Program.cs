using System.Net;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using TranscriptionService.Controllers;
using TranscriptionService.Contracts;
using TranscriptionService.Services;

const string input = "Tand 26 har caries distalt. Der anlægges en kompositfyldning.";
const string valid = """{"toothNumber":26,"diagnosis":"caries","surface":"distal","treatment":"kompositfyldning"}""";
var passed = 0;

void Check(bool condition, string message)
{
    if (!condition) throw new Exception(message);
}

async Task Test(string name, Func<Task> body)
{
    await body();
    passed++;
    Console.WriteLine($"PASS {name}");
}

OllamaJournalStructuringProvider Provider(HttpClient client, int timeout = 5) => new(client,
    Options.Create(new OllamaOptions { BaseUrl = "http://localhost:11434", Model = "qwen3:8b", TimeoutSeconds = timeout }));

HttpResponseMessage Reply(string content, bool done = true) => new(HttpStatusCode.OK)
{
    Content = new StringContent(JsonSerializer.Serialize(new { done, message = new { content } }), Encoding.UTF8, "application/json")
};

async Task ExpectFailure(IJournalStructuringProvider provider, string expected)
{
    try { await provider.StructureAsync(input); }
    catch (JournalStructuringException error)
    {
        Check(error.Message.Contains(expected, StringComparison.OrdinalIgnoreCase), error.Message);
        return;
    }
    throw new Exception("Expected journal structuring to fail.");
}

await Test("request includes a strict nullable schema, configured model, and generation settings", async () =>
{
    using var client = new HttpClient(new FakeHandler(async (request, token) =>
    {
        Check(request.Method == HttpMethod.Post && request.RequestUri?.AbsolutePath == "/api/chat", "Wrong endpoint.");
        using var body = JsonDocument.Parse(await request.Content!.ReadAsStringAsync(token));
        var root = body.RootElement;
        Check(root.GetProperty("model").GetString() == "qwen3:8b", "Wrong model.");
        Check(!root.GetProperty("stream").GetBoolean() && !root.GetProperty("think").GetBoolean(), "Streaming/thinking enabled.");
        Check(root.GetProperty("options").GetProperty("temperature").GetInt32() == 0, "Temperature is not zero.");
        var schema = root.GetProperty("format");
        Check(schema.GetProperty("type").GetString() == "object", "Missing schema object.");
        Check(!schema.GetProperty("additionalProperties").GetBoolean(), "Extra properties allowed.");
        var required = schema.GetProperty("required").EnumerateArray().Select(value => value.GetString()).ToArray();
        Check(required.SequenceEqual(new[] { "toothNumber", "diagnosis", "surface", "treatment" }), "Missing required fields.");
        foreach (var name in required)
        {
            var types = schema.GetProperty("properties").GetProperty(name!).GetProperty("type")
                .EnumerateArray().Select(value => value.GetString()).ToArray();
            Check(types.SequenceEqual(new[] { name == "toothNumber" ? "integer" : "string", "null" }), "Wrong nullable types.");
        }
        Check(root.GetProperty("messages")[1].GetProperty("content").GetString() == input, "Transcript was changed.");
        return Reply(valid);
    }));
    var result = await Provider(client).StructureAsync(input);
    Check(result.ToothNumber == 26 && result.Surface == "distal" && result.Diagnosis == "caries"
        && result.Treatment == "kompositfyldning", "Wrong result.");
});

await Test("all four explicit null values are accepted", async () =>
{
    using var client = new HttpClient(new FakeHandler((_, _) => Task.FromResult(
        Reply("""{"toothNumber":null,"diagnosis":null,"surface":null,"treatment":null}"""))));
    var result = await Provider(client).StructureAsync("Dette er et lydmemo.");
    Check(result.ToothNumber is null && result.Diagnosis is null && result.Surface is null && result.Treatment is null, "Nulls changed.");
});

foreach (var (name, output) in new[] {
    ("missing field", """{"toothNumber":26,"diagnosis":"caries","surface":"distal"}"""),
    ("extra field", valid.Replace("}", ",\"extra\":true}")),
    ("wrong tooth type", valid.Replace("26", "\"26\"")),
    ("wrong diagnosis type", valid.Replace("\"caries\"", "42")),
    ("duplicate field", valid.Replace("\"surface\"", "\"diagnosis\"")),
    ("free text", "Her er dit journalforslag: " + valid),
    ("code fences", "```json\n" + valid + "\n```"),
    ("null journal", "null")
})
{
    await Test($"rejects {name}", async () =>
    {
        using var client = new HttpClient(new FakeHandler((_, _) => Task.FromResult(Reply(output))));
        await ExpectFailure(Provider(client), "ugyldigt journalforslag");
    });
}

foreach (var tooth in new[] { 0, 19, 20, 49, 56, 86, 99, -1 })
    await Test($"rejects invalid FDI number {tooth}", async () =>
    {
        using var client = new HttpClient(new FakeHandler((_, _) => Task.FromResult(Reply(valid.Replace("26", tooth.ToString())))));
        await ExpectFailure(Provider(client), "ugyldigt FDI-tandnummer");
    });

await Test("accepts a primary tooth number", async () =>
{
    using var client = new HttpClient(new FakeHandler((_, _) => Task.FromResult(Reply(valid.Replace("26", "55")))));
    Check((await Provider(client).StructureAsync(input)).ToothNumber == 55, "Primary tooth rejected.");
});

await Test("missing model has a readable error", async () =>
{
    using var client = new HttpClient(new FakeHandler((_, _) => Task.FromResult(new HttpResponseMessage(HttpStatusCode.NotFound))));
    await ExpectFailure(Provider(client), "qwen3:8b");
});

await Test("connection failure has a readable error", async () =>
{
    using var client = new HttpClient(new FakeHandler((_, _) => throw new HttpRequestException("Connection refused")));
    await ExpectFailure(Provider(client), "forbinde til Ollama");
});

await Test("incomplete response is rejected", async () =>
{
    using var client = new HttpClient(new FakeHandler((_, _) => Task.FromResult(Reply(valid, done: false))));
    await ExpectFailure(Provider(client), "ugyldigt journalforslag");
});

await Test("timeout produces a journal error", async () =>
{
    using var client = new HttpClient(new FakeHandler(async (_, token) =>
    {
        await Task.Delay(Timeout.Infinite, token);
        return Reply(valid);
    }));
    await ExpectFailure(Provider(client, timeout: 1), "sekunder");
});

await Test("caller cancellation propagates", async () =>
{
    using var client = new HttpClient(new FakeHandler(async (_, token) =>
    {
        await Task.Delay(Timeout.Infinite, token);
        return Reply(valid);
    }));
    using var cancellation = new CancellationTokenSource(50);
    try { await Provider(client).StructureAsync(input, cancellation.Token); }
    catch (OperationCanceledException) when (cancellation.IsCancellationRequested) { return; }
    throw new Exception("Caller cancellation did not propagate.");
});

foreach (var unexpected in new[] { false, true })
    await Test($"controller preserves transcript after {(unexpected ? "unexpected" : "Ollama")} failure", async () =>
    {
        using var stream = new MemoryStream([1, 2, 3]);
        var file = new FormFile(stream, 0, stream.Length, "file", "synthetic.wav");
        var controller = new TranscriptionsController(new StubTranscription(input),
            new FailedJournal(unexpected), NullLogger<TranscriptionsController>.Instance);
        var result = await controller.Create(file, CancellationToken.None);
        var body = ((OkObjectResult)result.Result!).Value as TranscriptionResponse;
        Check(body?.Transcription == input && body.Text == input, "Lost original transcript.");
        Check(body!.Journal is null && !string.IsNullOrWhiteSpace(body.JournalError), "Failure was not returned.");
    });

await StatusExaminationChecks.Run(args.Contains("--live-status"));

if (args.Contains("--live"))
{
    var config = new ConfigurationBuilder().AddJsonFile(
        Path.GetFullPath("src/services/transcription-service/appsettings.json")).Build();
    using var client = new HttpClient { Timeout = Timeout.InfiniteTimeSpan };
    var provider = new OllamaJournalStructuringProvider(client,
        Options.Create(config.GetSection("Ollama").Get<OllamaOptions>()!));
    await Test("LIVE Qwen3 extracts the requested dental example", async () =>
    {
        var journal = await provider.StructureAsync(input);
        Console.WriteLine(JsonSerializer.Serialize(journal));
        Check(journal.ToothNumber == 26 && journal.Diagnosis == "caries" && journal.Surface == "distal"
            && journal.Treatment == "kompositfyldning", "Live extraction did not match the expected fields.");
    });
    await Test("LIVE Qwen3 does not invent omitted details", async () =>
    {
        var journal = await provider.StructureAsync("Der anlægges en kompositfyldning.");
        Console.WriteLine(JsonSerializer.Serialize(journal));
        Check(journal.ToothNumber is null && journal.Diagnosis is null && journal.Surface is null
            && journal.Treatment == "kompositfyldning", "Live extraction invented omitted details.");
    });
}

Console.WriteLine($"{passed} checks passed.");

sealed class FakeHandler(Func<HttpRequestMessage, CancellationToken, Task<HttpResponseMessage>> send) : HttpMessageHandler
{
    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        => send(request, cancellationToken);
}

sealed class StubTranscription(string text) : ITranscriptionProvider
{
    public Task<string> TranscribeAsync(Stream audioStream, string fileName, CancellationToken cancellationToken = default)
        => Task.FromResult(text);
}

sealed class FailedJournal(bool unexpected) : IJournalStructuringProvider
{
    public Task<DentalJournalEntry> StructureAsync(string transcription, CancellationToken cancellationToken = default)
        => throw (unexpected ? new InvalidOperationException("Unexpected error") : new JournalStructuringException("Ollama er stoppet."));
}
