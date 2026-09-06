# Local AI flow (iteration 2)

The UI reuses `src/frontend/src/features/ai/MemoCapture.tsx` in both `AIView.tsx` and `ai-demo.html`. The component handles recording, preview, upload, request cancellation, raw transcription and four editable journal fields. Its styles are scoped so they do not change other clinic views. Switching patients remounts it and clears pending work and results.

`transcriptionApi.ts` calls `POST /api/transcriptions` in the existing transcription service, using multipart field `file`. It does not call `/api/memos`, save audio, or poll the database. The other clinic APIs and their storage behavior are unchanged.

## Backend

Under `src/services/transcription-service`:

- `Controllers/TranscriptionsController.cs`: validate audio, call Whisper, then Ollama; preserve the raw transcript on journal failure.
- `Services/WhisperTranscriptionProvider.cs`: the working Whisper/FFmpeg implementation copied from the iteration 2 prototype; only its namespace was adapted.
- `Services/ITranscriptionProvider.cs`: stream → text interface for this flow.
- `Services/OllamaJournalStructuringProvider.cs`: local Qwen3 with strict JSON schema (`stream: false`, `think: false`, temperature 0). All four nullable fields are required; extra, duplicate, missing, or incorrectly typed fields are rejected. Invalid FDI tooth numbers are rejected.
- `Services/IJournalStructuringProvider.cs`: text → `DentalJournalEntry` interface.
- `Contracts/DentalJournalEntry.cs`: nullable tooth number, diagnosis, surface and treatment.
- `appsettings.json`: model path, FFmpeg path, Ollama address/model/timeout.
- `Program.cs`: controllers, DI, error handling, CORS for localhost ports 3000 and 5173, and legacy health/Swagger/internal endpoints.

The existing `Domain.ITranscriptionProvider` and `/internal/transcriptions` remain a legacy mock contract for the previous Memo Service pipeline. They are not used by the new UI. The new real endpoint is **POST http://localhost:8091/api/transcriptions**. No new database or cloud integration was added. This iteration's editable proposal is not connected to the old approve-and-save operation.

## Configuration

`appsettings.json` contains:

```json
{
  "Whisper": {
    "ModelPath": "models/ggml-small.bin",
    "FfmpegPath": "ffmpeg",
    "Language": "da"
  },
  "Ollama": {
    "BaseUrl": "http://localhost:11434",
    "Model": "qwen3:8b",
    "TimeoutSeconds": 90
  }
}
```

Paths are relative to the transcription service folder. Set an absolute FFmpeg path if it is not in PATH. Ollama must run on a local HTTP loopback address. No API key is used. A model change requires downloading that model and updating configuration. Restart the API after changing settings. Frontend overrides belong in `src/frontend/.env.local` (see `.env.example` there).

Whisper audio conversion uses a unique temporary file, deleted after decoding even on errors/cancellation. The model stays on disk, decoded audio stays in memory, and nothing is written to a database by this flow. Only text goes to Ollama. Forced process termination can interrupt temp cleanup. Review model output; schema validation does not guarantee factual accuracy.

## Response and failure behavior

```json
{
  "transcription": "Tand 26 har caries distalt. Der anlægges en kompositfyldning.",
  "journal": { "toothNumber": 26, "diagnosis": "caries", "surface": "distal", "treatment": "kompositfyldning" },
  "journalError": null,
  "text": "Tand 26 har caries distalt. Der anlægges en kompositfyldning."
}
```

`text` is a compatibility alias. Audio errors return Problem Details (400/413/415/422/503 as appropriate). If only structuring fails, HTTP 200 still includes the successful raw transcript, `journal: null`, and a readable `journalError`. The user can then fill in the four fields manually. Errors distinguish unreachable Ollama, missing model, timeout, and invalid output. Empty fields represent null, and all edits remain only on the page.

## Checks

From the repository root:

```sh
dotnet build BachelorKodeMock.sln
npm --prefix src/frontend run build
npm --prefix src/frontend test
dotnet run --project tests/LocalMemo.Tests
```

With Ollama running, test the real Qwen3 extraction as well:

```sh
dotnet run --project tests/LocalMemo.Tests -- --live
```

With the transcription API running on 8091:

```sh
python3 tests/api_smoke.py
python3 tests/iteration2_smoke.py
```

The full audio test requires macOS `say` with the Sara voice plus FFmpeg. It generates synthetic audio and deletes it afterwards. The original `tests/real_transcription.py` also checks recognition across WAV, WebM, M4A, and MP3.

The UI tests use simulated browser APIs and cover file upload, editable fields, null values, errors, reset and cancellation. Test real microphone permission, recording and playback in your own browser as well.
