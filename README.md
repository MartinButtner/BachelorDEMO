# Tandlægejournal

Tandlægejournal is a Bachelor of Engineering prototype for speech-based dental clinical documentation. It uses fake patients and fake clinical content only. It is not a medical device and must not be connected to real patient records.

## Iteration 2: local Whisper + Ollama

The **Journalføring AI** tab now uses the tested local audio → Whisper → Qwen3 flow. It displays the raw transcript and four editable fields (tooth number, diagnosis, surface, treatment). It does not save the proposal or audio. An Ollama failure preserves the transcript and allows manual entry. The rest of the existing clinic UI and services are retained.

A standalone page uses the same component and works without the clinic database:

**http://localhost:3000/ai-demo.html**

Prerequisites: .NET 10 SDK, Node 22.12+ / npm, FFmpeg (`brew install ffmpeg` on macOS), and Ollama running with `qwen3:8b` (`ollama list`). The Whisper multilingual small model must be at `src/services/transcription-service/models/ggml-small.bin`; it has been copied into this working folder and is excluded from Git. On another machine, download [ggml-small.bin](https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin) to that path.

From this repository root, open two terminals:

```sh
dotnet run --project src/services/transcription-service --launch-profile http
```

```sh
cd src/frontend
npm ci
npm run dev
```

The new API uses **localhost:8091** so it can coexist with the earlier Compose transcription port 8081. Open the standalone page above, or use the clinic's **Journalføring AI** tab when its existing Journal service/database are running. If Docker already occupies port 3000, stop only its frontend (`docker compose stop frontend`) before starting Vite; this retains database volumes.

Record: “Tand 26 har caries distalt. Der anlægges en kompositfyldning.” Stop and transcribe. Expected proposal: `26`, `caries`, `distal`, `kompositfyldning`. The displayed raw text remains exactly what Whisper recognized and may contain recognition errors. Fields can be edited; reset clears everything. Only synthetic audio, maximum 10 MiB / 2 minutes, is supported in this iteration.

If the clinic already runs in Docker, leave its services running, start the local API on 8091, and rebuild only the frontend:

```sh
docker compose up -d --build --no-deps frontend
```

Then both the existing clinic and `/ai-demo.html` are served on port 3000; no Vite process is needed in this mode. Docker serves the frontend only for the new AI flow; Whisper and Ollama run on the Mac.

Read [docs/local-ai.md](docs/local-ai.md) for configuration, errors, and test commands.

## Existing clinic / Compose demo

Install Docker Desktop with Compose, then run:

```bash
docker compose up --build
```

Open http://localhost:3000. The demo uses seeded patients, a mock Danish transcription provider, PostgreSQL persistence for clinical drafts/entries, and a Docker volume for uploaded audio.

## Services

- Frontend: React, TypeScript, Vite, port 3000
- Memo Service: ASP.NET Core workflow orchestrator, port 8080
- Audio Processing: FastAPI/NumPy WAV validation and normalization, port 8000
- Transcription: ASP.NET Core canonical provider boundary, port 8081
- Journal: ASP.NET Core/EF Core clinical domain, port 8082
- PostgreSQL: logical `clinical` schema owned by Journal Service

Important endpoints are `POST /api/memos`, `GET /api/memos/{memoId}`, `POST /internal/audio/process`, `POST /internal/transcriptions`, `POST /internal/journal-drafts`, `GET /api/journal-drafts/{id}`, and `POST /api/journal-drafts/{id}/approve`.

## Tests and limitations

The Python unit fixture can be run with `pytest tests/test_audio_processing.py` in Python 3.12+. C# xUnit projects are intentionally kept as the next small test increment; the HTTP contracts and strategy mapping are isolated so they can be tested without external services. The legacy Audio Processing service accepts mono 16-bit WAV. The new local AI flow supports browser recording, WAV, MP3, M4A, WebM, OGG and MP4 through FFmpeg and bypasses that legacy processor. The current async orchestration is prototype-level and should gain durable background jobs, retries, authentication, authorization, GDPR controls, consent, audit logging, encryption, retention, clinical validation, and medical-device assessment before production.

See [docs/architecture.md](docs/architecture.md) for design rationale and [docs/diagrams.md](docs/diagrams.md) for the complete Mermaid diagram set. The legacy internal transcription endpoint is retained for compatibility with the original demo. A future Omilon integration could implement `ITranscriptionProvider` behind the existing transcription API boundary, configure credentials through secrets, and leave Memo and Journal contracts unchanged.

## Indtalt statusundersøgelse og Haderup

**Journalføring AI** udfylder nu en redigerbar statusundersøgelse med flere tandfund og viser dem på det eksisterende tandkort. Godkendelse gemmer notat og tandændringer samlet. Se [vejledning og syntetisk eksempel](docs/status-examination.md).
