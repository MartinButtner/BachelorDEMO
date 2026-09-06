# Tandlægejournal

Bachelorprototype til at omsætte indtalt tandlægediktat til et forslag, som brugeren gennemgår og godkender. Projektet bruger fiktive patienter og syntetisk lyd og er ikke klar til klinisk brug. Det tidligere projektnavn CliniNote kan stadig forekomme i koden.

## Aktuel funktionalitet

**Journalføring AI** bruger lokal Whisper til talegenkendelse og lokal Ollama/Qwen3 til at foreslå en statusundersøgelse med otte tekstfelter og flere tandfund. Brugeren retter forslagene og ser dem på det eksisterende tandkort med Haderup-notation. Godkendelse gemmer journalnotat, tandændringer og log samlet i Journal Service. Der oprettes ingen regning i dette flow.

Der findes tre indgange, som skal holdes adskilt:

| Indgang | Behandling | Lagring |
| --- | --- | --- |
| **Journalføring AI** i klinikken | Direkte til Transcription Service: FFmpeg → Whisper → Ollama → review | Godkendt notat og tandændringer i PostgreSQL; forslag holdes i frontend indtil godkendelse |
| **/ai-demo.html** | Samme lokale API, men fire felter: tandnummer, diagnose, flade og behandling | Ingen gemmefunktion; forslag og transskription bliver på siden |
| **Legacy memo-API** | Memo Service → Python Audio Processing → mock-transskription → journaludkast | Memo-status, original og behandlet lyd, transskription i journaludkast samt godkendte data |

Den aktuelle klinikvisning bruger ikke Memo Service eller Python Audio Processing. Legacy-endpoints og klientkode er bevaret, men er ikke tilsluttet den aktuelle AI-fane.

## Start det lokale AI-flow

Forudsætninger: .NET 10 SDK, Node 22.12+ med npm, FFmpeg, Ollama med modellen `qwen3:8b` og Whisper-modellen `ggml-small.bin`. Docker med Compose kræves også for klinik og database; firefeltsdemoen kan køre uden dem.

1. Installér FFmpeg, fx `brew install ffmpeg` på macOS. Start Ollama og hent modellen med `ollama pull qwen3:8b`, hvis den mangler.
2. Placér [Whisper multilingual small-modellen](https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin) i `src/services/transcription-service/models/ggml-small.bin`. Modelfilen er udeladt fra Git og følger derfor ikke med en kloning.
3. Start API'et fra projektroden i en terminal:

   ```sh
   dotnet run --project src/services/transcription-service --launch-profile http
   ```

4. Start frontend i en anden terminal fra projektroden:

   ```sh
   npm --prefix src/frontend ci
   npm --prefix src/frontend run dev
   ```

Åbn **http://localhost:3000/ai-demo.html** for firefeltsdemoen. Indtal fx: “Tand 26 har caries distalt. Der anlægges en kompositfyldning.” Resultatet er et forslag, som kan indeholde genkendelsesfejl. Understøttede uploads: WAV, MP3, M4A, WebM, OGG og MP4, højst 10 MiB og 2 minutter.

For at bruge hele klinikken med statusundersøgelse, start desuden journal og database:

```sh
docker compose up -d --build journal-service
```

Åbn **http://localhost:3000**, gå gennem demo-login, vælg en patient og åbn **Journalføring AI**. Se [statusvejledningen](docs/status-examination.md) for et eksempel med flere tænder.

### Frontend i Docker

Hvis frontend allerede kører i Docker på port 3000, kan den fortsat bruges sammen med det lokale API på 8091. Genbyg ved frontendændringer:

```sh
docker compose up -d --build --no-deps frontend
```

Kommandoen forudsætter, at de ønskede backend-services allerede kører. Hvis du i stedet vil bruge Vite, frigiv port 3000 med `docker compose stop frontend` og start Vite som ovenfor. Databasevolumener bevares.

### Hele Compose-miljøet og legacy-API'et

```sh
docker compose up -d --build
```

Dette starter klinikken og det gamle memo-flow med mock-provider. **Det starter ikke den lokale Whisper/Ollama-opsætning.** Den aktuelle AI-fane kræver stadig API'et på 8091 og Ollama på værtsmaskinen. For en tom database kan journal først initialiseres med `docker compose up -d --build journal-service`, før resten startes; databaseinitialiseringen har ikke en koordineret migrationsproces.

## Services og porte

| Komponent | Standardadresse fra værtsmaskinen | Ansvar |
| --- | --- | --- |
| React / Vite eller Nginx | `http://localhost:3000` | Klinik, review og separat AI-demo |
| Lokal Transcription Service | `http://localhost:8091` | FFmpeg, Whisper og journalstrukturering via Ollama |
| Ollama | `http://localhost:11434` | Lokal modelkørsel med `qwen3:8b` |
| Journal Service | `http://localhost:8082` | Klinikdata og godkendelse; ejer `clinical`-schema |
| Memo Service, legacy | `http://localhost:8080` | Workflow og lydlager; ejer `memo`-schema |
| Audio Processing, legacy | `http://localhost:8000` | Python/NumPy-validering, konvertering og normalisering |
| Transcription Service i Compose | `http://localhost:8081` | Samme servicekode; legacy mock-endpoint kan bruges uden lokale modeller |
| PostgreSQL | `postgres:5432` internt i Compose | Database `dental`; ingen publiceret værtsport |

Frontend kalder API'erne fra browseren. Nginx serverer statiske filer og er ikke en API-gateway. Standardopsætningen bruger localhost og er beregnet til browseren på udviklermaskinen.

## Dokumentation og kontrol

- [Arkitektur og ansvar](docs/architecture.md)
- [Diagrammer for begge flows, data og deployment](docs/diagrams.md)
- [Lokal AI: konfiguration, kontrakter, fejlhåndtering og tests](docs/local-ai.md)
- [Statusundersøgelse: brug, Haderup og godkendelse](docs/status-examination.md)
- [Arkitekturbeslutninger og historik](docs/adr/README.md)

Grundlæggende checks fra projektroden:

```sh
dotnet build BachelorKodeMock.sln
dotnet test BachelorKodeMock.sln
dotnet run --project tests/LocalMemo.Tests
npm --prefix src/frontend test
npm --prefix src/frontend run build
```

`LocalMemo.Tests` er en selvstændig konsolbaseret testpakke og indgår ikke i solutionens testkørsel. Se [testoversigten](docs/local-ai.md#tests) for Python, live-modeltests og godkendelsestest.

Der findes demo-login og en simpel adgangslog, men ingen serverbaseret autentifikation eller autorisation. Legacy-workflowet bruger `Task.Run` uden holdbar jobkø eller automatisk genoptagelse. Se [begrænsningerne](docs/architecture.md#begrænsninger-og-videre-arbejde) for de aktuelle arkitekturmæssige mangler.
