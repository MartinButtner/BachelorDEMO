# 003: HTTP og REST-kommunikation

## Status

Gælder begge flows med forskellige requestforløb.

## Kontekst og beslutning

Prototypen bruger HTTP med JSON, multipart og rå lyd, så servicekontrakter kan inspiceres og testes lokalt. Der er ingen message broker.

## Aktuel anvendelse

Det lokale `POST /api/transcriptions` venter på Whisper og Ollama og returnerer ét samlet svar. Browseren sender derefter godkendelse i en separat request til Journal. Der streames ikke transskription eller modeltokens, og frontend poller ikke dette AI-flow.

Legacy-intake `POST /api/memos` returnerer `202 Accepted` og starter et `Task.Run`-job. Jobbet foretager sekventielle HTTP-kald, mens en klient kan poll'e memo-status. `X-Memo-Id` sendes til Audio Processing og mock-transskription; Journal modtager `memoId` i JSON. Memo logger med `MemoId` og `CorrelationId`; dette er ikke fælles distribueret tracing for hele systemet.

## Konsekvenser

Kontrakterne er enkle at følge, men et netværkskald kan fejle efter en delvis gennemførelse. Der er ingen distribueret transaktion, holdbar baggrundskø eller generel retry-politik. Statusgodkendelse bruger stabilt notat-id til at håndtere genforsøg efter en afsluttet lagring, som beskrevet i [ADR 007](007-local-ai-and-reviewed-status-approval.md).

## Alternativer

Kafka, RabbitMQ eller en holdbar jobkø kan være relevant ved krav om genoptagelse og asynkron drift. De er ikke en del af den aktuelle prototype.
