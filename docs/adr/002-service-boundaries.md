# 002: Servicegrænser

## Status

Oprindelige grænser gælder legacy-flowet og er suppleret af [ADR 007](007-local-ai-and-reviewed-status-approval.md).

## Kontekst og oprindelig beslutning

Memo-livscyklus, DSP, talegenkendelse og kliniske journaldata blev fordelt på Memo, Audio Processing, Transcription og Journal. Der blev ikke indført særskilte services for mobil, browser eller upload.

## Aktuelt ansvar

- **Memo:** modtagelse, vedvarende memo-status, lydlager og sekventiel orkestrering af legacy-kald.
- **Audio Processing:** stateless Python/NumPy-konvertering, WAV-validering og normalisering til legacy-flowet.
- **Transcription:** både legacy mock-endpoint og det lokale AI-endpoint med Whisper samt Ollama-strukturering gennem adskilte interfaces.
- **Journal:** klinikdata, statusgodkendelse, tandændringer og historik samt legacy-udkast med faste demofelter valgt efter behandlingstype.
- **Frontend:** holder AI-forslaget, giver mulighed for review og sender godkendt indhold direkte til Journal.

## Konsekvenser

Det lokale AI-flow genbruger Transcription og Journal uden at oprette en Memo-række. Ansvar for orkestrering og strukturering findes derfor to steder: Memo/Journal i legacy-flowet og Transcription/frontend i det nye. Det er en aktuel afvejning i prototypen, ikke fuldt konsoliderede servicegrænser.

## Alternativer og videre arbejde

En fælles workflowindgang eller flytning af journalstrukturering kan senere gøre grænserne mere entydige. Ingen af delene er implementeret. Der er heller ingen message broker eller ekstra service alene til strukturering.
