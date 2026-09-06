# Arkitekturdiagrammer

Diagrammerne beskriver den implementerede prototype. Det primære lokale AI-flow og det bevarede legacy-flow er vist separat. Brug kun fiktive patienter og syntetisk lyd. Se [arkitekturbeskrivelsen](architecture.md) for ansvar og begrænsninger og [ADR-oversigten](adr/README.md) for historik.

## 1. Samlet system og dataejerskab

```mermaid
flowchart TB
    UI["Browser: React frontend"]
    T["Lokal Transcription Service :8091"]
    W["FFmpeg + Whisper"]
    O["Lokal Ollama :11434"]
    J["Journal Service :8082"]
    C[("PostgreSQL: clinical")]
    Media[("journal-media")]
    subgraph Legacy["Legacy memo-flow"]
        M["Memo Service :8080"]
        A["Audio Processing :8000"]
        Mock["Transcription Service :8081: mock-endpoint"]
        MDB[("PostgreSQL: memo")]
        AV[("audio-data")]
        Client["Legacy API-klient"]
    end
    UI -->|"lyd /api/transcriptions"| T
    T --> W
    T -->|"tekst til strukturering"| O
    UI -->|"klinikdata og godkendt status"| J
    J --> C
    J --> Media
    Client --> M
    Client -->|"review og godkendelse af legacy-udkast"| J
    M --> A
    M --> Mock
    M -->|"opret legacy-udkast"| J
    M --> MDB
    M --> AV
```

`memo` og `clinical` er schemas i samme database `dental`. Transcription på 8091 og 8081 er to kørsler af samme servicekode med forskellig lokal opsætning. Diagrammet viser kald; HTTP-svar går tilbage til klienten. Den aktuelle AI-fane kalder ikke Memo Service.

## 2. Primært flow: lyd til statusforslag

```mermaid
sequenceDiagram
    actor User as Bruger
    participant UI as React / StatusExaminationView
    participant T as TranscriptionsController
    participant W as Whisper-provider / FFmpeg
    participant O as Ollama-statusprovider
    User->>UI: Optag eller upload syntetisk lyd
    UI->>T: POST /api/transcriptions (file, journalType=statusExamination)
    T->>T: Validér filtype og størrelse
    T->>W: TranscribeAsync(stream)
    W->>W: Midlertidig fil, dekodning, oprydning og Whisper
    W-->>T: Råtransskription
    T->>O: StructureExaminationAsync(text)
    O->>O: Lokal model, JSON-validering, tekst- og tandkontrol
    alt Strukturering lykkes
        O-->>T: Statusfelter, tandfund og eventuelle advarsler
        T-->>UI: 200: transcription + examination
    else Strukturering fejler efter vellykket Whisper
        O-->>T: Fejl
        T-->>UI: 200: transcription + journalError
        UI->>UI: Tom formular til manuel udfyldning
    end
    User->>UI: Gennemgå tekst, tænder og flader
```

Lyd-/Whisper-fejl returneres som HTTP-fejl og giver ikke et nyt forslag. Requesten venter på et samlet svar uden streaming eller polling. `/ai-demo.html` følger samme vej uden `journalType`, men bruger firefeltsprovideren og viser `journal` i svaret.

## 3. Statusgodkendelse og transaktion

```mermaid
sequenceDiagram
    actor User as Bruger
    participant UI as StatusExaminationView
    participant J as Journal Service
    participant DB as PostgreSQL clinical
    User->>UI: Ret og godkend statusundersøgelse
    UI->>UI: Validér og oversæt Haderup til FDI-patches
    UI->>J: POST /api/patients/{id}/status-examinations (draftId, note, teeth)
    J->>J: Validér payload og patient
    J->>DB: Find notat med draftId
    alt Notat findes allerede for samme patient
        DB-->>J: Eksisterende notat
        J-->>UI: 200: eksisterende notat
    else Nyt id
        J->>DB: SaveChanges: JournalNotes, Teeth, ToothChanges, AccessEvents
        Note over J,DB: Én databasetransaktion, ingen regning
        DB-->>J: Gemt
        J-->>UI: 200: notat
    end
    UI->>UI: Genhent journal, tandkort og historik
```

Et eksisterende id hos en anden patient giver `409`. Dubletkontrollen håndterer genforsøg efter afsluttet lagring; samtidige kald er ikke vist som en garanti for konfliktfri genforsøg. Det nye flow opretter ikke legacy `Drafts` eller `Entries`.

## 4. Legacy memo-flow

```mermaid
sequenceDiagram
    participant C as Legacy API-klient
    participant M as Memo Service
    participant S as Memo-schema og audio-data
    participant A as Python Audio Processing
    participant T as Intern mock-transskription
    participant J as Journal Service
    C->>M: POST /api/memos (audio, patientId, treatmentType, sourceType)
    M->>S: Gem original lyd og Received
    M-->>C: 202 + memoId
    Note over M: Task.Run starter MemoWorkflow
    M->>S: AudioProcessing
    M->>A: POST /internal/audio/process + X-Memo-Id
    A-->>M: WAV + metadata-header
    M->>S: Gem WAV og AudioProcessed
    M->>S: Transcribing
    M->>T: POST /internal/transcriptions + X-Memo-Id
    T-->>M: Mock TranscriptionResult
    M->>S: TranscriptionId og Transcribed
    M->>S: Structuring
    M->>J: POST /internal/journal-drafts (memoId, transcript, patientId, treatmentType)
    J-->>M: Gemt draftId og felter
    M->>S: JournalDraftId og ReadyForReview
    C->>M: GET /api/memos/{id}
    M-->>C: Status og draftId
    C->>J: GET /api/journal-drafts/{id}
    J-->>C: Transskription og redigerbare felter
    C->>J: POST /api/journal-drafts/{id}/approve
    J-->>C: entryId; Entry og JournalNote gemt
    opt Klienten opdaterer også memo-status
        C->>M: POST /api/memos/{id}/approved
        M->>S: Approved
    end
```

Den bevarede frontendfunktion `api.approve` udfører ikke det sidste valgfrie kald. Der findes ingen samlet transaktion mellem Journal og Memo. Fejl inde i workflowet forsøges gemt som `Failed` med fejlbesked; jobs genoptages ikke efter processtop. Ugyldig upload kan afvises før en memo-række eksisterer.

## 5. Legacy memoens normale statusrækkefølge

```mermaid
stateDiagram-v2
    [*] --> Received
    Received --> AudioProcessing
    AudioProcessing --> AudioProcessed
    AudioProcessed --> Transcribing
    Transcribing --> Transcribed
    Transcribed --> Structuring
    Structuring --> ReadyForReview
    ReadyForReview --> Approved: særskilt API-kald
    AudioProcessing --> Failed
    Transcribing --> Failed
    Structuring --> Failed
    Approved --> [*]
    Failed --> [*]
```

Dette er den forventede rækkefølge. `Memo.MoveTo` håndhæver ikke overgangene, og workflowfejl kan også opstå mellem de viste trin. Statusmodellen bruges ikke i det lokale AI-flow.

## 6. Datamodel og lagringsgrænser

```mermaid
flowchart LR
    subgraph Browser["Browserens midlertidige state"]
        Raw["Råtransskription"]
        Proposal["Statusforslag + draftId"]
    end
    subgraph Clinical["Journal ejer clinical-schema"]
        Patients["Patients / PatientProfiles"]
        Notes["JournalNotes"]
        Teeth["Teeth: PatientId + Number"]
        Changes["ToothChanges"]
        Audit["AccessEvents"]
        Drafts["Legacy Drafts: OriginalTranscript + FieldsJson"]
        Entries["Legacy Entries: SourceDraftId + ValuesJson"]
        Other["Media, TreatmentPlanItems, LedgerLines, Appointments"]
    end
    subgraph Memo["Memo ejer memo-schema og lydvolumen"]
        Memos["Memos: status, id-referencer og lydstier"]
        Files["Original og behandlet lyd"]
    end
    Proposal -->|"godkendt tekst"| Notes
    Proposal -->|"godkendte patches"| Teeth
    Proposal -->|"historik ved godkendelse"| Changes
    Proposal -->|"godkendelseshændelse"| Audit
    Drafts -->|"legacy-godkendelse"| Entries
    Drafts -->|"legacy-godkendelse"| Notes
    Memos -.->|"JournalDraftId via API"| Drafts
    Memos --> Files
```

Figuren viser logiske dataforbindelser og API-effekter, ikke en påstand om foreign keys. Legacy-felter ligger i JSON-kolonner; der findes ingen særskilt `JournalDraftField`-tabel. AI-forslag og fuld råtransskription har ingen selvstændig vedvarende serverrække. Journalnotatets id sættes til frontendens `draftId` ved statusgodkendelse.

## 7. Provider-grænser

```mermaid
flowchart TB
    New["POST /api/transcriptions"] --> Speech["Services.ITranscriptionProvider"]
    Speech --> Whisper["WhisperTranscriptionProvider"]
    New --> Four["IJournalStructuringProvider"]
    New --> Status["IStatusExaminationProvider"]
    Four --> Ollama["OllamaJournalStructuringProvider"]
    Status --> Ollama
    Ollama --> Model["Lokal Ollama / Qwen3"]
    Old["POST /internal/transcriptions"] --> Canonical["Domain.ITranscriptionProvider"]
    Canonical --> Mock["MockOmilonTranscriptionProvider"]
```

De to interfaces med navnet `ITranscriptionProvider` har forskellige namespaces, signaturer og returtyper. En rigtig Omilon-adapter er ikke implementeret. Legacy-udkast får faste demofelter fra endpointets switch på behandlingstype. `IJournalStructuringStrategy` og `FillingStructuringStrategy` findes i kode og tests, men endpointet kalder dem ikke.

## 8. Lokal deployment

```mermaid
flowchart TB
    Browser["Browser på udviklermaskinen"]
    subgraph Host["Lokale processer"]
        Vite["Vite :3000, alternativ til Nginx"]
        API["dotnet Transcription :8091"]
        Models["FFmpeg + Whisper-model på disk"]
        Ollama["Ollama :11434"]
    end
    subgraph Docker["Docker Compose"]
        Nginx["frontend: Nginx, host :3000"]
        J["journal-service, host :8082"]
        M["memo-service, host :8080"]
        A["audio-processing-service, host :8000"]
        T["transcription-service, host :8081"]
        PG[("postgres:5432 internt")]
        PV[("postgres-data")]
        AV[("audio-data")]
        MV[("journal-media")]
    end
    Browser -->|"statiske filer: vælg én"| Vite
    Browser -->|"statiske filer: vælg én"| Nginx
    Browser -->|"AI-kald"| API
    Browser -->|"klinik-API"| J
    API --> Models
    API --> Ollama
    M --> A
    M --> T
    M --> J
    M --> PG
    J --> PG
    PG --> PV
    M --> AV
    J --> MV
```

Vite og Nginx kan ikke samtidig bruge værtsport 3000. Browserens API-kald går direkte til de publicerede porte; Nginx er ikke en gateway. Compose alene konfigurerer ikke lokal Whisper/Ollama. En minimal klinik med AI bruger Journal/PostgreSQL i Compose, én frontend og de lokale AI-processer.
