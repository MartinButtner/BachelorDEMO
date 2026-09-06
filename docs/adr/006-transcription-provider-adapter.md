# 006: Provider-grænser for transskription og strukturering

## Status

Den oprindelige kanoniske mock-grænse er bevaret. Lokal Whisper/Ollama bruger separate kontrakter.

## Kontekst og oprindelig beslutning

Leverandørspecifikke tale-API'er skal ikke sive ind i Memo og Journal. Legacy-flowet definerer derfor `Domain.ITranscriptionProvider` med `AudioInput` og `TranscriptionResult`. `/internal/transcriptions` bruger `MockOmilonTranscriptionProvider`. En rigtig `OmilonTranscriptionProvider` er en mulig udvidelse og findes ikke i koden.

## Aktuelle interfaces

| Interface i Transcription Service | Kontrakt | Implementering / anvendelse |
| --- | --- | --- |
| `Domain.ITranscriptionProvider` | `AudioInput` → `TranscriptionResult` | MockOmilon, internt legacy-endpoint |
| `Services.ITranscriptionProvider` | Lydstream og filnavn → tekst | Whisper med FFmpeg, offentligt lokalt AI-endpoint |
| `Services.IJournalStructuringProvider` | Tekst → `DentalJournalEntry` | Ollama/Qwen3, firefeltsdemo |
| `Services.IStatusExaminationProvider` | Tekst → `StatusExamination` | Samme Ollama-providerklasse, separat statusschema og validering |

`OllamaJournalStructuringProvider` er en partial klasse fordelt på firefelts- og statusimplementering. Interfacegrænserne gør modelkald testbare uden en kørende model. De to interfaces med navnet `ITranscriptionProvider` har forskellige signaturer og kan ikke erstattes direkte med hinanden.

## Konsekvenser og alternativer

Den lokale vej kan udvikles uden at ændre legacy-klientens kontrakt, men efterlader to talegrænser og journalstrukturering i Transcription Service. En eventuel fælles talegrænse eller flytning af strukturering kræver en særskilt implementeringsbeslutning. Direkte leverandørkald fra Memo eller frontend er ikke den valgte løsning.
