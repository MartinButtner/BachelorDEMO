# CliniNote

CliniNote is a Bachelor of Engineering prototype for speech-based dental clinical documentation. It uses fake patients and fake clinical content only. It is not a medical device and must not be connected to real patient records.

## Run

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

The Python unit fixture can be run with `pytest tests/test_audio_processing.py` in Python 3.12+. C# xUnit projects are intentionally kept as the next small test increment; the HTTP contracts and strategy mapping are isolated so they can be tested without external services. Browser recording and richer audio codecs are future work; the initial processor accepts mono 16-bit WAV. The current async orchestration is prototype-level and should gain durable background jobs, retries, authentication, authorization, GDPR controls, consent, audit logging, encryption, retention, clinical validation, and medical-device assessment before production.

See [docs/architecture.md](docs/architecture.md) for design rationale and [docs/diagrams.md](docs/diagrams.md) for the complete Mermaid diagram set. A real Omilon integration should implement `ITranscriptionProvider` behind the existing transcription API boundary, configure credentials through secrets, and leave Memo and Journal contracts unchanged.
