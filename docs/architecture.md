# Architecture

## Purpose
CliniNote demonstrates a review-first workflow for turning a spoken, fake dental memo into structured clinical documentation. The system deliberately uses fake patients and a mock speech provider.

## N-tier and boundaries
The React presentation tier calls the Memo Service. Memo owns intake, local audio storage abstraction, correlation, and lifecycle orchestration. Audio Processing owns DSP and is stateless. Transcription owns the canonical speech boundary and hides the provider adapter. Journal owns patients, treatment strategies, drafts, templates, approval, and history. PostgreSQL is one physical database with logical `memo` and `clinical` schemas; APIs, not shared tables, cross service boundaries.

C# is used for HTTP/domain services and EF Core/PostgreSQL integration. Python is used for NumPy-oriented DSP. REST keeps the prototype observable and easy to replace or deploy. Docker Compose is enough for a small local system; Kubernetes is intentionally not implemented until independent scaling, secrets, ingress, and operational requirements justify it. The small service count keeps boundaries meaningful without distributed infrastructure overhead.

```mermaid
flowchart LR
  UI[React frontend] --> M[Memo Service]
  M --> A[Audio Processing / FastAPI]
  M --> T[Transcription / canonical provider API]
  M --> J[Journal Service]
  J --> P[(PostgreSQL clinical schema)]
  M --> V[(Audio volume)]
```

## Memo sequence

```mermaid
sequenceDiagram
  participant D as Dentist
  participant F as Frontend
  participant M as Memo Service
  participant A as Audio Processing
  participant T as Mock Omilon adapter
  participant J as Journal Service
  D->>F: Record or upload fake memo
  F->>M: POST multipart /api/memos
  M->>M: Store audio and Received state
  M->>A: POST /internal/audio/process (MemoId)
  A-->>M: processed WAV + metadata
  M->>T: POST /internal/transcriptions (MemoId)
  T-->>M: canonical TranscriptionResult
  M->>J: create JournalDraft from transcript
  J-->>M: draft id and suggested fields
  M-->>F: ReadyForReview on polling
  F->>J: edit fields and approve draft
  J-->>F: approved JournalEntry
```

## Replaceable provider
The Transcription Service should expose an `ITranscriptionProvider` in its application layer. The current `MockOmilonTranscriptionProvider` is an adapter-shaped demo implementation. A real `OmilonTranscriptionProvider` can translate Omilon's SDK/API response into `TranscriptionResult`, keeping Memo and Journal unaware of vendor contracts. Credentials belong in deployment secrets, never source control.

Mobile, browser, upload, and external recording devices all use the same multipart endpoint; only `sourceType` changes. Production would add authentication, authorization, GDPR/consent, audit logging, encryption, retention, clinical validation, medical-device assessment, and integration with the actual dental journal.
