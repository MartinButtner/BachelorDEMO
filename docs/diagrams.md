# CliniNote: Architecture Diagrams

Dette dokument samler de vigtigste Mermaid-diagrammer for CliniNote-prototypen. Diagrammerne beskriver den nuværende tekniske baseline: React-frontend, fire backend-services, PostgreSQL og lokal audio-storage.

> Systemet bruger udelukkende fake patienter, fake journaldata og en mock transcription-provider.

## 1. Systemets overordnede arkitektur

```mermaid
flowchart TB
    subgraph Presentation[Presentation tier]
        Browser[Browser]
        Frontend[React + TypeScript + Vite]
        Browser --> Frontend
    end

    subgraph Services[Application / service tier]
        Memo[Memo Service\nASP.NET Core]
        Audio[Audio Processing Service\nFastAPI + NumPy]
        Transcription[Transcription Service\nASP.NET Core]
        Journal[Journal Service\nASP.NET Core + EF Core]
    end

    subgraph Data[Data / storage tier]
        PostgreSQL[(PostgreSQL)]
        AudioVolume[(Docker audio volume)]
    end

    Frontend -->|REST / JSON / multipart| Memo
    Memo -->|HTTP multipart| Audio
    Memo -->|HTTP audio + MemoId| Transcription
    Memo -->|HTTP JSON| Journal
    Memo --> AudioVolume
    Journal --> PostgreSQL
    Memo --> PostgreSQL
```

## 2. N-tier model

```mermaid
flowchart LR
    P[Presentation tier\nReact frontend]
    S[Application / service tier\nMemo, Audio, Transcription, Journal]
    D[Data tier\nPostgreSQL + audio volume]

    P -->|REST| S
    S -->|EF Core / filesystem abstraction| D

    classDef tier fill:#e5efdf,stroke:#486149,color:#17211f,stroke-width:1px
    class P,S,D tier
```

### Ansvarsfordeling

| Tier | Ansvar |
| --- | --- |
| Presentation | Patientvalg, optagelse/upload, statusvisning, review og approval |
| Application/service | Workflow, DSP, transcription boundary og journalstrukturering |
| Data | Persistente memoer, journaludkast, approved entries og audiofiler |

## 3. Service boundaries

```mermaid
flowchart LR
    Frontend[Frontend]
    Memo[Memo Service\nWorkflow owner]
    Audio[Audio Processing\nDSP owner]
    Transcription[Transcription Service\nSpeech boundary]
    Journal[Journal Service\nClinical domain owner]
    Db[(PostgreSQL)]
    Files[(Audio volume)]

    Frontend --> Memo
    Memo --> Audio
    Memo --> Transcription
    Memo --> Journal
    Memo --> Files
    Journal --> Db

    Memo -. owns .-> MemoSchema[(memo schema)]
    Journal -. owns .-> ClinicalSchema[(clinical schema)]
    MemoSchema --> Db
    ClinicalSchema --> Db
```

Services må ikke læse hinandens tabeller direkte. Kommunikation på tværs af servicegrænser sker gennem HTTP-kontrakter.

## 4. Complete memo dataflow

```mermaid
flowchart TD
    Source{Memo source}
    Web[Web browser]
    Mobile[Mobile client]
    Upload[Uploaded audio]
    Recorder[External recorder]
    Intake[POST /api/memos]
    Stored[Memo persisted\nStatus: Received]
    Process[Audio processing\nStatus: AudioProcessing]
    Processed[Processed WAV\nStatus: AudioProcessed]
    Speech[Transcription\nStatus: Transcribing]
    Text[Canonical transcription\nStatus: Transcribed]
    Structure[Journal structuring\nStatus: Structuring]
    Draft[JournalDraft created\nStatus: ReadyForReview]
    Review[User reviews and edits]
    Approved[JournalEntry approved\nMemo: Approved]
    Failed[Failed\nErrorMessage persisted]

    Source --> Web --> Intake
    Source --> Mobile --> Intake
    Source --> Upload --> Intake
    Source --> Recorder --> Intake
    Intake --> Stored --> Process --> Processed --> Speech --> Text --> Structure --> Draft --> Review --> Approved
    Intake -. invalid input .-> Failed
    Process -. downstream error .-> Failed
    Speech -. provider error .-> Failed
    Structure -. journal error .-> Failed
```

## 5. Main sequence: upload to journal draft

```mermaid
sequenceDiagram
    autonumber
    actor Dentist
    participant UI as React frontend
    participant M as Memo Service
    participant DB as PostgreSQL memo schema
    participant FS as Audio volume
    participant A as Audio Processing Service
    participant T as Transcription Service
    participant P as MockOmilonTranscriptionProvider
    participant J as Journal Service
    participant CDB as PostgreSQL clinical schema

    Dentist->>UI: Choose patient, treatment and source
    Dentist->>UI: Record or select audio
    UI->>M: POST /api/memos multipart/form-data
    M->>FS: Save original audio
    M->>DB: Create Memo(Received)
    M-->>UI: 202 Accepted + MemoId

    M->>DB: Status = AudioProcessing
    M->>A: POST /internal/audio/process\nX-Memo-Id + audio
    A-->>M: Processed WAV + metadata
    M->>FS: Save processed audio
    M->>DB: Status = AudioProcessed

    M->>DB: Status = Transcribing
    M->>T: POST /internal/transcriptions\nX-Memo-Id + processed audio
    T->>P: TranscribeAsync(AudioInput)
    P-->>T: TranscriptionResult
    T-->>M: Canonical transcription response
    M->>DB: Store TranscriptionId\nStatus = Transcribed

    M->>DB: Status = Structuring
    M->>J: POST /internal/journal-drafts\nMemoId + transcript
    J->>CDB: Persist JournalDraft and suggested fields
    CDB-->>J: DraftId
    J-->>M: DraftId + structured fields
    M->>DB: Store JournalDraftId\nStatus = ReadyForReview
    UI->>M: Poll GET /api/memos/{memoId}
    M-->>UI: ReadyForReview + DraftId
    UI->>J: GET /api/journal-drafts/{draftId}
    J-->>UI: Transcript + editable fields
```

## 6. Review and approval sequence

```mermaid
sequenceDiagram
    actor Dentist
    participant UI as React frontend
    participant J as Journal Service
    participant CDB as PostgreSQL clinical schema
    participant M as Memo Service
    participant MDB as PostgreSQL memo schema

    UI->>J: GET /api/journal-drafts/{draftId}
    J-->>UI: Original transcript + suggested values
    Dentist->>UI: Edit structured fields
    UI->>J: POST /api/journal-drafts/{draftId}/approve
    J->>CDB: Create JournalEntry with approved values
    J-->>UI: entryId
    UI->>M: POST /api/memos/{memoId}/approved
    M->>MDB: Status = Approved
    M-->>UI: Approved status
    UI->>J: GET /api/patients/{patientId}/entries
    J-->>UI: Approved journal history
```

## 7. Memo state machine

```mermaid
stateDiagram-v2
    [*] --> Received
    Received --> AudioProcessing: workflow starts
    AudioProcessing --> AudioProcessed: DSP succeeds
    AudioProcessed --> Transcribing: transcription starts
    Transcribing --> Transcribed: provider returns result
    Transcribed --> Structuring: journal request starts
    Structuring --> ReadyForReview: draft persisted
    ReadyForReview --> Approved: user approves

    Received --> Failed: validation or storage error
    AudioProcessing --> Failed: DSP error
    Transcribing --> Failed: provider error
    Structuring --> Failed: journal error

    Failed --> [*]
    Approved --> [*]
```

## 8. Memo entity and persistence model

```mermaid
erDiagram
    MEMO {
        uuid Id PK
        string PatientId
        string TreatmentType
        string SourceType
        string Status
        string OriginalAudioPath
        string ProcessedAudioPath
        uuid TranscriptionId
        uuid JournalDraftId
        datetime CreatedAt
        datetime UpdatedAt
        string ErrorMessage
    }

    MEMO ||--o| AUDIO_FILE : references
    MEMO ||--o| PROCESSED_AUDIO_FILE : references

    AUDIO_FILE {
        string Path PK
        string StorageType
    }

    PROCESSED_AUDIO_FILE {
        string Path PK
        string StorageType
    }
```

Memo Service owns the `MEMO` record. Audio paths refer to the Docker volume through `IAudioStorage`; audio bytes are not stored in PostgreSQL.

## 9. Journal domain model

```mermaid
erDiagram
    PATIENT ||--o{ JOURNAL_DRAFT : has
    PATIENT ||--o{ JOURNAL_ENTRY : has
    JOURNAL_DRAFT ||--o{ JOURNAL_DRAFT_FIELD : contains
    JOURNAL_DRAFT ||--o| JOURNAL_ENTRY : produces

    PATIENT {
        string Id PK
        string FakeIdentifier
        string DisplayName
    }

    JOURNAL_DRAFT {
        string Id PK
        string PatientId FK
        string MemoId
        string TreatmentType
        string OriginalTranscript
        string FieldsJson
        datetime CreatedAt
    }

    JOURNAL_DRAFT_FIELD {
        string Id PK
        string JournalDraftId FK
        string FieldName
        string SuggestedValue
        string ApprovedValue
    }

    JOURNAL_ENTRY {
        string Id PK
        string PatientId FK
        string SourceDraftId FK
        string TreatmentType
        string ValuesJson
        datetime ApprovedAt
    }
```

`OriginalTranscript`, suggested values and approved values skal kunne evalueres separat. Et draft bliver ikke automatisk til en approved journal entry.

## 10. Transcription adapter boundary

```mermaid
classDiagram
    class TranscriptionEndpoint {
        +POST /internal/transcriptions()
    }
    class ITranscriptionProvider {
        <<interface>>
        +TranscribeAsync(AudioInput, CancellationToken) TranscriptionResult
    }
    class MockOmilonTranscriptionProvider {
        +TranscribeAsync(AudioInput, CancellationToken) TranscriptionResult
    }
    class OmilonTranscriptionProvider {
        +TranscribeAsync(AudioInput, CancellationToken) TranscriptionResult
    }
    class AudioInput {
        +Stream Content
        +string FileName
        +string ContentType
        +Guid MemoId
    }
    class TranscriptionResult {
        +Guid TranscriptionId
        +Guid MemoId
        +string Provider
        +string Language
        +string Text
        +double Confidence
    }

    TranscriptionEndpoint --> ITranscriptionProvider
    ITranscriptionProvider <|.. MockOmilonTranscriptionProvider
    ITranscriptionProvider <|.. OmilonTranscriptionProvider
    ITranscriptionProvider --> AudioInput
    ITranscriptionProvider --> TranscriptionResult
```

Memo Service modtager kun den canonical `TranscriptionResult`. Den kender ikke Omilons konkrete API-format.

## 11. Journal structuring strategy

```mermaid
classDiagram
    class IJournalStructuringStrategy {
        <<interface>>
        +Supports(treatmentType) bool
        +Structure(transcript) Dictionary
    }
    class FillingStructuringStrategy {
        +Supports(treatmentType) bool
        +Structure(transcript) Dictionary
    }
    class ExaminationStructuringStrategy {
        +Supports(treatmentType) bool
        +Structure(transcript) Dictionary
    }
    class RootCanalStructuringStrategy {
        +Supports(treatmentType) bool
        +Structure(transcript) Dictionary
    }
    class JournalService {
        +CreateDraft(transcript, treatmentType) JournalDraft
    }

    IJournalStructuringStrategy <|.. FillingStructuringStrategy
    IJournalStructuringStrategy <|.. ExaminationStructuringStrategy
    IJournalStructuringStrategy <|.. RootCanalStructuringStrategy
    JournalService --> IJournalStructuringStrategy
```

## 12. Docker Compose deployment

```mermaid
graph TB
    subgraph Host[Developer machine]
        Browser[Browser :3000]
        Compose[Docker Compose]

        subgraph Containers[Compose containers]
            FE[frontend\nNginx :80]
            MS[memo-service\n:8080]
            APS[audio-processing-service\n:8000]
            TS[transcription-service\n:8080]
            JS[journal-service\n:8080]
            PG[(postgres\n:5432)]
        end

        AV[(audio-data volume)]
        PV[(postgres-data volume)]
    end

    Browser --> FE
    FE --> MS
    FE --> JS
    MS --> APS
    MS --> TS
    MS --> JS
    MS --> AV
    JS --> PG
    PG --> PV
    Compose -. manages .-> Containers
```

## 13. Request correlation

```mermaid
flowchart LR
    Request[Incoming memo request]
    MemoId[MemoId = UUID]
    Correlation[CorrelationId = MemoId]
    AudioCall[Audio service request]
    TranscriptionCall[Transcription request]
    JournalCall[Journal request]
    Logs[Structured logs]

    Request --> MemoId --> Correlation
    Correlation --> AudioCall
    Correlation --> TranscriptionCall
    Correlation --> JournalCall
    Correlation --> Logs

    Logs --> Trace[Traceable workflow without audio or patient content]
```

## 14. Failure handling

```mermaid
flowchart TD
    Start[Workflow step]
    Try{Call succeeds?}
    Continue[Persist next status\ncontinue workflow]
    Catch[Catch exception]
    Error[Persist Failed + ErrorMessage]
    Poll[Frontend displays Failed]

    Start --> Try
    Try -->|yes| Continue
    Try -->|no| Catch --> Error --> Poll
```

## 15. Future production evolution

```mermaid
flowchart LR
    Prototype[Current prototype\nDocker Compose + mock provider]
    Production[Possible production architecture]
    Auth[Authentication and authorization]
    Secrets[Secret manager]
    Audit[Audit logging]
    CloudAudio[Object storage]
    Omilon[Real Omilon adapter]
    Orchestration[Kubernetes, only if operationally justified]

    Prototype --> Production
    Production --> Auth
    Production --> Secrets
    Production --> Audit
    Production --> CloudAudio
    Production --> Omilon
    Production --> Orchestration
```

Kubernetes, cloud storage, real Omilon integration, authentication, GDPR controls and clinical validation are future work. They are intentionally not required for the local bachelor-project prototype.
