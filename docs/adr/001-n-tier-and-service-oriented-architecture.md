# 001: Lagdelt og serviceorienteret arkitektur

## Status

Den oprindelige systemramme er bevaret. Det primære lokale AI-flow er beskrevet i [ADR 007](007-local-ai-and-reviewed-status-approval.md).

## Kontekst og oprindelig beslutning

Tale-/lydbehandling og kliniske data har forskellige teknologi- og ændringsbehov. Prototypen blev opdelt i React som præsentationslag, fire HTTP-services som applikationslag og PostgreSQL/filvolumener som datalag. Python håndterer DSP; C# håndterer workflow, transskriptionsgrænse og journal.

## Aktuel anvendelse og konsekvenser

De fire services findes stadig, men den aktuelle AI-fane kalder Transcription og Journal direkte. Transcription udfører lokal FFmpeg/Whisper og kalder Ollama. Memo og Python Audio Processing indgår kun i legacy-flowet.

Lagdelingen gælder ansvar på systemniveau. Der er ikke gennemført ens intern Clean Architecture i alle services; især Journal samler mange ansvar i endpoint- og bootstrapfiler. Services kan bygges separat, men deler lokal deployment og en fysisk database.

## Alternativer

En modulær monolit ville reducere netværks- og driftskompleksitet. Den er ikke implementeret. Flere services eller en eventplatform kræver et konkret behov; den nuværende dokumentation forudsætter ikke en sådan udvidelse.
