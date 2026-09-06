# Lokal AI: drift, API og tests

Det primære flow er **Journalføring AI** med statusundersøgelse og godkendelse i Journal Service. Den separate **/ai-demo.html** viser fire redigerbare felter uden lagring. Begge bruger lokal FFmpeg → Whisper → Ollama via samme Transcription Service. Se [README](../README.md) for opstart og [arkitektur](architecture.md) for servicegrænser.

## Komponenter

| Fil under `src/` | Ansvar |
| --- | --- |
| `frontend/src/views/AIView.tsx` | Viser statusundersøgelsen med patient-id som key |
| `frontend/src/features/ai/MemoCapture.tsx` | Optagelse, upload, afspilning, transskription og afbrydelse; genbruges af begge visninger |
| `frontend/src/features/ai/StatusExaminationView.tsx` | Redigering af statusfelter/tandfund, visning på tandkort og godkendelse |
| `frontend/src/features/ai/statusExamination.ts` | Frontendvalidering, Haderup-visning og oversættelse til journalnotat/tandændringer |
| `frontend/src/features/ai/transcriptionApi.ts` | Multipart-request til det lokale AI-endpoint og kontrol af svaret |
| `services/transcription-service/Controllers/TranscriptionsController.cs` | Uploadvalidering, Whisper-kald og valg af struktureringskontrakt |
| `services/transcription-service/Services/WhisperTranscriptionProvider.cs` | FFmpeg-dekodning, midlertidig lyd og dansk Whisper-genkendelse |
| `services/transcription-service/Services/OllamaJournalStructuringProvider.cs` | Lokal modelkommunikation og firefeltsstrukturering |
| `services/transcription-service/Services/OllamaStatusExamination.cs` | Statusprovider, JSON-schema og kontrol af statusfelter og tandfund |
| `services/transcription-service/Services/Haderup.cs` | Deterministisk fortolkning af tandreferencer |
| `services/journal-service/StatusExaminationEndpoints.cs` | Lagring af godkendt notat, tandændringer og log i én transaktion |

`Services.ITranscriptionProvider` returnerer tekst fra en lydstream. Det ældre `Domain.ITranscriptionProvider` returnerer en kanonisk `TranscriptionResult` og bruges fortsat af mock-endpointet `/internal/transcriptions`. De to interfaces er ikke udskiftelige. Se [ADR 006](adr/006-transcription-provider-adapter.md).

## Konfiguration

Standardindholdet i `src/services/transcription-service/appsettings.json`:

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

Whisper-modelstien opløses relativt til serviceprocessens content root, normalt `src/services/transcription-service` ved projektkørsel. Modellen er udeladt fra Git. FFmpeg findes via PATH eller en eksplicit sti. Ollama-adressen skal være en lokal HTTP-loopbackadresse; der bruges ingen API-nøgle. Hent modellen separat og genstart API'et efter ændringer. `--launch-profile http` vælger port 8091.

ASP.NET-konfiguration kan også sættes med miljøvariabler, fx `Whisper__ModelPath`, `Whisper__FfmpegPath`, `Ollama__BaseUrl`, `Ollama__Model` og `Ollama__TimeoutSeconds`.

Frontendens overrides sættes i `src/frontend/.env.local`; se [eksempelfilen](../src/frontend/.env.example):

```dotenv
VITE_TRANSCRIPTION_URL=http://localhost:8091
VITE_JOURNAL_URL=http://localhost:8082
VITE_MEMO_URL=http://localhost:8080
```

Vite læser værdierne ved udviklingsstart/build. Genstart Vite eller genbyg frontend efter ændringer. Nginx-containeren leverer allerede byggede statiske filer. Transcription tillader CORS fra localhost/127.0.0.1 på 3000 og 5173. Journal bruger `FrontendOrigin`, som i Compose er `http://localhost:3000`.

### Legacy-konfiguration

Memo læser `ConnectionStrings:Memo`, `AudioStorage:Root` og `Services:Audio`, `Services:Transcription`, `Services:Journal`; miljøvariabler skal derfor bruge fx `Services__Audio`. Standarderne peger på Compose-servicenavne og `/audio`.

Den nuværende Compose-fil sætter `AUDIO_URL`, `TRANSCRIPTION_URL` og `JOURNAL_URL`, men `MemoWorkflow` læser ikke disse navne. Standardadresserne matcher Compose-netværket, så de forklarer den tilsigtede lokale forbindelse; ændring af disse tre miljøvariabler alene ændrer ikke workflowets destinationer.

Journal bruger `ConnectionStrings:Journal`, miljøvariablen `JOURNAL_MEDIA_ROOT` (standard `/journal-media`) og schema `clinical`; Memo bruger schema `memo` i samme database. Se [ADR 004](adr/004-postgresql-and-service-data-ownership.md) for initialisering og ejerskab.

## API-kontrakter

### Transskription og forslag

`POST http://localhost:8091/api/transcriptions` accepterer multipart:

| Felt | Indhold |
| --- | --- |
| `file` | Påkrævet lydfil: WAV, MP3, M4A, WebM, OGG eller MP4 |
| `journalType` | `statusExamination` for statusforslag; udelades for firefeltsdemoen |

Filen må højst være 10 MiB, hele requesten er begrænset til 11 MiB, og dekodet lyd må højst vare 120 sekunder. FFmpeg konverterer til mono 16 kHz float PCM med en dekodningstimeout på 30 sekunder. Tavshed/meget kort lyd og ingen genkendt tale afvises. Whisper-kald serialiseres i processen, og modelfactory genbruges. Frontend afbryder requesten efter 300 sekunder. Endpointet sender ét samlet svar; der bruges ikke streaming eller polling.

Eksempel på firefeltssvar:

```json
{
  "transcription": "Tand 26 har caries distalt. Der anlægges en kompositfyldning.",
  "journal": {
    "toothNumber": 26,
    "diagnosis": "caries",
    "surface": "distal",
    "treatment": "kompositfyldning"
  },
  "journalError": null,
  "examination": null,
  "text": "Tand 26 har caries distalt. Der anlægges en kompositfyldning."
}
```

`text` er et kompatibilitetsalias for `transcription`. Firefeltskontrakten kræver alle fire egenskaber, som kan være `null`; ekstra, manglende, duplikerede og forkert typede felter samt ugyldige FDI-numre afvises.

Ved `journalType=statusExamination` er `journal` null, og `examination` indeholder `medicalHistory`, `symptoms`, `mucosa`, `periodontal`, `oralHygiene`, `occlusion`, `assessment`, `plan`, `findings` og `warnings`. Et tandfund indeholder `tooth`, `surfaces`, `status`, `description`, `source` og eventuelt `warning`. Manglende oplysninger er null/tomme lister. Se [statuskontrakten](../src/services/transcription-service/Contracts/StatusExamination.cs) og [brugsvejledningen](status-examination.md).

### Godkendelse

`POST http://localhost:8082/api/patients/{id}/status-examinations` modtager JSON:

```json
{
  "draftId": "9d40513d-777a-4e2f-bc91-25ec62f59e42",
  "note": {
    "providerInitials": "TEST",
    "serviceCode": "",
    "subjective": "",
    "objective": "Statusundersøgelse. Tand +6: caries distalt.",
    "assessment": "",
    "plan": ""
  },
  "teeth": [
    { "number": 26, "status": "caries", "surfaces": { "distal": "caries" } }
  ]
}
```

Payload bygges af frontend efter review. `draftId` er en UUID genereret i browseren, ikke et id fra legacy-udkasttabellen. Svaret er det gemte journalnotat. Endpointet afviser ugyldige felter/tænder med 400, ukendt patient med 404 og et allerede brugt id til en anden patient med 409. Genforsøg med samme id efter afsluttet lagring returnerer det eksisterende notat for samme patient. Ingen lyd eller fuld råtransskription sendes med godkendelsen.

### Centrale legacy-endpoints

| Service | Endpoint | Funktion |
| --- | --- | --- |
| Memo | `POST /api/memos` | Multipart `audio`, `patientId`, `treatmentType`, `sourceType`; returnerer 202 og memo-id |
| Memo | `GET /api/memos/{id}` | Gemt status, lydstier og id-referencer |
| Audio Processing | `POST /internal/audio/process` | Multipart `audio`; WAV-svar og `X-Processing-Metadata` |
| Transcription | `POST /internal/transcriptions` | Rå lyd i request body og UUID i `X-Memo-Id`; mock-resultat |
| Journal | `POST /internal/journal-drafts` | Opretter udkast fra patient, memo, behandlingstype og transskription |
| Journal | `GET /api/journal-drafts/{id}` | Henter udkast med transskription og felter |
| Journal | `POST /api/journal-drafts/{id}/approve` | JSON med `fields`; opretter Entry og JournalNote |
| Memo | `POST /api/memos/{id}/approved` | Særskilt opdatering af memo-status |

Alle fire backend-services har `/health`. Et grønt health-svar kontrollerer ikke, at Whisper-modellen, FFmpeg og Ollama kan gennemføre en transskription.

## Fejl og datalivscyklus

| Situation | Adfærd |
| --- | --- |
| Fil mangler / ukendt journaltype | 400 Problem Details |
| Fil eller request for stor | 413 |
| Ikke-understøttet filendelse | 415 |
| Ugyldig, tavs eller for lang lyd / dekodningstimeout | 422 |
| Whisper-modelfil eller FFmpeg mangler | 503 |
| Ollama utilgængelig, model mangler, timeout eller ugyldigt output | Efter vellykket Whisper: 200 med råtransskription, null-forslag og `journalError` |
| Uventet fejl før et brugbart resultat | Generisk 500 Problem Details |
| Nulstilling eller afmontering af optagekomponenten | Frontend afbryder den igangværende transskriptionsrequest og rydder resultatet |
| Journalgodkendelse fejler | Fejl vises i statusvisningen; det aktuelle forslag bliver tilgængeligt til genforsøg |

Lyd skrives til en unik midlertidig mappe ved dekodning, som fjernes i `finally`, også ved fejl og afbrydelse. Tvungen procesafslutning kan forhindre oprydningen. PCM ligger i hukommelsen, og kun tekst sendes til lokal Ollama. Der lagres ingen transskription eller forslag i Transcription Service. Statusforslaget gemmes først som journaldata ved godkendelse; firefeltsdemoens rettelser forbliver på siden.

Modelkald bruger struktureret JSON-output med `stream: false`, `think: false` og temperatur 0. Dette og efterfølgende kontrol garanterer ikke korrekt klinisk indhold. Kendte genkendelsesfejl er beskrevet i [statusvejledningen](status-examination.md).

## Tests

Kommandoerne nedenfor beskriver eksisterende checks; de er ikke en påstand om, at de er kørt ved hver dokumentationsopdatering. Kør fra projektroden.

### Uden kørende AI eller database

```sh
dotnet build BachelorKodeMock.sln
dotnet test BachelorKodeMock.sln
dotnet run --project tests/LocalMemo.Tests
npm --prefix src/frontend test
npm --prefix src/frontend run build
```

Solutionen indeholder de tre serviceprojekter samt xUnit-tests for Memo, mock-provider og legacy-journalstrategier. `LocalMemo.Tests` er et separat konsolprogram med provider-/controller-/statuschecks og skal køres særskilt. Frontendtests simulerer browser-API'er og dækker optagelseskomponent og statusvisning; rigtig mikrofontilladelse, optagelse og afspilning kræver også browserkontrol.

Python DSP-testen kræver Python 3.12-miljø med serviceafhængigheder og pytest. En lokal opsætning er:

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r src/services/audio-processing-service/requirements.txt pytest
.venv/bin/python -m pytest tests/test_audio_processing.py
```

`requirements.txt` indeholder FastAPI, Uvicorn, NumPy og python-multipart. FFmpeg er en separat systemafhængighed og installeres i Audio Processing-serviceens Dockerfile. Den eksisterende unit-test kontrollerer gyldig mono-WAV og normalisering; den er ikke en fuld format- eller fejlhåndteringstest.

### Med lokal Ollama og hentet Qwen3-model

```sh
dotnet run --project tests/LocalMemo.Tests -- --live
dotnet run --project tests/LocalMemo.Tests -- --live-status
```

Disse tester strukturering af tekst og kræver ikke det kørende HTTP-API. `--live-status` omfatter flere tænder, kvadranter, manglende oplysninger, benægtelser, planer og uklare referencer.

### Med API på 8091, Whisper-model og FFmpeg

```sh
python3 tests/api_smoke.py
python3 tests/real_transcription.py
python3 tests/iteration2_smoke.py
python3 tests/status_audio_smoke.py
```

De tre sidste genererer syntetisk tale og kræver macOS `say` med Sara-stemmen. `real_transcription.py` kontrollerer tale på tværs af WAV, WebM, M4A og MP3. `iteration2_smoke.py` og `status_audio_smoke.py` kræver også fungerende Ollama til forslag. Statuslydtesten har en valgfri `--strict-recognition`, der også fejler ved den dokumenterede Sara/Whisper-genkendelsesfejl.

For at kontrollere bevaring af transskription ved Ollama-fejl kan `iteration2_smoke.py --expect-journal-error --url <separat-api-url>` køres mod en separat API-instans med en utilgængelig lokal Ollama-adresse.

### Med Journal Service og PostgreSQL i Compose

```sh
python3 tests/status_approval_smoke.py
```

Testen opretter en syntetisk patient og kontrollerer samlet godkendelse, bevarelse af andre flader, genforsøg uden ekstra notat, ingen regning og afvisning af ugyldige tandændringer. Oprydning bruger `docker compose exec -T postgres psql` og sletter testpatientens egne data. Den kræver Journal på 8082 og Compose-databasen `dental`.
