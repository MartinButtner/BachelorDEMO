# Arkitektur

## Status og afgrænsning

Dokumentet beskriver den aktuelle kode: en lagdelt, serviceorienteret bachelorprototype med et primært lokalt AI-flow og et bevaret legacy memo-flow. Det er ikke en beskrivelse af en færdig produktionsarkitektur. Brug kun fiktive patienter og syntetisk lyd.

**Journalføring AI** bruger direkte transskription og strukturering efterfulgt af menneskelig godkendelse. `MemoWorkflow` orkestrerer kun det tidligere flow med mock-transskription. [Diagrammerne](diagrams.md) viser begge flows; [ADR-oversigten](adr/README.md) forklarer udviklingen.

## Lag og komponentansvar

| Komponent | Aktuelt ansvar | Data og afhængigheder |
| --- | --- | --- |
| React/TypeScript | Optagelse/upload, patientvalg, redigering, tandkort og eksplicit godkendelse | React-state til AI-forslag; TanStack Query til API-data; Zustand til klinikkens UI-state |
| Transcription Service, ASP.NET Core | Uploadvalidering, FFmpeg-konvertering, Whisper og efterfølgende AI-strukturering | Lokal modelfil, midlertidig lydfil og HTTP til Ollama; ingen database |
| Ollama | Generering af strukturerede forslag med `qwen3:8b` | Modellen kører lokalt og modtager tekst fra Transcription Service |
| Journal Service, ASP.NET Core/EF Core | Patienter, journalnotater, tandstatus, historik, medier, aftaler, behandlingsplan og økonomidata | Ejer PostgreSQL-schema `clinical` og mediefiler i `journal-media` |
| Memo Service, legacy | Modtagelse af lyd, memo-status, korrelation og orkestrering | Ejer schema `memo` samt original og behandlet lyd i `audio-data` |
| Audio Processing, FastAPI/NumPy, legacy | Konvertering/validering og peak-normalisering af lyd | Stateless; ingen database eller permanent lydlagring |

Lagdelingen beskriver systemets ansvar; services følger ikke alle samme interne mappestruktur. Memo har `Application`, `Domain` og `Infrastructure`. Transcription har controllers, contracts og provider-interfaces. Journal har meget endpoint-, persistens- og domænelogik samlet i `Program.cs`, `ClinicFeatures.cs` og `StatusExaminationEndpoints.cs`.

## Primært flow: statusundersøgelse

1. `AIView` viser `StatusExaminationView` med patient-id som React-key. Patientskift afmonterer det aktuelle AI-view og rydder dets ugemte tilstand.
2. `MemoCapture` optager eller uploader lyd. `transcriptionApi.ts` sender `file` og `journalType=statusExamination` til `POST /api/transcriptions` på den lokale service, normalt port 8091.
3. `TranscriptionsController` validerer upload og kalder `Services.ITranscriptionProvider`. `WhisperTranscriptionProvider` konverterer med FFmpeg til mono 16 kHz float PCM og udfører dansk talegenkendelse. En semaphore serialiserer Whisper-kald i serviceprocessen.
4. `IStatusExaminationProvider`, implementeret af `OllamaJournalStructuringProvider`, omsætter tekst til otte nullable statusfelter og en liste af tandfund. JSON-validering, tekstkontrol og deterministisk Haderup-omsætning begrænser modeloutput; de kan ikke verificere, om Whisper har hørt lyden korrekt.
5. API'et returnerer råtransskription og forslag i samme HTTP-svar. Der bruges hverken Memo Service, Python DSP, polling eller en vedvarende serverkladde. Ved struktureringens fejl bevares en gennemført transskription, så brugeren kan indtaste felterne manuelt.
6. Frontend viser forslagene på tandkortet og tillader rettelser. `statusExamination.ts` oversætter ved godkendelse til journalfelter og ændringer med interne FDI-tandnumre.
7. `POST /api/patients/{id}/status-examinations` validerer payload og patient og gemmer `JournalNotes`, `Teeth`, `ToothChanges` og `AccessEvents` med ét `SaveChangesAsync`, dvs. én EF-databasetransaktion. Kun angivne flader opdateres; tænder uden ændringer bevarer deres data. Der oprettes hverken legacy `Draft`/`Entry` eller regning.

Frontend genererer et stabilt `draftId`, som bliver notatets id. Et gentaget kald efter en afsluttet lagring returnerer det eksisterende notat for samme patient; id til en anden patient giver konflikt. Dette er ikke en holdbar kladde eller en garanti for fejlfri håndtering af samtidige dubletkald.

## Separat firefeltsdemo

`/ai-demo.html` bruger samme `MemoCapture` og samme endpoint, men udelader `journalType`. Controlleren kalder her `IJournalStructuringProvider` og returnerer `DentalJournalEntry` med tandnummer, diagnose, flade og behandling. Demoen kræver ingen Journal Service eller database og har ingen godkendelses- eller gemmefunktion. Denne begrænsning gælder ikke statusundersøgelsen i klinikken.

## Legacy memo-flow

`POST /api/memos` modtager multipart-feltet `audio` samt patient-, behandlings- og kildeoplysninger. Memo Service gemmer original lyd og en `Received`-række, starter `MemoWorkflow.ProcessAsync` via `Task.Run` og returnerer `202 Accepted`.

Workflowet kalder først `/internal/audio/process`. Python-servicen forsøger FFmpeg-konvertering til mono 16 kHz WAV, hvis input ikke starter med RIFF. WAV-input skal allerede være mono 16-bit; dets sample rate bevares. NumPy normaliserer derefter peak til cirka 90 %. Svaret er WAV-bytes med metadata i `X-Processing-Metadata`; Memo gemmer den behandlede lyd, men bruger ikke metadata-headeren.

Derefter sendes lyden til `/internal/transcriptions`, som fortsat bruger `Domain.ITranscriptionProvider` og `MockOmilonTranscriptionProvider`. Det er et separat interface og endpoint fra den lokale Whisper-vej. Mock-resultatet sendes til Journal Services `/internal/journal-drafts`, hvor endpointet vælger faste demofelter via et switch på behandlingstype og gemmer et vedvarende udkast med original transskription og JSON-felter. `IJournalStructuringStrategy` og `FillingStructuringStrategy` findes som særskilt kode med tests, men er ikke koblet til dette endpoint.

En klient kan poll'e memo-status, hente udkastet og godkende via `/api/journal-drafts/{id}/approve`. Godkendelsen opretter en legacy `Entry` og et `JournalNote`. Endpointet `/api/memos/{id}/approved` opdaterer memo-status separat; det kaldes ikke af den bevarede `api.approve`/`useAIMemo`-klientkode. Der er derfor ingen automatisk samlet godkendelsestransaktion på tværs af Memo og Journal. Den aktuelle AI-fane bruger slet ikke denne klientvej.

## Dataejerskab og lagring

Begge C#-services bruger samme fysiske PostgreSQL-database `dental`. Memo ejer `memo`, Journal ejer `clinical`. Services kommunikerer gennem API'er og læser ikke hinandens tabeller. Schemaopdelingen er logisk; Compose bruger samme databasebruger og håndhæver ikke adskilte databaseprivilegier.

| Data | Primært AI-flow | Legacy memo-flow |
| --- | --- | --- |
| Original lyd | Midlertidig fil under FFmpeg-dekodning; fjernes i `finally` | Permanent fil i `audio-data` |
| Behandlet lyd | PCM i hukommelsen | WAV-fil i `audio-data` |
| Råtransskription | Returneres til browseren; ingen separat databasekopi | Gemmes i `clinical.Drafts.OriginalTranscript` og indgår ved legacy-godkendelse i notatet |
| Ugodkendt forslag | React-state; tabes ved nulstilling, afmontering eller genindlæsning | `clinical.Drafts`, felter i `FieldsJson` |
| Godkendt status | Journalnotat, tandstatus, tandhistorik og adgangshændelse | Legacy `Entries` og journalnotat |
| Workflow-status | UI-tilstand under request/review | `memo.Memos` |

Godkendt tekst kan indeholde udvalgte citater fra diktatet. Det nye flow gemmer ikke den fulde råtransskription som et særskilt bilag. Klinikmedier har deres eget upload-flow og volumen og skal ikke forveksles med AI-lyd. Tvungen procesafslutning kan efterlade midlertidige lydfiler.

## Kommunikation og deployment

Browseren kalder Transcription Service og Journal Service direkte. Frontendens Nginx-container er kun statisk hosting. Det lokale AI-kald venter på hele resultatet; tale eller tokens streames ikke. Legacy-intake returnerer derimod straks `202`, mens de efterfølgende servicekald køres sekventielt i baggrunden.

Compose starter PostgreSQL, Journal, Memo, Audio Processing, Transcription og frontend. Whisper/Ollama-flowet køres normalt som en lokal .NET-proces på 8091 og Ollama på 11434, mens Compose-transskription på 8081 bruger mock-endpointet. Transcription-containerens Dockerfile installerer ikke FFmpeg og Compose monterer ikke Whisper-modellen eller starter Ollama. At controlleren findes i containerens kode betyder derfor ikke, at den lokale AI-vej er færdigkonfigureret i Docker.

Legacy-workflowet logger med `MemoId` og `CorrelationId`, sender `X-Memo-Id` til Audio og Transcription og sender `memoId` i Journal-requestens JSON. Der er ingen fælles distribueret tracing for de to flows. Se [konfiguration og endpointoversigt](local-ai.md).

## Begrænsninger og videre arbejde

- To behandlingsveje er implementeret samtidigt. Memo orkestrerer legacy-flowet; controller og frontend fordeler orkestreringen i AI-flowet. AI-strukturering ligger i Transcription Service, mens Journal vælger faste demofelter til legacy-udkast. En senere konsolidering er ikke implementeret.
- `Task.Run`-jobs overlever ikke genstart, og gemte memo-statusser genoptages ikke automatisk. Der er ingen holdbar kø, retry-politik eller kompensation for delvist udførte servicekald.
- Memoens tilstandsmodel tillader `MoveTo` uden validering af overgange. Diagrammet viser normalrækkefølgen, ikke en håndhævet tilstandsmaskine.
- Journal bruger `EnsureCreatedAsync` og supplerende SQL, mens Memo opretter sit schema med SQL. Der er ingen koordineret EF-migrationsproces, og opstart på en tom fælles database er ikke koordineret mellem services.
- Demo-login er frontendtilstand. `X-Clinic-User` og `X-Clinic-Role` er klientangivne værdier, ikke verificeret identitet. Den simple adgangslog er ikke en komplet sikkerheds- eller auditløsning.
- Model- og skemavalidering garanterer ikke korrekt klinisk betydning. Brugeren skal især kontrollere tandreferencer, benægtelser og forskellen på planlagt og udført behandling.

Næste arkitekturarbejde er at afklare én langsigtet behandlingsvej, tydeliggøre struktureringens ansvar og indføre migrations- og jobhåndtering efter behov. Kubernetes, en rigtig Omilon-adapter og produktionssikkerhed er mulige senere opgaver, ikke aktuelle egenskaber.
